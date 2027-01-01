// user-profile.js — 有出处的用户画像卡（0.75.0，2026-12-27 丹阳定）
//
// 只做一张 600 字上限的「用户画像」：注入的是正文，〔出处：…#hash…〕只留在文件里，
// 不占注入预算。第一版不调模型、不改 user.jsonl——人工/AI 从用户档案里择事实写卡。
//
// 落点：behavior/user-profile.md（逻辑路径；v2 布局下按 behavior 的映射走）。
// 输出：readUserProfile / validateUserProfileSources / renderUserProfileBlock。

import fs from "node:fs";
import path from "node:path";
import { stripCardSources, countCardSources } from "./cards.js";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

export const USER_PROFILE_LOGICAL = "behavior/user-profile.md";
export const USER_PROFILE_DEFAULT_MAX = 600;
const PROFILE_STATUSES = new Set(["confirmed", "heard", "candidate"]);

export function userProfilePathOf(memDir) {
  return toPhysicalPath(USER_PROFILE_LOGICAL, memDir, layoutNameOf(memDir));
}

function normalizeProfileSource(raw) {
  return String(raw ?? "").replace(/\r\n/g, "\n").replace(/\uFEFF/g, "");
}

// 2027-01-01 丹阳：恢复两段式。展示段（注入，≤600 字）/ 全量信息段（不注入、不占预算、按需 read）。
// 标记沿用旧 user-background 的写法；兼容旧的「全文段」叫法。没写标记的旧文件：整篇当展示段。
const MARK_DISPLAY = /<!--\s*展示段[^>]*-->/;
const MARK_DISPLAY_END = /<!--\s*\/\s*展示段[^>]*-->/;
const MARK_FULL = /<!--\s*(?:全量信息段|全文段)[^>]*-->/;
const MARK_FULL_END = /<!--\s*\/\s*(?:全量信息段|全文段)[^>]*-->/;

export function splitUserProfileSections(raw) {
  const src = normalizeProfileSource(raw);
  const lines = src.split("\n");
  const hasSections = lines.some((l) => MARK_DISPLAY.test(l) || MARK_FULL.test(l) || MARK_DISPLAY_END.test(l) || MARK_FULL_END.test(l));
  if (!hasSections) return { hasSections: false, display: src, full: "" };
  let section = "";
  const display = [];
  const full = [];
  for (const line of lines) {
    if (MARK_DISPLAY.test(line)) { section = "display"; continue; }
    if (MARK_FULL.test(line)) { section = "full"; continue; }
    if (MARK_DISPLAY_END.test(line) || MARK_FULL_END.test(line)) { section = ""; continue; }
    if (section === "display") display.push(line);
    else if (section === "full") full.push(line);
  }
  return { hasSections: true, display: display.join("\n"), full: full.join("\n") };
}

// 给 memory_core append 用：有展示段结束标记就插在它前面。
// 2027-01-01 审后：两段式文件若标记不完整，直接追加到末尾会把新行落到所有段落之外（不注入、
// 也不算全量段），所以先验一下新行是否真的进了展示段；落不进去就返回 null，由调用方拒写。
export function appendUserProfileLine(raw, line) {
  const src = normalizeProfileSource(raw);
  const text = String(line ?? "");
  if (!src.trim()) return text;
  const landsInDisplay = (cand) => splitUserProfileSections(cand).display.includes(text);
  const m = MARK_DISPLAY_END.exec(src);
  if (m) {
    const cand = src.slice(0, m.index).trimEnd() + "\n" + text + "\n" + src.slice(m.index);
    return landsInDisplay(cand) ? cand : null;
  }
  const sec = splitUserProfileSections(src);
  if (!sec.hasSections) return src.trimEnd() + "\n" + text;
  const f = MARK_FULL.exec(src);
  if (f) {
    const cand = src.slice(0, f.index).trimEnd() + "\n" + text + "\n" + src.slice(f.index);
    if (landsInDisplay(cand)) return cand;
  }
  const cand = src.trimEnd() + "\n" + text;
  return landsInDisplay(cand) ? cand : null;
}

