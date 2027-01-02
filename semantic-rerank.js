// semantic-rerank.js — 2027-01-02 语义候选重排（独立可选组件；默认关）
//
// 每轮新用户消息（pre-step）：
//   1) 原问法向量 topK（复用 semantic-recall.js 的现行索引 + 生效行过滤）；
//   2) 可选：让模型把用户的话扩写（口语→书面、纠错、指代补全、关键词），把扩写命中的候选并进池子；
//   3) 把候选（标题 + 正文前 200 字）连同用户画像交给模型重排，只选 1 条；选 0 = 不相关，这轮不带；
//   4) 返回「【记忆·语义候选·重排】」一块候选提示（只是候选，不是字面命中）。
//
// 只有 config.semanticRerank.enabled === true 时，主插件 pre-step 才会动态 import 这个模块并调用。
// 关着：不加载、不读索引、不发请求、不调模型。不改原条目 / 索引 / 工具表 / 记忆 schema。
//
// 2027-01-02 实验（43 条自写问法，非盲测；口径见 docs/语义召回.md）：
//   原问法向量 top1 39/43；带画像重排 43/43；综合（top5 ∪ 扩写候选 → 带画像重排）43/43；
//   负样 12 条重排都选 0。模型是 deepseek-chat（实际 deepseek-flash），temperature 0。

import { semanticActiveRows, semanticQueryUnits, embedText, rankSemanticDocs } from "./semantic-recall.js";
import { readUserProfile } from "./lib/user-profile.js";

export const SEMANTIC_RERANK_DEFAULTS = {
  enabled: true,
  minQueryChars: 6,
  needJudge: true,
  needJudgeMaxTokens: 500,
  needJudgeTimeoutMs: 20000,
  topK: 5,
  threshold: 0.8,
  endpoint: "http://127.0.0.1:52097/v1/embeddings",
  timeoutMs: 1200,
  expand: { enabled: true, count: 8, timeoutMs: 30000, maxTokens: 2400 },
  withProfile: true,
  poolMax: 12,
  rerankTimeoutMs: 30000,
  rerankMaxTokens: 80,
  maxChars: 320,
  model: null,
};

export function mergeRerankConfig(raw) {
  const d = SEMANTIC_RERANK_DEFAULTS;
  const r = raw && typeof raw === "object" ? raw : {};
  const e = r.expand && typeof r.expand === "object" ? r.expand : (r.expand === false ? { enabled: false } : {});
  return { ...d, ...r, expand: { ...d.expand, ...e } };
}

const LAYER_LABEL = { user: "用户档案", memo: "便签", lorebook: "书签", sayings: "常言", circle: "圈子印象" };

export function formatRerankedCandidate(hit, opts) {
  const o = opts || {};
  const maxChars = Number.isFinite(Number(o.maxChars)) && Number(o.maxChars) > 0 ? Number(o.maxChars) : 320;
  const label = LAYER_LABEL[hit.layer] || hit.layer || "记忆";
  const t = String(hit.text || "").replace(/\s+/g, " ").trim();
  const short = String(hit.id || "").slice(0, 8);
  const snip = t.length > maxChars ? t.slice(0, maxChars) + "…" : t;
  return [
    "【记忆·语义候选·重排】按用户的话，从向量候选里重排挑出 1 条（只是候选，可能不相关；不是字面命中）：",
    "- [" + label + "] " + snip + "（#" + short + "）",
    "（不相关就忽略；要核对原文用 memory_read mode=locate hash=" + short + "）",
  ].join("\n");
}

export function buildExpansionPrompt(text) {
  const lines = [
    "你是中文语义检索的查询扩写助手。用户会用日常口语、网络流行语，可能有错别字、同音字、缩写、别名、指代或省略。",
    "你要把用户这句话扩写成一组用于「语义向量检索」的中文查询，帮他从旧记忆里找回相关内容。",
    "",
    "请给出 6 到 10 条扩写，按下面方向各写一些：",
    "A. 同义改写：口语换成标准中文书面说法，给 2 到 3 条不同措辞。",
    "B. 纠错：错别字、同音字、拼音缩写、网络流行词改成常见写法或全称；不确定的保留原词。",
    "C. 补全与预测：原话里的「那个」「这事」等指代，用最可能的指代对象替换（可以是常见叫法或同类词）；原话没说的例子、相关说法、常见表达，按常识补 1 到 2 条。",
    "D. 关键词：把核心概念拆成 2 到 8 个字的短语，可以写成一条用空格分开的关键词串。",
    "",
    "每条要能独立拿去检索；保留原话的专名、否定、数字；不要编造人名、数字、日期；不要解释。",
    '只输出一行 JSON：{"expansions":["...", "..."]}，不要代码块。',
    "",
    "用户原话：「" + String(text || "").trim() + "」",
  ];
  return lines.join("\n");
}

