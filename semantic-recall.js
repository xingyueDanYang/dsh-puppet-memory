// semantic-recall.js — 2026-12-21 向量语义候选（独立可选组件；默认关）
//
// 不碰核心记忆 schema。只吃 user / memo / lorebook / sayings / circle 五层的 148 条有效条目，
// 用本机 bge-small-zh-v1.5-q8_0（llama-server /v1/embeddings，512 维）建一条独立索引：
//   <memory>/deep/semantic-index.jsonl
// 每轮新用户消息：整句 + 逗号/句号切出的短分句分别嵌，取跨单元 cosine 最高的 1 条；≥ threshold（默认 0.60）才返回。
// 2026-12-21 丹阳指出「要带出的内容不一定在开头、不用整句都匹配」；分句能救回被长句稀释的命中（例：只「ai圈现在也大了」→ AI娘圈 0.657，整句只有 0.596）。
// output 只是「候选」：不是字面命中，不相关就忽略。
//
// 只有 config.semanticRecall.enabled === true 时，主插件才会动态 import 这个模块并调用。
// 记录器用户不加载、不建索引、不发请求。

import fs from "node:fs";
import path from "node:path";
import { reviewDueInfoOf } from "./lib/review-date.js";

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

// 只吃「未标废 + 没停用」的有效条目。2026-12-21 最终 148 条。
export function semanticDocs(memDir) {
  const out = [];
  for (const [layer, rel] of Object.entries(LAYERS)) {
    for (const r of readJsonl(path.join(memDir, rel))) {
      if (!r || r.voided || r.enabled === false || reviewDueInfoOf(r)) continue;
      const title = String(layer === "lorebook" ? (r.name || "") : (r.keyword || ""));
      let body = "";
      let titleText = "";
      let bodyText = "";
      if (layer === "user") {
        body = [r.keyword, r.text].filter(Boolean).join("：");
        if (Array.isArray(r.aliases) && r.aliases.length) body += "｜别名：" + r.aliases.join("、");
        if (Array.isArray(r.tags) && r.tags.length) body += "｜标签：" + r.tags.join("、");
        titleText = [r.keyword, (Array.isArray(r.aliases) && r.aliases.length) ? "别名：" + r.aliases.join("、") : ""].filter(Boolean).join("｜");
        bodyText = [r.text, (Array.isArray(r.tags) && r.tags.length) ? "标签：" + r.tags.join("、") : ""].filter(Boolean).join("｜");
      } else if (layer === "memo") {
        body = String(r.text || "");
        bodyText = body;
      } else if (layer === "lorebook") {
        body = [r.name, (r.keywords || []).join(" "), r.content].filter(Boolean).join("\n");
        titleText = [r.name, (r.keywords || []).join(" ")].filter(Boolean).join("\n");
        bodyText = String(r.content || "");
      } else if (layer === "circle") {
        const parts = [r.name];
        if (Array.isArray(r.aliases) && r.aliases.length) parts.push("别名：" + r.aliases.join("、"));
        if (r.tone) parts.push("说话：" + r.tone);
        if (r.impression) parts.push("印象：" + r.impression);
        if (Array.isArray(r.taboos) && r.taboos.length) parts.push("禁忌：" + r.taboos.join("、"));
        body = parts.filter(Boolean).join("\n");
        titleText = [r.name, (Array.isArray(r.aliases) && r.aliases.length) ? "别名：" + r.aliases.join("、") : ""].filter(Boolean).join("\n");
        bodyText = [r.tone ? "说话：" + r.tone : "", r.impression ? "印象：" + r.impression : "", (Array.isArray(r.taboos) && r.taboos.length) ? "禁忌：" + r.taboos.join("、") : ""].filter(Boolean).join("\n");
      } else {
        body = [r.keyword, r.meaning].filter(Boolean).join("：");
        if (Array.isArray(r.aliases) && r.aliases.length) body += "｜别名：" + r.aliases.join("、");
        if (Array.isArray(r.tags) && r.tags.length) body += "｜标签：" + r.tags.join("、");
        titleText = [r.keyword, (Array.isArray(r.aliases) && r.aliases.length) ? "别名：" + r.aliases.join("、") : ""].filter(Boolean).join("｜");
        bodyText = [r.meaning, (Array.isArray(r.tags) && r.tags.length) ? "标签：" + r.tags.join("、") : ""].filter(Boolean).join("｜");
      }
      // 2026-12-25：标题段 / 正文段分嵌。正文段空（只有标题的条）时回落整段，别丢向量。
      if (!titleText.trim()) titleText = "";
      if (!bodyText.trim()) bodyText = body;
      const id = String(r.hash || r.id || "");
      if (!id || !body.trim()) continue;
      out.push({ layer, id, title, text: body, titleText, bodyText, chars: body.length });
    }
  }
  return out;
}

