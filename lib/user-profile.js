// user-profile.js — 有出处的用户画像卡（0.75.0，2026-12-27 丹阳定）
//
// 只做一张 600 字上限的「用户画像」：注入的是正文，〔出处：…#hash…〕只留在文件里，
// 不占注入预算。第一版不调模型、不改 user.jsonl——人工/AI 从用户档案里择事实写卡。
//
// 落点：behavior/user-profile.md（逻辑路径；v2 布局下按 behavior 的映射走）。
// 输出：readUserProfile / renderUserProfileBlock。

import fs from "node:fs";
import path from "node:path";
import { stripCardSources, countCardSources } from "./cards.js";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

export const USER_PROFILE_LOGICAL = "behavior/user-profile.md";
export const USER_PROFILE_DEFAULT_MAX = 600;

export function userProfilePathOf(memDir) {
  return toPhysicalPath(USER_PROFILE_LOGICAL, memDir, layoutNameOf(memDir));
}

// 只留下会注入的正文：去掉 HTML 注释（文件里的说明）和每条行尾的出处/状态块。
export function userProfileVisibleText(raw) {
  const src = String(raw ?? "").replace(/\r\n/g, "\n").replace(/\uFEFF/g, "");
  const noComments = src.replace(/<!--[\s\S]*?-->/g, "");
  return stripCardSources(noComments)
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 解析每行的出处块（属于文件，不注入）。支持的写法形如：
//   〔出处：#605a2ff2、#0b140300；状态：confirmed；verifiedAt：2026-12-20〕
// 只认带「出处/来源：」的块，避免把正文里的括号误当证据。
export function userProfileSourceRefs(raw) {
  const out = [];
  const rows = String(raw ?? "").replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < rows.length; i += 1) {
    const line = rows[i];
    const block = line.match(/〔(?:出处|来源)[：:]([^〕]*)〕/);
    if (!block) continue;
    const body = block[1];
    const hashes = [...new Set([...body.matchAll(/#([0-9a-fA-F]{8,32})/g)].map((m) => m[1].toLowerCase()))];
    const status = (body.match(/状态[：:]\s*([A-Za-z]+)/) || [])[1] || "";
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

// 证据 hash 只验「user.jsonl 里真存在、没被标废」；语义是否对得上，仍靠写卡的人核对。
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
  return { ok: missing.length === 0 && voided.length === 0, refs: total, missing, voided, lines: refs.length };
}

export function readUserProfile(memDir, { maxChars = USER_PROFILE_DEFAULT_MAX } = {}) {
  const file = userProfilePathOf(memDir);
  const cap = Math.max(100, Math.min(2000, Number(maxChars) || USER_PROFILE_DEFAULT_MAX));
  let raw = "";
  if (fs.existsSync(file)) {
    try { raw = fs.readFileSync(file, "utf8"); } catch (err) {
      return { ok: false, exists: true, file, raw: "", text: "", fullText: "", clipped: false, budget: cap, chars: 0, sourceBlocks: 0, sourceCount: 0, error: String(err?.message || err) };
    }
  }
  const fullText = userProfileVisibleText(raw);
  if (!fullText) return { ok: true, exists: Boolean(raw), file, raw, text: "", fullText: "", clipped: false, budget: cap, chars: 0, sourceBlocks: 0, sourceCount: 0 };
  const clipped = fullText.length > cap;
  const text = clipped ? fullText.slice(0, cap).trimEnd() : fullText;
  const refs = userProfileSourceRefs(raw);
  return {
    ok: true, exists: true, file, raw, text, fullText, clipped, budget: cap,
    chars: fullText.length, sourceBlocks: refs.length,
    sourceCount: refs.reduce((n, r) => n + r.hashes.length, 0),
    sourceChars: countCardSources(raw),
  };
}

/** 注入块：正文（已剥出处）；超预算截到 cap 并明确说一声。 */
export function renderUserProfileBlock(memDir, { maxChars = USER_PROFILE_DEFAULT_MAX } = {}) {
  const got = readUserProfile(memDir, { maxChars });
  if (!got.ok || !got.text) return "";
  const head = `【用户画像】${got.clipped ? `（画像 ${got.chars} 字，超了 ${got.budget}，这里截断）` : ""}`;
  return [head, got.text].join("\n");
}
