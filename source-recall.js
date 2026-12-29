// source-recall.js — 2026-12-28 长期来源语义召回（独立可选组件，默认关）
//
// 与 semantic-recall.js（五层短条目的 top1 语义候选）分开：
//   dialogue   原始对话轮次，按说话人（user / assistant）分块
//   timeline   标签条目的摘要块（title + keywords + labels）—— 命中后按 rounds 回原文轮次
//   note / relation / experience  长期条目，各自一块
// 索引是派生物：deep/semantic-source.docs.jsonl + .f32 + .meta.json，可重建。
// 只有 config.semanticSource.enabled === true 时主插件才 import 本模块。
import fs from "node:fs";
import path from "node:path";
import { semanticQueryUnits } from "./semantic-recall.js";

// 2026-12-29：每轮自动「顺手取回」用的更小一档参数（独立于手动 memory_read 的 topK 8）。
// 只有 enabled=true（且 semanticSource.enabled=true）时 pre-step 才会调 sourceAutoRecallForTurn。
// minScore 0.78 是初值：真实消息探针里 0.75~0.77 的 top1 多是「常用的就够了」这类无关句；
// 另外 auto 有短句闸（minQueryChars）和原话回声闸（最高分是重复原话就整轮不带）。
export const SOURCE_AUTO_DEFAULTS = {
  enabled: false,
  topK: 1,
  minScore: 0.78,
  maxChars: 120,
  maxBlockChars: 420,
  minQueryChars: 6,
};

export const SOURCE_DEFAULTS = {
  enabled: false,
  endpoint: "http://127.0.0.1:52097/v1/embeddings",
  timeoutMs: 4000,
  topK: 8,
  minScore: 0,
  chunkChars: 240,
  chunkStep: 200,
  maxChars: 220,
  maxBlockChars: 2600,
  auto: SOURCE_AUTO_DEFAULTS,
};

export const SOURCE_KIND_LABEL = {
  dialogue: "对话原文",
  timeline: "话题",
  note: "笔记",
  relation: "关系",
  experience: "经验",
};

export function sourceIndexPaths(memDir) {
  const deep = path.join(memDir, "deep");
  return {
    meta: path.join(deep, "semantic-source.meta.json"),
    docs: path.join(deep, "semantic-source.docs.jsonl"),
    vec: path.join(deep, "semantic-source.f32"),
  };
}

function readJsonl(file) {
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
}

function norm(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}

export function chunkText(text, size = 240, step = 200) {
  const t = String(text || "").replace(/\r/g, "").trim();
  if (!t) return [];
  const s = Number(size) > 0 ? Math.max(40, Math.floor(Number(size))) : SOURCE_DEFAULTS.chunkChars;
  const st = Number(step) > 0 ? Math.max(1, Math.min(Number(step), s)) : SOURCE_DEFAULTS.chunkStep;
  if (t.length <= s) return [t];
  const out = [];
  for (let i = 0; i < t.length; i += st) {
    out.push(t.slice(i, i + s));
    if (i + s >= t.length) break;
  }
  return out;
}

