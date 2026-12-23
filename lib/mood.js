/**
 * 用户情绪值（2026-12-23 丹阳定）——「反向情绪」：猜的是用户的情绪，不是模型自己的。
 *
 * 纯本地、零模型：按 12-07 的情绪三态词表（307 词）做字面匹配，折成单一标量
 * -10..+10（0=平静，正=好，负=烦/累/低落）。隔一段时间由 index.js 注入给模型看一次。
 * 数值只由插件维护：模型只读不改；不进检索权重/重要度（沿用 2026-11-19 的情绪不进检索口径）。
 *
 * 加减：单句强度 2 → ±2；连续两条同向的轻度（强度1）→ 第二条 ±1；每条用户消息最多 ±2。
 * 时间：每小时往 0 回 1 格；≥6 小时没说话算睡了一觉 → 醒来不按小时衰减、只往 0 挪 3 格。
 * 注入：值非 0 时，距上次 ≥30 分钟或 ≥10 轮（用户消息）才给模型看一次。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LEXICON_PATH = path.join(HERE, "..", "mood-lexicon.jsonl");

export const MOOD_DEFAULTS = {
  enabled: true,
  min: -10,
  max: 10,
  decayMinutes: 60,
  wakeGapHours: 6,
  wakeShift: 3,
  injectMinutes: 30,
  injectTurns: 10,
  maxPerTurn: 2,
};

let cachedLexicon = null;

/** 读词表（307 词）。坏行跳过，不拖垮整个插件。 */
export function loadMoodLexicon(file = LEXICON_PATH) {
  if (file === LEXICON_PATH && cachedLexicon) return cachedLexicon;
  const out = [];
  let raw = "";
  try { raw = fs.readFileSync(file, "utf8"); } catch { return out; }
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (!e || typeof e.w !== "string" || !e.w) continue;
      const p = Number(e.p);
      if (p !== -1 && p !== 0 && p !== 1) continue;
      const i = Number(e.i) === 2 ? 2 : 1;
      out.push({ w: e.w, p, i, t: Array.isArray(e.t) ? e.t : [], ex: Array.isArray(e.ex) ? e.ex : [] });
    } catch { /* 坏行跳过 */ }
  }
  if (file === LEXICON_PATH) cachedLexicon = out;
  return out;
}

