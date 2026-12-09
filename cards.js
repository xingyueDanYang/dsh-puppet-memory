// cards.js — 卡片正文与「出处」分离（2026-12-09 丹阳定；2026-12-09 晚按小狐狸审查修）
//
// 规则卡要记的东西越来越多，但注入预算只该算「生效的那部分」。
// 约定：一条规则后面可以挂出处〔出处：…〕/〔来源：…〕，或行尾 ｜来源：…；
// 这些片段存在文件里（可追原文），但**不注入、不计入预算**。
//
// 审查修正：
//   A3 —— 行尾形式只在**行尾**生效，不会把同一行后面的正文吃掉；
//   A4 —— 没有出处的文本原样返回（不 trim、不动空行），保证老数据逐字不变。

const BLOCK_RE = /〔(?:出处|来源)[：:][^〕]*〕/g;
const TAIL_RE = /[｜|][ \t]*(?:出处|来源)[：:].*$/;
const HAS_RE = /〔(?:出处|来源)[：:]|[｜|][ \t]*(?:出处|来源)[：:]/;

/** 去掉出处片段，返回真正要注入/计入预算的正文 */
export function stripCardSources(text) {
  const raw = String(text || "");
  if (!raw || !HAS_RE.test(raw)) return raw;
  return raw
    .split("\n")
    .map((l) => l.replace(BLOCK_RE, "").replace(TAIL_RE, "").replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 出处片段总字数（用于面板显示「另有 N 字出处不占预算」） */
export function countCardSources(text) {
  const raw = String(text || "");
  if (!raw) return 0;
  let n = 0;
  for (const l of raw.split("\n")) {
    for (const m of l.matchAll(BLOCK_RE)) n += m[0].length;
    const t = l.match(TAIL_RE);
    if (t) n += t[0].length;
  }
  return n;
}
