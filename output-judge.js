/**
 * 0.71.0 输出判断（shadow/apply）：在 llm/stream 上先看模型写的正文，
 * 拿它去 experience 层找经验卡；apply 时才在 finish 之前插入一个提醒块。
 * 不拆原块、不改原块 text —— 只追加一个新的 text block，所以 block index 不用重排。
 */

export function outputTextOfChunks(chunks = []) {
  return chunks.filter((c) => c?.type === "text-delta" && typeof c.text === "string").map((c) => c.text).join("");
}

export function chunksHaveToolCall(chunks = []) {
  return chunks.some((c) => c?.type === "tool-call-delta" || c?.type === "tool-call" || (c?.type === "block-start" && c.blockType === "tool-call"));
}

export function appendTextBlockBeforeFinish(chunks = [], text = "") {
  const out = Array.isArray(chunks) ? chunks.slice() : [];
  if (!String(text || "").trim()) return out;
  let maxIndex = -1;
  for (const c of out) if (Number.isInteger(c?.index)) maxIndex = Math.max(maxIndex, c.index);
  const index = maxIndex + 1;
  const block = [
    { type: "block-start", index, blockType: "text" },
    { type: "text-delta", index, text: String(text) },
    { type: "block-end", index, block: { type: "text", text: String(text) } },
  ];
  const finishAt = out.findIndex((c) => c?.type === "finish");
  if (finishAt >= 0) out.splice(finishAt, 0, ...block);
  else out.push(...block);
  return out;
}

/**
 * 包一层 llm/stream：
 *  - shadow：原样流式输出，收完再跑 review（只记，不改）
 *  - apply ：收全文 → review → 若 action=append，在 finish 前插一个新 text block 再放行
 * review 抛错永远不影响回答：catch 后照原样放行。
 */
export async function* judgeOutputStream(stream, { mode = "shadow", review, onError = null } = {}) {
  if (mode !== "apply") {
    let text = "";
    for await (const c of stream) {
      if (c?.type === "text-delta" && typeof c.text === "string") text += c.text;
      yield c;
    }
    try { if (text.trim()) await review(text); } catch (err) { try { onError?.(err); } catch {} }
    return;
  }
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  let result = null;
  if (!chunksHaveToolCall(chunks)) {
    try { result = await review(outputTextOfChunks(chunks)); } catch (err) { try { onError?.(err); } catch {} }
  }
  const out = result && result.action === "append" && result.append
    ? appendTextBlockBeforeFinish(chunks, result.append)
    : chunks;
  for (const c of out) yield c;
}