// 2027-01-01 审后：memory_core set target=profile 只写「展示段」时，不能把原全量信息段整段抹掉。
// 新文本没带任何段落标记 = 调用方只想重写展示段 → 把原全量段（连标记）原样接回来。
// 新文本自带了段落标记 = 按全文覆盖（调用方明确给了全文）。
export function mergeUserProfileSet(raw, next) {
  const cur = normalizeProfileSource(raw);
  const body = normalizeProfileSource(next).trim();
  const curSec = splitUserProfileSections(cur);
  if (!curSec.hasSections || !curSec.full.trim()) return { text: body, keptFullChars: 0 };
  // 只有调用方明确带了「全量信息段」的标记，才算要连全量段一起覆盖（空段=要清全量段）。
  if (/<!--\s*\/?\s*(?:全量信息段|全文段)[^>]*-->/u.test(body)) return { text: body, keptFullChars: 0 };
  const bodySec = splitUserProfileSections(body);
  const lines = cur.split("\n");
  let start = -1;
  let end = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (MARK_FULL.test(lines[i])) start = i;
    else if (MARK_FULL_END.test(lines[i]) && start >= 0) end = i;
  }
  const block = start >= 0 && end > start
    ? lines.slice(start, end + 1).join("\n")
    : `<!-- 全量信息段 -->\n${curSec.full.replace(/^\n+|\n+$/g, "")}\n<!-- /全量信息段 -->`;
  const text = bodySec.hasSections ? `${body}\n${block}` : `<!-- 展示段 -->\n${body}\n<!-- /展示段 -->\n${block}`;
  return { text, keptFullChars: userProfileVisibleText(curSec.full).length };
}

// 去掉 HTML 注释，但保留行号（把注释里的非换行字符换掉）——校验时要报「第 N 行没出处」。
function withoutHtmlCommentsKeepLines(raw) {
  return normalizeProfileSource(raw).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ""));
}

