// userbg.js — 用户背景文件（0.62，2026-12-08 丹阳）
//
// 为什么要分段：用户的信息不全靠他直接说，很多要长期观察（翻日记、看旧记录）。
// 但这些观察不该整段塞进上下文——预算撑不住，且大部分时候用不上。
// 所以一个文件两段：
//   · 展示段（≤1000 字）：挂在自我卡那一轮注入，让「我了解他」这件事真被看见；
//   · 全文段（不注入）：素材全放这，需要时自己用 read 工具去翻。
//
// 落点：behavior/user-background.md（逻辑路径；v2 布局下自动落 core/user-background.md）
// 分段标记（注释形式，渲染时剥掉）：
//   <!-- 展示段 -->
//   ……≤1000 字……
//   <!-- /展示段 -->
//   <!-- 全文段 -->
//   ……随便多长，不注入……
//   <!-- /全文段 -->
// 没写标记的旧文件：整篇当展示段（限量），不猜。

import fs from "node:fs";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

export const USER_BG_LOGICAL = "behavior/user-background.md";
export const USER_BG_DISPLAY_MAX = 1000;

export function userBgPathOf(memDir) {
  return toPhysicalPath(USER_BG_LOGICAL, memDir, layoutNameOf(memDir));
}

// 2026-12-08 实测：标记后面常带一句说明（`<!-- 展示段（≤1000 字…） -->`），
// 死板的 /<!--\s*展示段\s*-->/ 会整篇匹配不上——文件里写的说明反而把分段弄坏，所以允许中间有文字。
const MARK_DISPLAY = /<!--\s*展示段[^>]*-->/;
const MARK_DISPLAY_END = /<!--\s*\/\s*展示段[^>]*-->/;
const MARK_FULL = /<!--\s*全文段[^>]*-->/;
const MARK_FULL_END = /<!--\s*\/\s*全文段[^>]*-->/;

function stripMarks(text) {
  return String(text || "")
    .split(/\r?\n/)
    .filter((l) => !MARK_DISPLAY.test(l) && !MARK_DISPLAY_END.test(l) && !MARK_FULL.test(l) && !MARK_FULL_END.test(l))
    .join("\n")
    .trim();
}

export function readUserBackground(memDir) {
  const file = userBgPathOf(memDir);
  let raw = "";
  try {
    if (!fs.existsSync(file)) return { ok: true, exists: false, display: "", full: "", file };
    raw = fs.readFileSync(file, "utf8");
  } catch (err) {
    return { ok: false, exists: true, display: "", full: "", file, error: String(err?.message || err) };
  }
  const lines = raw.split(/\r?\n/);
  let section = "";
  const displayLines = [];
  const fullLines = [];
  for (const line of lines) {
    if (MARK_DISPLAY.test(line)) { section = "display"; continue; }
    if (MARK_FULL.test(line)) { section = "full"; continue; }
    if (MARK_DISPLAY_END.test(line) || MARK_FULL_END.test(line)) { section = ""; continue; }
    if (section === "display") displayLines.push(line);
    else if (section === "full") fullLines.push(line);
  }
  // 没有标记：整篇当展示段（限量），不猜哪句该藏
  const hasMarks = MARK_DISPLAY.test(raw) || MARK_FULL.test(raw);
  const display = hasMarks ? stripMarks(displayLines.join("\n")) : stripMarks(raw);
  const full = hasMarks ? stripMarks(fullLines.join("\n")) : "";
  return { ok: true, exists: true, display, full, file, hasMarks };
}

// 注入块：跟自我卡同一轮；展示段超 1000 字就截并标明
export function renderUserBackgroundBlock(memDir, { maxChars = USER_BG_DISPLAY_MAX } = {}) {
  const got = readUserBackground(memDir);
  if (!got.ok || !got.display) return "";
  const cap = Math.max(200, Math.min(Number(maxChars) || USER_BG_DISPLAY_MAX, 2000));
  const text = got.display.length > cap ? got.display.slice(0, cap) + "…" : got.display;
  const cut = got.display.length > cap ? `（展示段 ${got.display.length} 字，超了 ${cap}，截断了；全文段有完整素材）` : "";
  return [`【用户背景】${cut}`.trim(), text].join("\n");
}