export function collectSourceDocs(memDir, opts = {}) {
  const size = Number(opts.chunkChars) > 0 ? Number(opts.chunkChars) : SOURCE_DEFAULTS.chunkChars;
  const step = Number(opts.chunkStep) > 0 ? Number(opts.chunkStep) : SOURCE_DEFAULTS.chunkStep;
  const out = [];

  // 1. 对话原文 → 按说话人分块
  let dfiles = [];
  try {
    dfiles = fs.readdirSync(path.join(memDir, "deep", "dialogue")).filter((f) => f.endsWith(".jsonl")).sort();
  } catch {}
  for (const file of dfiles) {
    for (const r of readJsonl(path.join(memDir, "deep", "dialogue", file))) {
      if (!r || r.kind !== "dialogue") continue;
      const where = String(r.where || "");
      if (!where) continue;
      for (const sp of ["user", "assistant"]) {
        const cs = chunkText(r[sp], size, step);
        for (let i = 0; i < cs.length; i += 1) {
          out.push({
            k: "dialogue", sp, where,
            hash: String(r.hash || ""), shash: String(r.sourceHash || ""),
            ts: String(r.ts || ""), day: String(r.day || ""),
            n: i, nc: cs.length, text: cs[i],
          });
        }
      }
    }
  }

  // 2. 标签条目 → 话题摘要块（title / keywords / labels）
  for (const e of readJsonl(path.join(memDir, "deep", "timeline.jsonl"))) {
    if (!e || e.voided) continue;
    const title = String(e.title || "").trim();
    const kw = Array.isArray(e.keywords) ? e.keywords.map(String) : [];
    const labels = Array.isArray(e.labels) ? e.labels.map(String) : [];
    const text = [
      title,
      kw.length ? "关键词：" + kw.join("、") : "",
      labels.length ? "方向：" + labels.join("、") : "",
    ].filter(Boolean).join("｜");
    if (!text) continue;
    out.push({
      k: "timeline", id: String(e.id || ""), title, kw, labels,
      ct: String(e.content?.type || ""), cs: String(e.content?.subtype || ""),
      review: String(e.review || ""),
      rounds: (e.rounds || []).map((x) => String(x?.where || "")).filter(Boolean),
      ts: String(e.tsFrom || ""), text,
    });
  }

  // 3. 长期条目：notes / relations / experiences
  // 2026-12-28：这些条目可能有 1000+ 字（> bge 的 512 token 批上限 → llama-server 500），
  // 超长也按同一窗切块。
  const pushEntry = (kind, hash, ts, text) => {
    const cs = text.length > size ? chunkText(text, size, step) : [text];
    for (let i = 0; i < cs.length; i += 1) out.push({ k: kind, hash, ts, n: i, nc: cs.length, text: cs[i] });
  };
  for (const n of readJsonl(path.join(memDir, "behavior", "notes.jsonl"))) {
    if (!n || n.voided) continue;
    const text = String(n.text || "").trim();
    if (!text) continue;
    pushEntry("note", String(n.hash || ""), String(n.ts || ""), text);
  }
  for (const r of readJsonl(path.join(memDir, "behavior", "relations.jsonl"))) {
    if (!r || r.voided) continue;
    const text = [String(r.keyword || "").trim(), String(r.meaning || "").trim()].filter(Boolean).join("：").trim();
    if (!text) continue;
    pushEntry("relation", String(r.hash || ""), String(r.ts || ""), text);
  }
  for (const e of readJsonl(path.join(memDir, "deep", "experiences.jsonl"))) {
    if (!e || e.voided) continue;
    const text = String(e.text || [e.situation, e.judgment, e.basis, e.boundary].filter(Boolean).join("｜")).trim();
    if (!text) continue;
    pushEntry("experience", String(e.hash || ""), String(e.ts || ""), text);
  }

  return out;
}