function norm(v) { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n); }
function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i += 1) s += a[i] * b[i]; return s; }

export function rankSemanticDocs(docs, queryVec, topK = 5, opts = {}) {
  const gate = Number.isFinite(Number(opts.threshold)) && Number(opts.threshold) > 0 ? Number(opts.threshold) : SEMANTIC_DEFAULTS.threshold;
  const qn = norm(queryVec);
  return docs.map((d) => {
    const fullScore = dot(qn, d.vec || []);
    const hasBody = Array.isArray(d.bodyVec) && d.bodyVec.length > 0;
    const hasTitle = Array.isArray(d.titleVec) && d.titleVec.length > 0;
    const bodyScore = hasBody ? dot(qn, d.bodyVec) : null;
    const titleScore = hasTitle ? dot(qn, d.titleVec) : null;
    const splitScore = hasBody ? Math.max(bodyScore, titleScore === null ? -Infinity : titleScore) : null;
    let score = fullScore;
    let via = "full";
    if (splitScore !== null && splitScore >= gate) {
      // 2026-12-25：分段分要过本轮阈值线才作数；没过就回退旧整段向量（原召回不动）。
      if (splitScore >= fullScore) {
        score = splitScore;
        via = titleScore !== null && titleScore > bodyScore ? "title" : "body";
      }
    }
    return { ...d, score, fullScore, bodyScore, titleScore, splitScore, via };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, topK));
}