export function buildRerankPrompt(opts) {
  const o = opts || {};
  const query = String(o.query || "").trim();
  const cands = Array.isArray(o.candidates) ? o.candidates : [];
  const profile = String(o.profile || "").trim();
  const parts = [
    "你是记忆检索的重排员。用户用一句口语或简写的话，想找回他以前说过的某条内容。下面是从记忆库里初步找出的候选，按相似度从高到低排，可能不对题，也可能只是字面像。",
    "请结合用户的话和候选内容，判断用户最可能想找的是哪一条。注意区分主题相近但不对题的条目：用户问的具体事情和候选里写的是否真对得上。",
    "如果候选里没有一条真的对得上用户的话，不要硬选，pick 填 0。",
  ];
  if (profile) parts.push("【用户画像·供参考】\n" + profile);
  parts.push("【用户的话】\n" + query);
  const candLines = cands.map(function (c, i) {
    const title = String(c.title || "").trim() || "（无标题）";
    const text = String(c.text || "").replace(/\s+/g, " ").slice(0, 200);
    return "[" + (i + 1) + "] 标题：" + title + " ｜ 内容：" + text;
  });
  parts.push("【候选】\n" + candLines.join("\n"));
  parts.push('只输出一行 JSON：{"pick": 序号}。序号填你选的那条；都不相关就填 0。');
  return parts.join("\n\n");
}

// 2027-01-02：该不该找——先判这句要不要翻旧记忆；不用就整轮不找（不嵌、不扩写、不重排）。
export function buildNeedJudgePrompt(text) {
  const head = [
    "你是记忆检索的「该不该找」判官。助手有一个旧记忆库：以前的对话、用户的偏好/约定/经历、人物，以及我们攒下来的梗/黑话/说法/出处/口径（常言）。",
    "判断：用户这句话，值不值得去翻一下这个旧记忆库，看有没有相关的旧内容可以参考？",
    "",
    "值得找（need=true）：",
    "1) 提到或问到用户自己的事：家乡、成长、喜好、口味、习惯、工作方式、约定、称呼、观点——即使是用陈述句说、像在提醒或抱怨；",
    "2) 提到或问到我们以前攒过的东西：梗、黑话、缩写、外号、出处、说法、口径、人物、旧事；",
    "3) 在问某个词/说法/梗是什么意思、从哪来、为什么。",
    "",
    "不值得找（need=false）：",
    "- 打招呼、应答、确认（好的、行、ok、重启好了、可以、辛苦了）；",
    "- 报状态、闲聊当下的生活（刚去吃饭了、我去睡了）；",
    "- 聊当前任务/方案/代码/文件/测试/插件怎么改、下指令、问进度、汇报结果、讨论要不要做某个功能。",
    "",
    "补充——这些也属于「不值得找」：",
    "- 刚发生的新内容（记忆里通常还没有）：刚出的新闻、刚发布的版本/模型、刚看到的动态；",
    "- 时间很近的新消息；",
    "- 别人身上的新鲜事（别人的动态、别人的八卦、别人的新消息）。注意：我们攒过的旧梗、旧说法、关于某人的旧条目不算这一类。",
    "",
    "注意：是「翻旧记忆」，不是联网搜索，也不是读当前文件。",
    "拿不准：如果看起来是在聊当前这摊事，false；如果像是提到旧事/旧人/旧说法，true。",
    '只输出一行 JSON：{"need": true 或 false, "reason": "不超过 20 字"}',
  ];
  return head.join("\n") + "\n\n用户的话：「" + String(text || "").trim().slice(0, 500) + "」";
}

export function parseNeedVerdict(raw) {
  let t = String(raw || "").trim();
  t = t.replace(/\x60{3}[A-Za-z0-9_-]*/g, "").trim();
  const fromObj = function (o) {
    if (!o || typeof o !== "object") return null;
    if (typeof o.need === "boolean") return { need: o.need, reason: String(o.reason || "").slice(0, 60) };
    if (o.need === "true" || o.need === "false") return { need: o.need === "true", reason: String(o.reason || "").slice(0, 60) };
    if (o.need === 1 || o.need === 0) return { need: Boolean(o.need), reason: String(o.reason || "").slice(0, 60) };
    return null;
  };
  const tryText = function (txt) {
    let o = null;
    try { o = JSON.parse(txt); } catch {}
    let got = fromObj(o);
    if (got) return got;
    try { got = fromObj(JSON.parse(String(txt).replace(/,\s*([\]}])/g, "$1"))); } catch {}
    return got || null;
  };
  let got = tryText(t);
  if (got) return got;
  const objs = braceObjects(t);
  for (let i = 0; i < objs.length; i += 1) { got = tryText(objs[i]); if (got) return got; }
  const m = t.match(/"need"\s*:\s*(true|false)/i);
  if (m) return { need: m[1].toLowerCase() === "true", reason: "" };
  if (/^\s*true\s*$/i.test(t)) return { need: true, reason: "" };
  if (/^\s*false\s*$/i.test(t)) return { need: false, reason: "" };
  return null;
}