export function splitMoodSentences(text) {
  return String(text || "")
    .split(/(?<=[。！？!?\n])/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** 疑问句不计（句末是 ？/吗/么，或「累不累 / 好不好」式重叠问法）。 */
export function isMoodQuestion(sentence) {
  const s = String(sentence || "").trim();
  if (/[?？]\s*$/.test(s)) return true;
  if (/(吗|么|嘛)\s*[。.!！…]*$/.test(s)) return true;
  if (/([\u4e00-\u9fff])[不没]\1/.test(s)) return true;
  return false;
}

function overlap(a, b, c, d) { return a < d && c < b; }

function excludedAt(sentence, entry, at) {
  const wl = entry.w.length;
  for (const ex of entry.ex || []) {
    if (!ex) continue;
    let from = 0;
    while (from <= sentence.length) {
      const j = sentence.indexOf(ex, from);
      if (j < 0) break;
      if (overlap(j, j + ex.length, at, at + wl)) return true;
      from = j + 1;
    }
  }
  return false;
}

const CLAUSE_SPLIT = /[，,。；;！？!?：:\n]/;

/** 单句内的候选命中：最长匹配 + 反例排除 + 自我指涉 + 否定 + 程度。 */
export function moodHits(sentence, lexicon) {
  const byWord = new Map();
  let maxLen = 1;
  for (const e of lexicon || []) { byWord.set(e.w, e); if (e.w.length > maxLen) maxLen = e.w.length; }
  const hits = [];
  let i = 0;
  while (i < sentence.length) {
    let entry = null;
    for (let L = Math.min(maxLen, sentence.length - i); L >= 1; L -= 1) {
      const e = byWord.get(sentence.slice(i, i + L));
      if (e && !excludedAt(sentence, e, i)) { entry = e; break; }
    }
    if (!entry) { i += 1; continue; }
    const len = entry.w.length;
    const pre = sentence.slice(0, i);
    const clause = (pre.split(CLAUSE_SPLIT).pop() || "");
    const otherSubject = !/[我咱俺]/.test(clause) && /你|您|他|她|它|别人|大家|人家/.test(clause);
    if (!otherSubject) {
      let polarity = entry.p;
      let strength = entry.i || 1;
      const tail = pre.slice(-4).replace(/特别/g, "").split(CLAUSE_SPLIT).pop() || "";
      const neg = /[不没别无莫]/.test(tail);
      if (neg) {
        if (polarity < 0) polarity = 0;
        else if (polarity > 0) { polarity = -1; strength = 1; }
      }
      if (polarity !== 0) {
        if (/有点|有些|稍微|有一点/.test(tail)) strength = 1;
        if (/太|超级|非常/.test(tail)) strength = 2;
        const after = sentence.slice(i + len);
        if (/^(死了|死|爆|坏了|极了|得很)/.test(after)) strength = 2;
      }
      hits.push({ word: entry.w, polarity, strength, at: i });
    }
    i += len;
  }
  return hits;
}

/**
 * 一句话的情绪分：同句正负并存取绝对值大的（相等取负），跨句相加后夹到 ±2。
 * 返回 { polarity:-1|0|1, strength:0|1|2, matched:[词] }
 */
export function scoreMoodText(text, opts = {}) {
  const lexicon = Array.isArray(opts.lexicon) ? opts.lexicon : loadMoodLexicon();
  let sum = 0;
  const matched = [];
  for (const sentence of splitMoodSentences(text)) {
    if (isMoodQuestion(sentence)) continue;
    const hits = moodHits(sentence, lexicon).filter((h) => h.polarity !== 0);
    let best = null;
    for (const h of hits) {
      const score = h.polarity * h.strength;
      if (!best || Math.abs(score) > Math.abs(best.score) || (Math.abs(score) === Math.abs(best.score) && score < best.score)) best = { score, h };
    }
    if (best) {
      sum += best.score;
      if (!matched.includes(best.h.word)) matched.push(best.h.word);
    }
  }
  if (sum === 0) return { polarity: 0, strength: 0, matched: [] };
  return { polarity: Math.sign(sum), strength: Math.min(2, Math.abs(sum)), matched };
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v) || 0);
  return Math.max(lo, Math.min(hi, n));
}

export function towardZero(value, steps) {
  const v = Number(value) || 0;
  const n = Math.max(0, Math.round(Number(steps) || 0));
  if (v > 0) return Math.max(0, v - n);
  if (v < 0) return Math.min(0, v + n);
  return 0;
}

export function newMoodState(now = Date.now()) {
  return {
    version: 1,
    value: 0,
    lastAt: now,
    lastDecayAt: now,
    streakDir: 0,
    streak: 0,
    turns: 0,
    lastInjectAt: 0,
    lastInjectTurn: 0,
    lastSignalAt: 0,
    recent: [],
  };
}

/**
 * 处理一条新的用户消息：先结算睡醒/每小时回落，再算这句话带来的加减，再判要不要给模型看。
 * 纯函数（不改入参）；state 的落盘交给 index.js。
 */
