// semantic-recall.js — 2026-12-21 向量语义候选（独立可选组件；默认关）
//
// 不碰核心记忆 schema。只吃 user / memo / lorebook / sayings 四层的 144 条有效条目，
// 用本机 bge-small-zh-v1.5-q8_0（llama-server /v1/embeddings，512 维）建一条独立索引：
//   <memory>/deep/semantic-index.jsonl
// 每轮新用户消息把这句话也嵌了，取 cosine 最高的 1 条；≥ threshold（默认 0.60）才返回。
// output 只是「候选」：不是字面命中，不相关就忽略。
//
// 只有 config.semanticRecall.enabled === true 时，主插件才会动态 import 这个模块并调用。
// 记录器用户不加载、不建索引、不发请求。

import fs from "node:fs";
import path from "node:path";

export const SEMANTIC_DEFAULTS = {
  enabled: false,
  threshold: 0.6,
  endpoint: "http://127.0.0.1:52097/v1/embeddings",
  timeoutMs: 1200,
  maxChars: 320,
};

const LAYERS = { user: "behavior/user.jsonl", memo: "behavior/memo.jsonl", lorebook: "deep/lorebook.jsonl", sayings: "deep/sayings.jsonl", circle: "state/circles.jsonl" };
const LAYER_LABEL = { user: "用户档案", memo: "便签", lorebook: "书签", sayings: "常言", circle: "圈子印象" };

export function semanticIndexPath(memDir) {
  return path.join(memDir, "deep", "semantic-index.jsonl");
}

function readJsonl(file) {
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  } catch { return []; }
}

// 只吃「未标废 + 没停用」的有效条目。和 dry-run 的 144 条口径一致。
export function semanticDocs(memDir) {
  const out = [];
  for (const [layer, rel] of Object.entries(LAYERS)) {
    for (const r of readJsonl(path.join(memDir, rel))) {
      if (!r || r.voided || r.enabled === false) continue;
      const title = String(layer === "lorebook" ? (r.name || "") : (r.keyword || ""));
      let body = "";
      if (layer === "user") {
        body = [r.keyword, r.text].filter(Boolean).join("：");
        if (Array.isArray(r.aliases) && r.aliases.length) body += "｜别名：" + r.aliases.join("、");
        if (Array.isArray(r.tags) && r.tags.length) body += "｜标签：" + r.tags.join("、");
      } else if (layer === "memo") {
        body = String(r.text || "");
      } else if (layer === "lorebook") {
        body = [r.name, (r.keywords || []).join(" "), r.content].filter(Boolean).join("\n");
      } else if (layer === "circle") {
        const parts = [r.name];
        if (Array.isArray(r.aliases) && r.aliases.length) parts.push("别名：" + r.aliases.join("、"));
        if (r.tone) parts.push("说话：" + r.tone);
        if (r.impression) parts.push("印象：" + r.impression);
        if (Array.isArray(r.taboos) && r.taboos.length) parts.push("禁忌：" + r.taboos.join("、"));
        body = parts.filter(Boolean).join("\n");
      } else {
        body = [r.keyword, r.meaning].filter(Boolean).join("：");
        if (Array.isArray(r.aliases) && r.aliases.length) body += "｜别名：" + r.aliases.join("、");
        if (Array.isArray(r.tags) && r.tags.length) body += "｜标签：" + r.tags.join("、");
      }
      const id = String(r.hash || r.id || "");
      if (!id || !body.trim()) continue;
      out.push({ layer, id, title, text: body, chars: body.length });
    }
  }
  return out;
}

function norm(v) { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n); }
function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i += 1) s += a[i] * b[i]; return s; }

export function rankSemanticDocs(docs, queryVec, topK = 5) {
  const qn = norm(queryVec);
  return docs.map((d) => ({ ...d, score: dot(qn, d.vec || []) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, topK));
}

// ——— 嵌入 ———
export async function embedText(text, { endpoint, timeoutMs = 1200, fetchImpl = fetch } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), Math.max(100, Number(timeoutMs) || 1200));
  if (timer.unref) timer.unref();
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: [String(text || "")] }),
      signal: ac.signal,
    });
    if (!res || !res.ok) throw new Error("embedding HTTP " + (res ? res.status : "?"));
    const j = await res.json();
    const arr = Array.isArray(j && j.data) ? j.data : [];
    const v = arr && arr[0] && arr[0].embedding;
    if (!Array.isArray(v) || !v.length) throw new Error("embedding returned no vector");
    return norm(v);
  } finally { clearTimeout(timer); }
}

async function embedBatch(texts, { endpoint, timeoutMs = 30000, fetchImpl = fetch } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), Math.max(1000, Number(timeoutMs) || 30000));
  if (timer.unref) timer.unref();
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input: texts }),
      signal: ac.signal,
    });
    if (!res || !res.ok) throw new Error("embedding HTTP " + (res ? res.status : "?"));
    const j = await res.json();
    const data = (j && j.data) || [];
    if (data.length !== texts.length) throw new Error(`embedding count mismatch ${data.length}/${texts.length}`);
    return data.map((d) => norm(d.embedding));
  } finally { clearTimeout(timer); }
}

