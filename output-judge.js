/**
 * 0.71.0 输出判断（shadow/apply）：在 llm/stream 上先看模型写的正文，
 * 拿它去 experience 层找经验卡；apply 时才在 finish 之前插入一个提醒块。
 * 不拆原块、不改原块 text —— 只追加一个新的 text block，所以 block index 不用重排。
 *
 * 0.73.4 增加 patch（第三档）：回答先扣住，复核模型只回「find → replace」的局部补丁；
 * 校验唯一命中、不过度改动后，在放行前改掉原 text block 的那一小段，而不是整篇重答。
 * 校验或应用失败一律原样放行（宁可漏改，不吞/不毁回答）。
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
 * 把模型给的 find/replace 局部补丁落到原文上。
 * 只接受唯一命中、互不重叠、改动范围不算太大的补丁；任何一项不满足都原样拒绝。
 * 返回的 edits 是已校验的顺序（按原文位置）。
 */
export function applyTextEdits(text, edits, { maxEdits = 3, maxFindChars = 600, maxReplaceChars = 1200, maxCoverage = 0.7 } = {}) {
  const source = typeof text === "string" ? text : "";
  if (!source) return { ok: false, reason: "empty-text" };
  if (!Array.isArray(edits) || edits.length === 0) return { ok: false, reason: "no-edits" };
  if (edits.length > maxEdits) return { ok: false, reason: "too-many-edits:" + edits.length + ">" + maxEdits };
  const spans = [];
  for (let i = 0; i < edits.length; i += 1) {
    const e = edits[i];
    if (!e || typeof e.find !== "string" || typeof e.replace !== "string") return { ok: false, reason: "bad-edit:" + (i + 1) };
    if (!e.find) return { ok: false, reason: "empty-find:" + (i + 1) };
    if (e.find === e.replace) return { ok: false, reason: "unchanged:" + (i + 1) };
    if (e.find.length > maxFindChars) return { ok: false, reason: "find-too-long:" + (i + 1) };
    if (e.replace.length > maxReplaceChars) return { ok: false, reason: "replace-too-long:" + (i + 1) };
    const first = source.indexOf(e.find);
    if (first < 0) return { ok: false, reason: "find-not-found:" + (i + 1) };
    if (source.indexOf(e.find, first + 1) >= 0) return { ok: false, reason: "find-not-unique:" + (i + 1) };
    spans.push({ start: first, end: first + e.find.length, find: e.find, replace: e.replace });
  }
  spans.sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i += 1) {
    if (spans[i].start < spans[i - 1].end) return { ok: false, reason: "overlapping-edits" };
  }
  let covered = 0;
  for (const s of spans) covered += s.end - s.start;
  const coverage = source.length ? covered / source.length : 1;
  if (coverage > maxCoverage) return { ok: false, reason: "too-large:" + coverage.toFixed(2) + ">" + maxCoverage };
  let out = source;
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    out = out.slice(0, spans[i].start) + spans[i].replace + out.slice(spans[i].end);
  }
  if (!out.trim()) return { ok: false, reason: "empty-result" };
  return { ok: true, text: out, coverage, edits: spans.map((s) => ({ find: s.find, replace: s.replace })) };
}

/**
 * 把改好的正文写回流里。只处理「恰好一个 text block」的普通无工具回答；
 * 改 text-delta 的同时必须把 block-end.block.text 改成同一份，不然界面和落盘对不上。
 * 多 text block 等少见形状不猜，直接拒绝（原样放行）。
 */
export function rewriteTextChunks(chunks = [], text = "") {
  if (!Array.isArray(chunks) || typeof text !== "string" || !text) return { ok: false, reason: "bad-input" };
  const indexes = [];
  for (const c of chunks) {
    if (c?.type === "text-delta" && typeof c.text === "string" && !indexes.includes(c.index)) indexes.push(c.index);
  }
  if (indexes.length !== 1) return { ok: false, reason: indexes.length ? "multiple-text-blocks:" + indexes.length : "no-text-block" };
  const index = indexes[0];
  if (!chunks.some((c) => c?.type === "block-end" && c.index === index)) return { ok: false, reason: "no-block-end" };
  let wrote = false;
  const out = [];
  for (const c of chunks) {
    if (c?.type === "text-delta" && c.index === index) {
      if (!wrote) { out.push({ ...c, text }); wrote = true; }
      continue;
    }
    if (c?.type === "block-end" && c.index === index) {
      const block = c.block && typeof c.block === "object" ? c.block : { type: "text" };
      out.push({ ...c, block: { ...block, text } });
      continue;
    }
    out.push(c);
  }
  if (!wrote) return { ok: false, reason: "no-text-delta" };
  return { ok: true, chunks: out };
}

/**
 * 包一层 llm/stream：
 *  - shadow：原样流式输出，收完再跑 review（只记，不改）
 *  - apply ：收全文 → review → 若 action=append，在 finish 前插一个新 text block 再放行
 *  - patch ：收全文 → review → 若 action=patch 且有 text，局部改原 text block（可再插一句 notice）
 * review 抛错永远不影响回答：catch 后照原样放行。
 */
export async function* judgeOutputStream(stream, { mode = "shadow", review, onError = null } = {}) {
  if (mode !== "apply" && mode !== "patch") {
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
  let out = chunks;
  if (mode === "patch" && result && result.action === "patch" && typeof result.text === "string") {
    const rw = rewriteTextChunks(chunks, result.text);
    if (rw.ok) {
      out = rw.chunks;
      if (result.notice) out = appendTextBlockBeforeFinish(out, result.notice);
    } else {
      try { onError?.(new Error("局部补丁没应用：" + rw.reason)); } catch {}
    }
  } else if (result && result.action === "append" && result.append) {
    out = appendTextBlockBeforeFinish(chunks, result.append);
  }
  for (const c of out) yield c;
}