function braceObjects(text) {
  const out = [];
  const s = String(text || "");
  for (let start = 0; start < s.length; start += 1) {
    if (s[start] !== "{") continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i += 1) {
      const ch = s[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) { out.push(s.slice(start, i + 1)); start = i; break; }
      }
    }
  }
  return out;
}

function expansionsOfParsed(obj) {
  if (!obj) return null;
  if (Array.isArray(obj)) return obj;
  if (Array.isArray(obj.expansions)) return obj.expansions;
  return null;
}

export function parseExpansions(raw, maxCount) {
  const cap = Number.isFinite(Number(maxCount)) && Number(maxCount) > 0 ? Number(maxCount) : 8;
  let t = String(raw || "").trim();
  // 2027-01-02 打磨：容错——代码围栏可能不在开头/结尾；模型可能在 JSON 前后带话；可能回纯数组或带尾逗号。
  t = t.replace(/\x60{3}[A-Za-z0-9_-]*/g, "").trim();
  const tryText = function (txt) {
    let obj = null;
    try { obj = JSON.parse(txt); } catch {}
    let got = expansionsOfParsed(obj);
    if (got) return got;
    try {
      const fixed = String(txt).replace(/,\s*([\]}])/g, "$1");
      obj = JSON.parse(fixed);
      got = expansionsOfParsed(obj);
      if (got) return got;
    } catch {}
    return null;
  };
  let arr = tryText(t);
  if (!arr) {
    const objs = braceObjects(t);
    for (let i = 0; i < objs.length; i += 1) {
      const got = tryText(objs[i]);
      if (got && got.length) { arr = got; break; }
    }
  }
  if (!arr) {
    const m = t.match(/\[[\s\S]*\]/);
    if (m) { const got = tryText(m[0]); if (got) arr = got; }
  }
  const out = [];
  for (const x of (arr || [])) {
    let v = "";
    if (typeof x === "string") v = x;
    else if (x && typeof x === "object") v = String(x.query || x.q || x.text || x.expansion || "");
    v = v.trim();
    if (!v || v.length > 120) continue;
    if (!out.includes(v)) out.push(v);
    if (out.length >= cap) break;
  }
  return out;
}

export function parseRerankPick(raw, n) {
  const total = Math.max(0, Number(n) || 0);
  let t = String(raw || "").trim();
  t = t.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  let pick = null;
  const m = t.match(/\{[\s\S]*?\}/);
  if (m) { try { const o = JSON.parse(m[0]); if (Number.isInteger(o.pick)) pick = o.pick; } catch {} }
  if (pick === null) { const k = t.match(/"pick"\s*:\s*(\d+)/); if (k) pick = Number(k[1]); }
  if (pick === null) { const only = t.match(/^\s*(\d+)\s*$/); if (only) pick = Number(only[1]); }
  if (pick === null || !Number.isInteger(pick) || pick < 0 || pick > total) return null;
  return pick;
}

export async function semanticRerankCandidates(args) {
  const a = args || {};
  const c = mergeRerankConfig(a.cfg || {});
  const rows = Array.isArray(a.rows) ? a.rows : [];
  const fetchImpl = a.fetchImpl || fetch;
  const err = typeof a.onError === "function" ? a.onError : function () {};
  const units = semanticQueryUnits(a.text || "");
  const byId = new Map();
  for (const unit of units) {
    let vec;
    try { vec = await embedText(unit, { endpoint: c.endpoint, timeoutMs: c.timeoutMs, fetchImpl: fetchImpl }); }
    catch (e) { try { err(e); } catch {} continue; }
    const per = Math.max(1, Number(c.topK) || 5, 8);
    for (const hit of rankSemanticDocs(rows, vec, per, { threshold: c.threshold })) {
      if (!hit || !hit.id) continue;
      const prev = byId.get(hit.id);
      if (!prev || hit.score > prev.score) byId.set(hit.id, { ...hit });
    }
  }
  return [...byId.values()].sort(function (x, y) { return y.score - x.score; }).slice(0, Math.max(1, Number(c.topK) || 5));
}