// ——— 建索引（CLI 调；一次性） ———
/** 用 tokenizer 把文档截到 ≤ 500 tokens（预留 [CLS] 等）；拿不到 tokenizer 就退回 480 字。 */
export async function clipDocToTokens(text, { endpoint, fetchImpl = fetch } = {}) {
  let origin = "";
  try { origin = new URL(endpoint).origin; } catch {}
  const tokenize = origin ? origin + "/tokenize" : "";
  const count = async (s) => {
    if (!tokenize) return null;
    try {
      const r = await fetchImpl(tokenize, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: s }) });
      if (!r.ok) return null;
      const j = await r.json();
      return Array.isArray(j.tokens) ? j.tokens.length : null;
    } catch { return null; }
  };
  let n = await count(text);
  if (n === null) {
    if (text.length <= 480) return { text, tokens: 0, truncated: false };
    return { text: text.slice(0, 480), tokens: 0, truncated: true };
  }
  if (n <= 500) return { text, tokens: n, truncated: false };
  let t = text;
  while (t.length > 1) {
    t = t.slice(0, Math.floor(t.length * 0.9));
    n = await count(t);
    if (n !== null && n <= 500) break;
  }
  return { text: t, tokens: Number.isFinite(n) ? n : 0, truncated: true };
}

export async function buildSemanticIndex({ memDir, endpoint, fetchImpl = fetch, log = () => {} } = {}) {
  const docs = semanticDocs(memDir);
  if (!docs.length) throw new Error("没有可嵌入的有效条目");
  const clipped = [];
  for (const d of docs) {
    const c = await clipDocToTokens(d.text, { endpoint, fetchImpl });
    clipped.push({ ...d, text: c.text, tokens: c.tokens, truncated: c.truncated });
  }
  const vecs = [];
  const BATCH = 16;
  for (let i = 0; i < clipped.length; i += BATCH) {
    const part = clipped.slice(i, i + BATCH);
    const got = await embedBatch(part.map((d) => d.text), { endpoint, timeoutMs: 120000, fetchImpl });
    vecs.push(...got);
    log(`已嵌入 ${Math.min(clipped.length, i + BATCH)}/${clipped.length}`);
  }
  const rows = clipped.map((d, i) => ({ v: 1, layer: d.layer, id: d.id, title: d.title, tokens: d.tokens, truncated: d.truncated, text: d.text, vec: vecs[i] }));
  const file = semanticIndexPath(memDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${Date.now()}`);
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  const counts = {}; for (const d of rows) counts[d.layer] = (counts[d.layer] || 0) + 1;
  return { count: rows.length, counts, truncated: rows.filter((r) => r.truncated).length, dim: rows[0].vec.length, bytes: fs.statSync(file).size };
}

// ——— 读索引 ———
let cache = { file: "", mtimeMs: 0, size: 0, rows: [] };
export function loadSemanticIndex(memDir) {
  const file = semanticIndexPath(memDir);
  let st;
  try { st = fs.statSync(file); } catch { return []; }
  if (cache.file === file && cache.mtimeMs === st.mtimeMs && cache.size === st.size) return cache.rows;
  const rows = readJsonl(file).filter((r) => r && Array.isArray(r.vec) && r.vec.length);
  cache = { file, mtimeMs: st.mtimeMs, size: st.size, rows };
  return rows;
}

export function formatSemanticCandidate(hit, { maxChars = 320 } = {}) {
  const label = LAYER_LABEL[hit.layer] || hit.layer;
  const t = String(hit.text || "").replace(/\s+/g, " ").trim();
  const short = String(hit.id || "").slice(0, 8);
  const snip = t.length > maxChars ? t.slice(0, maxChars) + "…" : t;
  return [
    "【记忆·语义候选】按意思相近捞到一条（只是候选，可能不相关；不是字面命中）：",
    `- [${label}] ${snip}（#${short}）`,
    `（不相关就忽略；要核对原文用 memory_read mode=locate hash=${short}）`,
  ].join("\n");
}

/** 每轮 pre-step 用：读索引 → 嵌当前这句话 → 取 top1 → 过阈值才返回候选。 */
export async function semanticRecallForTurn({ memDir, text, cfg = {}, fetchImpl = fetch } = {}) {
  const c = { ...SEMANTIC_DEFAULTS, ...cfg };
  if (c.enabled !== true) return null;
  const query = String(text || "").trim().slice(0, 500);
  if (!query) return null;
  const rows = loadSemanticIndex(memDir);
  if (!rows.length) return null;
  let qv;
  try { qv = await embedText(query, { endpoint: c.endpoint, timeoutMs: c.timeoutMs, fetchImpl }); }
  catch { return null; }
  const best = rankSemanticDocs(rows, qv, 1)[0];
  if (!best || !Number.isFinite(best.score) || best.score < Number(c.threshold)) return null;
  return { layer: best.layer, id: best.id, title: best.title, score: best.score, text: best.text, block: formatSemanticCandidate(best, { maxChars: c.maxChars }) };
}