export function moodTick(state, text, now = Date.now(), config = {}) {
  const c = { ...MOOD_DEFAULTS, ...(config || {}) };
  const s = { ...(state && typeof state === "object" ? state : {}) };
  const t = Number(now) || Date.now();
  const min = Math.min(Number(c.min) || -10, -1);
  const max = Math.max(Number(c.max) || 10, 1);
  let v = clampInt(s.value, min, max);

  const lastAt = Number(s.lastAt) > 0 ? Number(s.lastAt) : t;
  let lastDecayAt = Number(s.lastDecayAt) > 0 ? Number(s.lastDecayAt) : lastAt;
  if (lastDecayAt > t) lastDecayAt = t;
  const gap = Math.max(0, t - lastAt);
  let wake = false;
  let shifted = 0;
  let decayed = 0;
  let decayAt = lastDecayAt;

  if (gap >= Math.max(1, Number(c.wakeGapHours) || 6) * 3600000) {
    const nv = towardZero(v, c.wakeShift);
    shifted = v - nv;
    v = nv;
    wake = true;
    decayAt = t;
  } else {
    const unit = Math.max(1, Number(c.decayMinutes) || 60) * 60000;
    const steps = Math.floor(Math.max(0, t - lastDecayAt) / unit);
    if (steps > 0) {
      const nv = towardZero(v, steps);
      decayed = v - nv;
      v = nv;
      decayAt = lastDecayAt + steps * unit;
    }
  }

  const sc = scoreMoodText(text, { lexicon: opts_lexicon(c) });
  let delta = 0;
  let streakDir = Number(s.streakDir) || 0;
  let streak = Math.max(0, Number(s.streak) || 0);
  if (sc.polarity === 0) {
    streak = 0;
    streakDir = 0;
  } else {
    if (streakDir === sc.polarity) streak += 1;
    else { streakDir = sc.polarity; streak = 1; }
    if (sc.strength >= 2) {
      delta = sc.polarity * Math.abs(Number(c.maxPerTurn) || 2);
      streak = 0;
      streakDir = 0;
    } else if (streak >= 2) {
      delta = sc.polarity;
      streak = 0;
      streakDir = 0;
    }
  }
  const cap = Math.abs(Number(c.maxPerTurn) || 2);
  if (delta > cap) delta = cap;
  if (delta < -cap) delta = -cap;
  if (delta !== 0) {
    v = clampInt(v + delta, min, max);
    s.lastSignalAt = t;
  }

  const changed = Boolean(wake || decayed || delta);
  if (changed) {
    const why = [];
    if (wake) why.push("睡醒向平静回 " + Math.abs(shifted));
    if (decayed) why.push("每小时回落 " + Math.abs(decayed));
    if (delta) why.push("词表命中 " + (sc.matched.join("、") || "?") + " " + (delta > 0 ? "+" : "") + delta);
    const recent = Array.isArray(s.recent) ? s.recent.slice() : [];
    recent.push({ at: new Date(t).toISOString(), value: v, delta, wake, shifted, decayed, matched: sc.matched.slice(0, 6), why: why.join("；") });
    s.recent = recent.slice(-12);
  }

  s.value = v;
  s.streakDir = streakDir;
  s.streak = streak;
  s.lastAt = t;
  s.lastDecayAt = decayAt;
  s.turns = (Number(s.turns) || 0) + 1;

  const sinceInj = t - (Number(s.lastInjectAt) || 0);
  const turnsSince = s.turns - (Number(s.lastInjectTurn) || 0);
  const due = v !== 0 && (sinceInj >= Math.max(1, Number(c.injectMinutes) || 30) * 60000 || turnsSince >= Math.max(1, Number(c.injectTurns) || 10));
  return { state: s, delta, decayed, shifted, wake, scored: sc, due };
}

function opts_lexicon(c) { return c && Array.isArray(c.lexicon) ? c.lexicon : undefined; }

/** 给模型看的一行（值为 0 时返回空串）。只说「推测」，不是事实。 */
export function renderMoodLine(state) {
  const v = Math.round(Number(state && state.value) || 0);
  if (v === 0) return "";
  let word = "略低";
  if (v >= 7) word = "很好";
  else if (v >= 3) word = "不错";
  else if (v > 0) word = "略好";
  else if (v <= -7) word = "很差";
  else if (v <= -3) word = "偏负面";
  return "【用户情绪·推测】" + (v > 0 ? "+" : "") + v + "/10（" + word + "；插件按最近消息里的词估的，不是事实；数值由插件维护，不要改它，也别直接复述这个数字）";
}

export function markMoodInjected(state, now = Date.now()) {
  return { ...(state || {}), lastInjectAt: now, lastInjectTurn: Number(state && state.turns) || 0 };
}

export { LEXICON_PATH };