// 只留下会注入的正文：去掉 HTML 注释（文件里的说明）和每条行尾的出处/状态块。
// 状态不是 confirmed 的，注入时留一个可见标记——「heard/candidate」不能一剥出处就变成确证。
export function userProfileVisibleText(raw) {
  // 只有展示段会注入；全量信息段不进来。
  const src = splitUserProfileSections(raw).display;
  const lines = withoutHtmlCommentsKeepLines(src).split("\n");
  const out = lines.map((line) => {
    const body = stripCardSources(line).replace(/[ \t]+$/g, "");
    if (!body.trim()) return body;
    const ref = userProfileSourceRefs(line)[0];
    if (!ref) return body + "〔无出处，未确认〕";
    if (ref.status === "confirmed") return body;
    if (ref.status === "heard") return body + "〔听说，未核对〕";
    if (ref.status === "candidate") return body + "〔候选，未确认〕";
    return body + "〔未标状态〕";
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// 解析每行的出处块（属于文件，不注入）。支持的写法形如：
//   〔出处：#605a2ff2、#0b140300；状态：confirmed；verifiedAt：2026-12-20〕
// 只认带「出处/来源：」的块，避免把正文里的括号误当证据。
export function userProfileSourceRefs(raw) {
  const out = [];
  const rows = normalizeProfileSource(raw).split("\n");
  for (let i = 0; i < rows.length; i += 1) {
    const line = rows[i];
    const block = line.match(/〔(?:出处|来源)[：:]([^〕]*)〕/);
    if (!block) continue;
    const body = block[1];
    const hashes = [...new Set([...body.matchAll(/#([0-9a-fA-F]{8,32})/g)].map((m) => m[1].toLowerCase()))];
    const status = ((body.match(/状态[：:]\s*([A-Za-z]+)/) || [])[1] || "").toLowerCase();
    const verifiedAt = (body.match(/(?:verifiedAt|核于|核对)[：:]\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/) || [])[1] || "";
    out.push({ line: i + 1, text: line, hashes, status, verifiedAt });
  }
  return out;
}

function readJsonlSafe(file) {
  try {
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((x) => x.trim())
      .map((x) => { try { return JSON.parse(x); } catch { return null; } })
      .filter(Boolean);
  } catch {
    return [];
  }
}

// 证据 hash 只验「user.jsonl 里真存在、没被标废」；另外每一条有正文的行都必须挂出处、
// 出处里至少有 hash、状态必须在 confirmed / heard / candidate 里。语义是否对得上仍靠写卡的人核对。
// 每次 memory_core 写 profile 都会先跑这一道；手改文件绕过写入口时，doctor 会报出来。
export function validateUserProfileSources(memDir, raw = null) {
  const file = userProfilePathOf(memDir);
  let text = raw;
  if (text == null) {
    try { text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : ""; } catch { text = ""; }
  }
  const refs = userProfileSourceRefs(text);
  const entries = readJsonlSafe(toPhysicalPath("behavior/user.jsonl", memDir, layoutNameOf(memDir)));
  const byHash = new Map(entries.filter((e) => e && e.hash).map((e) => [String(e.hash).toLowerCase(), e]));
  const missing = [];
  const voided = [];
  let total = 0;
  for (const ref of refs) {
    for (const h of ref.hashes) {
      total += 1;
      const found = [...byHash.entries()].find(([hash]) => hash.startsWith(h));
      if (!found) missing.push({ line: ref.line, hash: h });
      else if (found[1].voided) voided.push({ line: ref.line, hash: h });
    }
  }
  // 不带出处的正文行、空出处块、缺状态/状态写错——以前这几类统统放行。
  const sourceless = [];
  const noHash = [];
  const badStatus = [];
  const lines = withoutHtmlCommentsKeepLines(text).split("\n");
  const refByLine = new Map(refs.map((r) => [r.line, r]));
  for (let i = 0; i < lines.length; i += 1) {
    const visible = stripCardSources(lines[i]).trim();
    if (!visible) continue;
    const ref = refByLine.get(i + 1);
    if (!ref) { sourceless.push({ line: i + 1, text: visible.slice(0, 40) }); continue; }
    if (!ref.hashes.length) noHash.push({ line: i + 1 });
    if (!PROFILE_STATUSES.has(ref.status)) badStatus.push({ line: i + 1, status: ref.status || "" });
  }
  const ok = missing.length === 0 && voided.length === 0 && sourceless.length === 0 && noHash.length === 0 && badStatus.length === 0;
  return { ok, refs: total, missing, voided, sourceless, noHash, badStatus, lines: refs.length };
}

// 超预算时按整行截，不在半句中间动刀；单行本身超过 cap 才只能硬切。
function clipProfileText(text, cap) {
  const head = text.slice(0, cap);
  const cut = head.lastIndexOf("\n");
  const body = cut > 0 ? head.slice(0, cut) : head;
  return body.trimEnd();
}

export function readUserProfile(memDir, { maxChars = USER_PROFILE_DEFAULT_MAX } = {}) {
  const file = userProfilePathOf(memDir);
  const cap = Math.max(100, Math.min(2000, Number(maxChars) || USER_PROFILE_DEFAULT_MAX));
  let raw = "";
  if (fs.existsSync(file)) {
    try { raw = fs.readFileSync(file, "utf8"); } catch (err) {
      return { ok: false, exists: true, file, raw: "", text: "", fullText: "", clipped: false, budget: cap, chars: 0, sourceBlocks: 0, sourceCount: 0, fullSection: "", fullSectionChars: 0, error: String(err?.message || err) };
    }
  }
  const sections = splitUserProfileSections(raw);
  const fullSection = sections.hasSections ? userProfileVisibleText(sections.full) : "";
  const fullSectionChars = fullSection.length;
  const fullText = userProfileVisibleText(raw);
  if (!fullText) return { ok: true, exists: Boolean(raw), file, raw, text: "", fullText: "", clipped: false, budget: cap, chars: 0, sourceBlocks: 0, sourceCount: 0, fullSection, fullSectionChars };
  const clipped = fullText.length > cap;
  const text = clipped ? clipProfileText(fullText, cap) : fullText;
  const refs = userProfileSourceRefs(raw);
  return {
    ok: true, exists: true, file, raw, text, fullText, clipped, budget: cap,
    chars: fullText.length, sourceBlocks: refs.length,
    sourceCount: refs.reduce((n, r) => n + r.hashes.length, 0),
    sourceChars: countCardSources(raw),
    fullSection, fullSectionChars,
  };
}

/** 注入块：正文（已剥出处；非 confirmed 带可见状态）；超预算截到 cap 并明确说一声。 */
export function renderUserProfileBlock(memDir, { maxChars = USER_PROFILE_DEFAULT_MAX } = {}) {
  const got = readUserProfile(memDir, { maxChars });
  if (!got.ok || !got.text) return "";
  const head = `【用户画像】${got.clipped ? `（画像 ${got.chars} 字，超了 ${got.budget}，这里截断）` : ""}`;
  return [head, got.text].join("\n");
}