export async function semanticRerankForTurn(args) {
  const a = args || {};
  const c = mergeRerankConfig(a.cfg || {});
  if (c.enabled !== true) return null;
  if (typeof a.chat !== "function") return null;
  const memDir = a.memDir;
  const text = String(a.text || "").trim();
  if (!text) return null;
  const fetchImpl = a.fetchImpl || fetch;
  const err = typeof a.onError === "function" ? a.onError : function () {};
  const note = typeof a.onNote === "function" ? a.onNote : function () {};
  const tStart = Date.now();
  // 2027-01-02：短句闸（同 semanticSource.auto 的 minQueryChars 口径）——「重启好了」「好的」「在吗」这种先不跑。
  const plainChars = text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "").length;
  const minQ = Number.isFinite(Number(c.minQueryChars)) && Number(c.minQueryChars) > 0 ? Number(c.minQueryChars) : 6;
  if (plainChars < minQ) { note("太短（" + plainChars + " 个实字 < " + minQ + "），这轮不算"); return null; }
  const rows = semanticActiveRows(memDir);
  if (!rows.length) return null;
  // 2027-01-02：该不该找——先判一句。不用就整轮不找；判官失败/解析不了 → 保守跳过（宁可不带）。
  if (c.needJudge !== false) {
    let rawJudge = "";
    try {
      rawJudge = await a.chat(buildNeedJudgePrompt(text), { maxTokens: c.needJudgeMaxTokens, timeoutMs: c.needJudgeTimeoutMs });
    } catch (e) { try { err(e); } catch {} note("该不该找：判官调用失败，这轮不找"); return null; }
    const nv = parseNeedVerdict(rawJudge);
    if (!nv) { note("该不该找：判官输出无法解析，这轮不找"); return null; }
    if (!nv.need) { note("该不该找：不用（" + (nv.reason || "") + "）"); return null; }
    note("该不该找：要（" + (nv.reason || "") + "）");
  }
  let base = [];
  try { base = await semanticRerankCandidates({ rows, text: text, cfg: c, fetchImpl: fetchImpl, onError: err }); }
  catch (e) { try { err(e); } catch {} return null; }
  if (!base.length) return null;
  const pool = new Map();
  for (const h of base) pool.set(h.id, h);
  let expansions = [];
  let expandMs = 0;
  if (c.expand && c.expand.enabled !== false) {
    const tExp = Date.now();
    try {
      const rawExp = await a.chat(buildExpansionPrompt(text), { maxTokens: c.expand.maxTokens, timeoutMs: c.expand.timeoutMs });
      expandMs = Date.now() - tExp;
      expansions = parseExpansions(rawExp, c.expand.count).filter(function (x) { return x !== text; });
      if (!expansions.length) {
        const rawStr = String(rawExp == null ? "" : rawExp);
        const preview = rawStr.replace(/\s+/g, " ").trim().slice(0, 120);
        note("扩写没有拿到可用结果（原始回复 " + rawStr.length + " 字：" + (preview || "（空）") + "；" + expandMs + "ms），只用向量候选");
      } else {
        note("扩写 " + expansions.length + " 条（" + expandMs + "ms）");
      }
    } catch (e) { expandMs = Date.now() - tExp; try { err(e); } catch {} }
  }
  if (expansions.length) {
    for (const ex of expansions) {
      for (const unit of semanticQueryUnits(ex)) {
        let vec;
        try { vec = await embedText(unit, { endpoint: c.endpoint, timeoutMs: c.timeoutMs, fetchImpl: fetchImpl }); }
        catch (e) { continue; }
        for (const hit of rankSemanticDocs(rows, vec, 1, { threshold: c.threshold })) {
          if (hit && hit.id && !pool.has(hit.id)) pool.set(hit.id, { ...hit });
        }
      }
    }
  }
  const cands = [...pool.values()].slice(0, Math.max(1, Number(c.poolMax) || 12));
  let profileText = "";
  if (c.withProfile !== false) {
    if (typeof a.profile === "string") profileText = a.profile;
    else {
      try { const up = readUserProfile(memDir); profileText = String((up && up.text) || ""); } catch {}
    }
  }
  let rawPick = "";
  try {
    rawPick = await a.chat(buildRerankPrompt({ query: text, candidates: cands, profile: profileText }), { maxTokens: c.rerankMaxTokens, timeoutMs: c.rerankTimeoutMs });
  } catch (e) { try { err(e); } catch {} return null; }
  const pick = parseRerankPick(rawPick, cands.length);
  if (pick === null) { note("模型输出无法解析为重排序号，这轮不带（总 " + (Date.now() - tStart) + "ms）"); return null; }
  if (pick === 0) { note("重排认为 " + cands.length + " 条候选都不相关，这轮不带（总 " + (Date.now() - tStart) + "ms）"); return null; }
  const hit = cands[pick - 1];
  if (!hit) return null;
  return {
    layer: hit.layer,
    id: hit.id,
    title: hit.title,
    text: hit.text,
    score: hit.score,
    pick: pick,
    nCandidates: cands.length,
    expansions: expansions.length,
    withProfile: Boolean(profileText),
    expandMs: expandMs,
    ms: Date.now() - tStart,
    block: formatRerankedCandidate(hit, { maxChars: c.maxChars }),
  };
}