// ——— 嵌入 ———
/** 用户话的查询单元：整句 + 按中文/英文标点切出的短分句；分句≥4字、不拿裸链接当分句。 */
function looksLikeBareLink(s) {
  const t = String(s || "").trim();
  if (!t) return false;
  if (/^(https?:\/\/|www\.)\S+$/i.test(t)) return true;
  return /^(?:[a-z0-9-]+\.)+(?:com|cn|net|org|tv|io|me|top|cc|co|info|dev|app|ai|xyz|link|site|online|shop)(?:\/\S*)?$/i.test(t);
}
function looksLikeJsonBlob(s) {
  return /^[\{\[]/.test(s) || /^"[^"\n]{1,80}"\s*:/.test(s);
}

/** 用户话的查询单元：整句 + 按中文/英文标点切出的短分句；分句≥4字。
 *  2026-12-21 小狐狸复审：整句本身是裸链接也要跳过（之前只跳过分句 → 裸 B 站链接误带 B站圈子）；
 *  工具回执 JSON（frames/want_sec 等）不是用户的话，整段丢掉。 */
export function semanticQueryUnits(text) {
  const raw = String(text || "").trim().slice(0, 500);
  if (!raw) return [];
  if (looksLikeJsonBlob(raw)) return [];
  const units = [];
  if (!looksLikeBareLink(raw)) units.push(raw);
  for (const p of raw.split(/[，,。！？!?；;\n\r、]+/)) {
    const s = p.trim();
    if (s.length < 4) continue;
    if (looksLikeBareLink(s)) continue;
    units.push(s);
  }
  return [...new Set(units)];
}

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
  let done = 0;
  for (const d of docs) {
    const c = await clipDocToTokens(d.text, { endpoint, fetchImpl });
    const tc = d.titleText ? await clipDocToTokens(d.titleText, { endpoint, fetchImpl }) : { text: "", tokens: 0, truncated: false };
    const bc = await clipDocToTokens(d.bodyText, { endpoint, fetchImpl });
    clipped.push({ ...d, text: c.text, tokens: c.tokens, truncated: c.truncated,
      titleText: tc.text, titleTokens: tc.tokens, titleTruncated: tc.truncated,
      bodyText: bc.text, bodyTokens: bc.tokens, bodyTruncated: bc.truncated });
    done += 1;
    if (done % 16 === 0) log(`已切段 ${done}/${docs.length}`);
  }
  // 2026-12-25：vec=整段（旧口径，兜底）；bodyVec=正文段；titleVec=标题段。空标题（memo）没有 titleVec。
  const fullVecs = new Array(clipped.length);
  const bodyVecs = new Array(clipped.length);
  const titleVecs = new Array(clipped.length);
  const jobs = [];
  clipped.forEach((d, idx) => {
    if (d.text) jobs.push({ idx, kind: "full", text: d.text });
    if (d.bodyText) jobs.push({ idx, kind: "body", text: d.bodyText });
    if (d.titleText) jobs.push({ idx, kind: "title", text: d.titleText });
  });
  const BATCH = 16;
  for (let i = 0; i < jobs.length; i += BATCH) {
    const part = jobs.slice(i, i + BATCH);
    const got = await embedBatch(part.map((d) => d.text), { endpoint, timeoutMs: 120000, fetchImpl });
    part.forEach((j, k) => { if (j.kind === "body") bodyVecs[j.idx] = got[k]; else if (j.kind === "title") titleVecs[j.idx] = got[k]; else fullVecs[j.idx] = got[k]; });
    log(`已嵌入 ${Math.min(jobs.length, i + BATCH)}/${jobs.length} 段`);
  }
  const rows = clipped.map((d, i) => {
    const row = { v: 2, layer: d.layer, id: d.id, title: d.title, text: d.text, tokens: d.tokens, truncated: d.truncated,
      titleText: d.titleText, titleTokens: d.titleTokens, titleTruncated: d.titleTruncated,
      bodyText: d.bodyText, bodyTokens: d.bodyTokens, bodyTruncated: d.bodyTruncated,
      vec: fullVecs[i] || [], bodyVec: bodyVecs[i] || [] };
    if (titleVecs[i]) row.titleVec = titleVecs[i];
    return row;
  });
  const missing = rows.filter((r) => !r.vec.length || !r.bodyVec.length).length;
  if (missing) throw new Error(`有 ${missing} 条缺向量`);
  const file = semanticIndexPath(memDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak-${Date.now()}`);
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  const counts = {}; for (const d of rows) counts[d.layer] = (counts[d.layer] || 0) + 1;
  return { count: rows.length, counts, truncated: rows.filter((r) => r.truncated).length, titleSegments: rows.filter((r) => r.titleVec).length, dim: rows[0].vec.length, bytes: fs.statSync(file).size };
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

// 2027-01-02：生效行过滤抽成共用函数（semantic-rerank.js 也取同一份现行索引行）。
export function semanticActiveRows(memDir) {
  const activeDocs = semanticDocs(memDir);
  if (!activeDocs.length) return [];
  // 2026-12-21 小狐狸复审：索引是上一次 build 的快照。已删/已标废/已停用的行不能再冒出来；
  // 文字改过的行也跳过（向量还是旧文本的），等下一次 build。
  const active = new Map(activeDocs.map((d) => [d.layer + "\u0000" + d.id, d]));
  return loadSemanticIndex(memDir).filter((r) => {
    if (!r || !Array.isArray(r.vec) || !r.vec.length) return false;
    const d = active.get(r.layer + "\u0000" + r.id);
    if (!d) return false;
    if (r.v === 2) {
      const tOk = r.titleTruncated ? d.titleText.startsWith(r.titleText) : d.titleText === r.titleText;
      const bOk = r.bodyTruncated ? d.bodyText.startsWith(r.bodyText) : d.bodyText === r.bodyText;
      return tOk && bOk;
    }
    return r.truncated ? d.text.startsWith(r.text) : d.text === r.text;
  });
}

/** 每轮 pre-step 用：读索引 → 嵌当前这句话 → 取 top1 → 过阈值才返回候选。 */
export async function semanticRecallForTurn({ memDir, text, cfg = {}, fetchImpl = fetch, onError = null } = {}) {
  const c = { ...SEMANTIC_DEFAULTS, ...cfg };
  if (c.enabled !== true) return null;
  const units = semanticQueryUnits(text);
  if (!units.length) return null;
  const rows = semanticActiveRows(memDir);
  if (!rows.length) return null;
  const timeoutMs = Number.isFinite(Number(c.timeoutMs)) && Number(c.timeoutMs) > 0 ? Number(c.timeoutMs) : SEMANTIC_DEFAULTS.timeoutMs;
  const threshold = Number.isFinite(Number(c.threshold)) && Number(c.threshold) > 0 ? Number(c.threshold) : SEMANTIC_DEFAULTS.threshold;
  const maxChars = Number.isFinite(Number(c.maxChars)) && Number(c.maxChars) > 0 ? Number(c.maxChars) : SEMANTIC_DEFAULTS.maxChars;
  let vecs;
  try { vecs = await embedBatch(units, { endpoint: c.endpoint, timeoutMs, fetchImpl }); }
  catch (err) { try { if (typeof onError === "function") onError(err); } catch {} return null; }
  let best = null;
  let queryUsed = "";
  for (let i = 0; i < units.length; i += 1) {
    const top = rankSemanticDocs(rows, vecs[i], 1, { threshold })[0];
    if (top && Number.isFinite(top.score) && (!best || top.score > best.score)) { best = top; queryUsed = units[i]; }
  }
  if (!best || best.score < threshold) return null;
  return { layer: best.layer, id: best.id, title: best.title, score: best.score, bodyScore: best.bodyScore, titleScore: best.titleScore, fullScore: best.fullScore, via: best.via, text: best.text, queryUsed,
    block: formatSemanticCandidate(best, { maxChars }) };
}