async function embedBatch(texts, { endpoint, timeoutMs = 30000, fetchImpl = fetch } = {}) {
  // 2026-12-28：llama-server 会偶发 500（也见过瞬时失败），重试 4 次，退避 0.6s/1.2s/1.8s。
  let lastErr = null;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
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
      if (data.length !== texts.length) throw new Error("embedding count mismatch " + data.length + "/" + texts.length);
      return { vecs: data.map((d) => norm(d.embedding)), model: String((j && j.model) || "") };
    } catch (err) {
      lastErr = err;
      if (attempt === 4) throw err;
      await new Promise((z) => setTimeout(z, 600 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function buildSourceIndex({ memDir, cfg = {}, fetchImpl = fetch, log = () => {} } = {}) {
  const c = { ...SOURCE_DEFAULTS, ...cfg };
  const docs = collectSourceDocs(memDir, c);
  if (!docs.length) throw new Error("没有可嵌入的长期来源");
  const B = 32;
  let dim = 0;
  let model = "";
  const allVecs = [];
  const t0 = Date.now();
  for (let i = 0; i < docs.length; i += B) {
    const part = docs.slice(i, i + B).map((d) => String(d.text || "").slice(0, 2000));
    const got = await embedBatch(part, {
      endpoint: c.endpoint,
      timeoutMs: Math.max(30000, Number(c.timeoutMs) || 30000),
      fetchImpl,
    });
    if (!got.vecs.length) throw new Error("embedding returned no vectors");
    if (!dim) dim = got.vecs[0].length;
    if (got.model && !model) model = got.model;
    for (const v of got.vecs) {
      if (!Array.isArray(v) || v.length !== dim) throw new Error("embedding dim mismatch");
      allVecs.push(v);
    }
    if (i % (B * 20) === 0) log("已嵌 " + Math.min(docs.length, i + B) + "/" + docs.length);
  }
  const flat = new Float32Array(allVecs.length * dim);
  for (let i = 0; i < allVecs.length; i += 1) flat.set(allVecs[i], i * dim);
  const counts = {};
  for (const d of docs) counts[d.k] = (counts[d.k] || 0) + 1;
  const paths = sourceIndexPaths(memDir);
  fs.mkdirSync(path.dirname(paths.docs), { recursive: true });
  const meta = {
    v: 1, dim, model, builtAt: new Date().toISOString(),
    chunkChars: Number(c.chunkChars) || SOURCE_DEFAULTS.chunkChars,
    chunkStep: Number(c.chunkStep) || SOURCE_DEFAULTS.chunkStep,
    docs: docs.length, counts, bytes: flat.byteLength,
  };
  fs.writeFileSync(paths.vec, Buffer.from(flat.buffer));
  fs.writeFileSync(paths.docs, docs.map((d) => JSON.stringify(d)).join("\n") + "\n", "utf8");
  fs.writeFileSync(paths.meta, JSON.stringify(meta, null, 2) + "\n", "utf8");
  return { ...meta, seconds: Math.round((Date.now() - t0) / 100) / 10, paths };
}

let loadCache = { key: "", value: null };

export function loadSourceIndex(memDir) {
  const p = sourceIndexPaths(memDir);
  let st;
  try { st = fs.statSync(p.docs); } catch { return null; }
  let vst;
  try { vst = fs.statSync(p.vec); } catch { return null; }
  const key = p.docs + "|" + st.size + "|" + st.mtimeMs + "|" + vst.size + "|" + vst.mtimeMs;
  if (loadCache.key === key) return loadCache.value;
  let meta; let docs; let raw;
  try {
    meta = JSON.parse(fs.readFileSync(p.meta, "utf8"));
    docs = readJsonl(p.docs);
    raw = fs.readFileSync(p.vec);
  } catch { return null; }
  if (!meta || !meta.dim || docs.length !== meta.docs) return null;
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const vecs = new Float32Array(ab);
  if (vecs.length !== docs.length * meta.dim) return null;
  const value = { meta, docs, vecs, dim: meta.dim };
  loadCache = { key, value };
  return value;
}

export function scopeForSourceFilter(index, filter) {
  if (!filter) return null;
  const dirs = Array.isArray(filter.dirs) ? filter.dirs.map(String) : [];
  if (!filter.type && !filter.subtype && !dirs.length) return null;
  const ids = new Set();
  const wheres = new Set();
  for (const d of index.docs) {
    if (d.k !== "timeline") continue;
    if (filter.type && d.ct !== filter.type) continue;
    if (filter.subtype && d.cs !== filter.subtype) continue;
    if (dirs.length && !dirs.some((x) => (d.labels || []).includes(x))) continue;
    ids.add(d.id);
    for (const w of d.rounds || []) wheres.add(w);
  }
  return { ids, wheres, rounds: wheres.size, entries: ids.size };
}

export function describeSourceFilter(filter) {
  if (!filter) return "";
  const dirs = Array.isArray(filter.dirs) ? filter.dirs : [];
  return [
    filter.type ? "type=" + filter.type : "",
    filter.subtype ? "subtype=" + filter.subtype : "",
    dirs.length ? "direction=" + dirs.join("+") : "",
  ].filter(Boolean).join("、");
}

export function rankSourceHits(index, unitVecs, opts = {}) {
  const docs = index.docs;
  const vecs = index.vecs;
  const dim = index.dim;
  const scope = opts.scope || null;
  const kinds = opts.kinds instanceof Set ? opts.kinds : null;
  const sinceMs = opts.sinceMs == null ? null : Number(opts.sinceMs);
  const untilMs = opts.untilMs == null ? null : Number(opts.untilMs);
  const topK = Math.max(1, Math.min(30, Number(opts.topK) || SOURCE_DEFAULTS.topK));
  const minScore = Number(opts.minScore) || 0;

  const groups = new Map();
  for (let i = 0; i < docs.length; i += 1) {
    const d = docs[i];
    if (kinds && !kinds.has(d.k)) continue;
    if (scope) {
      if (d.k === "timeline") { if (!scope.ids.has(d.id)) continue; }
      else if (d.k === "dialogue") { if (!scope.wheres.has(d.where)) continue; }
      else continue;
    }
    if (sinceMs !== null || untilMs !== null) {
      const t = Date.parse(String(d.ts || ""));
      if (!Number.isFinite(t)) continue;
      if (sinceMs !== null && t < sinceMs) continue;
      if (untilMs !== null && t > untilMs) continue;
    }
    const off = i * dim;
    let s = -Infinity;
    for (let u = 0; u < unitVecs.length; u += 1) {
      const q = unitVecs[u];
      let t = 0;
      for (let j = 0; j < dim; j += 1) t += q[j] * vecs[off + j];
      if (t > s) s = t;
    }
    const key = d.k === "dialogue" ? "d:" + d.where : d.k === "timeline" ? "t:" + d.id : "x:" + d.k + ":" + d.hash;
    const prev = groups.get(key);
    if (!prev || s > prev.score) groups.set(key, { score: s, index: i, doc: d });
  }
  const all = [...groups.values()].filter((g) => g.score >= minScore).sort((a, b) => b.score - a.score);
  const out = [];
  for (const g of all) {
    if (out.length >= topK) break;
    out.push(g);
  }
  // 话题条目命中 → 同一轮的对话块不算第二条（按轮次去重）
  const covered = new Set();
  for (const g of out) if (g.doc.k === "timeline") for (const w of g.doc.rounds || []) covered.add(w);
  for (let i = out.length - 1; i >= 0; i -= 1) {
    if (out[i].doc.k === "dialogue" && covered.has(out[i].doc.where)) out.splice(i, 1);
  }
  // 话题条目补一行原话摘录（方便看/核），不改变命中计数。
  for (const g of out) {
    if (g.doc.k !== "timeline") continue;
    const w0 = (g.doc.rounds || [])[0];
    if (!w0) continue;
    const samples = [];
    for (const d of docs) {
      if (d.k === "dialogue" && d.where === w0 && d.n === 0) samples.push(d);
      if (samples.length >= 2) break;
    }
    if (samples.length) g.samples = samples;
  }
  return out;
}

function clipText(s, n) {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
}

function dayOf(ts) {
  const m = String(ts || "").match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

// 一条候选 → 若干行（手动块和自动块共用；sampleLimit 自动块只给 1 条原话摘录）。
function sourceHitLines(hits, maxChars, sampleLimit = 2) {
  const lines = [];
  let n = 0;
  for (const g of hits) {
    const d = g.doc;
    n += 1;
    if (d.k === "dialogue") {
      const who = d.sp === "user" ? "用户原话" : "雪风原话";
      const id = String(d.hash || "").slice(0, 8);
      lines.push(n + ". [" + who + "·" + dayOf(d.ts) + "] " + clipText(d.text, maxChars) + "（#" + id + "）");
    } else if (d.k === "timeline") {
      const rv = d.review === "pending" ? "待确认" : d.review === "confirmed" ? "已确认" : "未标";
      const tag = [d.ct, d.cs].filter(Boolean).join("/") || "未分类";
      const bits = ["[" + "话题·" + tag + "·" + rv + "]", d.title || clipText(d.text, 80)];
      if (d.labels && d.labels.length) bits.push("方向：" + d.labels.join("、"));
      bits.push("原文 " + (d.rounds ? d.rounds.length : 0) + " 轮");
      lines.push(n + ". " + bits.join("｜"));
      for (const s of (g.samples || []).slice(0, sampleLimit)) {
        const sw = s.sp === "user" ? "用户原话" : "雪风原话";
        lines.push("   ↳ [" + sw + "·" + dayOf(s.ts) + "] " + clipText(s.text, Math.min(120, maxChars)));
      }
    } else {
      const lab = SOURCE_KIND_LABEL[d.k] || d.k;
      const id = String(d.hash || "").slice(0, 8);
      lines.push(n + ". [" + lab + "·" + dayOf(d.ts) + "] " + clipText(d.text, maxChars) + "（#" + id + "）");
    }
  }
  return lines;
}

export function formatSourceBlock(hits, opts = {}) {
  if (!hits || !hits.length) return "";
  const maxChars = Number(opts.maxChars) > 0 ? Number(opts.maxChars) : SOURCE_DEFAULTS.maxChars;
  const lines = ["【语义补充·长期来源】按意思找的候选（不是字面命中，可能不相关；带出处可核原文）：", ...sourceHitLines(hits, maxChars)];
  const foot = ["语义 top" + hits.length];
  if (opts.filterDesc) foot.push("标签范围：" + opts.filterDesc);
  if (opts.scopeInfo) foot.push("范围内 话题 " + opts.scopeInfo.entries + " 条 / 原文 " + opts.scopeInfo.rounds + " 轮");
  if (opts.counts) foot.push("索引 对话 " + (opts.counts.dialogue || 0) + " 块 / 话题 " + (opts.counts.timeline || 0) + " 条");
  lines.push("（" + foot.join("；") + "）");
  let out = lines.join("\n");
  const cap = Number(opts.maxBlockChars) > 0 ? Number(opts.maxBlockChars) : SOURCE_DEFAULTS.maxBlockChars;
  if (out.length > cap) out = out.slice(0, cap) + "…";
  return out;
}

// 2026-12-29：自动「顺手取回」的小候选块（只给一条；比手动块短，不带索引计数页脚）。
export function formatSourceAutoBlock(hits, opts = {}) {
  if (!hits || !hits.length) return "";
  const maxChars = Number(opts.maxChars) > 0 ? Number(opts.maxChars) : SOURCE_AUTO_DEFAULTS.maxChars;
  const lines = [
    "【记忆·语义候选·长期来源】按意思翻到的旧事（只是候选，可能不相关；不是字面命中）：",
    ...sourceHitLines(hits, maxChars, 1),
    "（不相关就忽略；要细看用 memory_read）",
  ];
  let out = lines.join("\n");
  const cap = Number(opts.maxBlockChars) > 0 ? Number(opts.maxBlockChars) : SOURCE_AUTO_DEFAULTS.maxBlockChars;
  if (out.length > cap) out = out.slice(0, cap) + "…";
  return out;
}

export async function sourceRecallForQuery({ memDir, text, cfg = {}, filter = null, kinds = null, sinceMs = null, untilMs = null, fetchImpl = fetch, onError = null } = {}) {
  const c = { ...SOURCE_DEFAULTS, ...cfg };
  if (c.enabled !== true) return null;
  const units = semanticQueryUnits(text);
  if (!units.length) return { hits: [], block: "", note: "query 没有可用的查询单元" };
  const index = loadSourceIndex(memDir);
  if (!index) return { hits: [], block: "", note: "长期来源语义索引还没建：node tools/source-index.mjs build" };
  const scope = filter ? scopeForSourceFilter(index, filter) : null;
  if (filter && scope && scope.entries === 0) {
    return { hits: [], block: "", scopeInfo: scope, note: "标签范围里没有可用的话题（圈内 0 条）" };
  }
  let vecs;
  try {
    const got = await embedBatch(units, { endpoint: c.endpoint, timeoutMs: c.timeoutMs, fetchImpl });
    vecs = got.vecs;
  } catch (err) {
    if (typeof onError === "function") { try { onError(err); } catch {} }
    return { hits: [], block: "", note: "语义查询嵌入失败：" + (err?.message || err) };
  }
  const topK = Number(c.topK) > 0 ? Math.min(30, Number(c.topK)) : SOURCE_DEFAULTS.topK;
  const hits = rankSourceHits(index, vecs, {
    scope, kinds, sinceMs, untilMs, topK,
    minScore: Number(c.minScore) || 0,
  });
  const block = formatSourceBlock(hits, {
    maxChars: c.maxChars, maxBlockChars: c.maxBlockChars,
    filterDesc: describeSourceFilter(filter),
    scopeInfo: scope, counts: index.meta.counts || {},
  });
  return { hits: hits.length, block, scopeInfo: scope, topK };
}

// 2026-12-29：每轮 pre-step 的长期来源小候选（只在 semanticSource.enabled 且 semanticSource.auto.enabled 时跑）。
// 只当候选：topK 默认 1、正文最多 120 字、整块最多 420 字；minScore 默认 0.78 过线才带。
// 两道闸：① 查询太短（默认 <6 个实字）不算；② 最高分那条是「和这句话几乎一样的旧原话」（回声）→ 整轮不带，
// 也不拿第二名顶替（实测跳过回声后第二名常是无关句，更吵）。
// 嵌入失败 / 索引没建不抛错，只返回 note，让 pre-step 记一行 diag、这轮当没这回事。
function plainForEcho(s) {
  return String(s || "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function sourceHitIdOf(d) {
  if (!d) return "";
  return String(d.k === "timeline" ? d.id : d.hash || "");
}

export async function sourceAutoRecallForTurn({ memDir, text, cfg = {}, fetchImpl = fetch, onError = null } = {}) {
  const c = { ...SOURCE_DEFAULTS, ...cfg };
  const a = { ...SOURCE_AUTO_DEFAULTS, ...(c.auto || {}) };
  if (c.enabled !== true || a.enabled !== true) return null;
  const raw = String(text || "").trim();
  const minQ = Number(a.minQueryChars) > 0 ? Number(a.minQueryChars) : SOURCE_AUTO_DEFAULTS.minQueryChars;
  const qPlain = plainForEcho(raw);
  if (qPlain.length < minQ) return { hits: 0, block: "", topScore: 0, skipped: "short" };
  const units = semanticQueryUnits(raw);
  if (!units.length) return { hits: 0, block: "", topScore: 0, skipped: "no-units" };
  const index = loadSourceIndex(memDir);
  if (!index) return { hits: 0, block: "", topScore: 0, skipped: "no-index", note: "长期来源语义索引还没建：node tools/source-index.mjs build" };
  let vecs;
  try {
    const got = await embedBatch(units, { endpoint: c.endpoint, timeoutMs: c.timeoutMs, fetchImpl });
    vecs = got.vecs;
  } catch (err) {
    if (typeof onError === "function") { try { onError(err); } catch {} }
    return { hits: 0, block: "", topScore: 0, skipped: "embed-error" };
  }
  const topK = Math.max(1, Math.min(3, Number(a.topK) || 1));
  const minScore = Number.isFinite(Number(a.minScore)) ? Number(a.minScore) : SOURCE_AUTO_DEFAULTS.minScore;
  // 先按 minScore 0 排（好把「差一点」的最高分写进 diag，便于攒样本调阈值），过线判断在下面自己做。
  const ranked = rankSourceHits(index, vecs, { topK, minScore: 0 });
  const top = ranked[0];
  if (!top || top.score < minScore) return { hits: 0, block: "", topScore: top ? top.score : 0, skipped: "below-threshold" };
  const topPlain = plainForEcho(top.doc.text);
  // 2026-12-29 19:33 修：被长句整段包含的短旧句也算回声——真实例子：用户说「重启好了，看样子……」，
  // semanticQueryUnits 按标点切成「重启好了」这个查询单元，1.000 捞回 11-23 的「重启好了」。
  // 所以不再要求 topPlain.length >= 8：只要旧原话被本句包含（≥2 实字）就不算候选。
  const echo = top.doc.k === "dialogue" && topPlain.length >= 2 && (topPlain === qPlain
    || qPlain.includes(topPlain)
    || (qPlain.length >= 8 && topPlain.includes(qPlain)));
  if (echo) return { hits: 0, block: "", topScore: top.score, skipped: "echo" };
  const picked = ranked.slice(0, topK);
  const block = formatSourceAutoBlock(picked, { maxChars: a.maxChars, maxBlockChars: a.maxBlockChars });
  return { hits: picked.length, block, topScore: top.score, topKind: top.doc.k, topHash: sourceHitIdOf(top.doc), topText: String(top.doc.title || top.doc.text || "").replace(/\s+/g, " ").slice(0, 60) };
}
