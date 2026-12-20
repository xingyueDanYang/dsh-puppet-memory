// dialogue.js — 0.73.4：按天、按轮的对话原文文件（derived transcript）。
// 目的：检索原文只看这份预抽取的文件；host 原始会话和 assets/raw-sessions 一个字节都不改。
// 文件：deep/dialogue/YYYY-MM-DD.jsonl（北京时间日界）；一行一轮，id = D-YYYYMMDD-NNNN。
// 同轮可加标注字段（tags / note 等）——行是独立对象，不影响别轮，也不回写原会话。

import { createHash } from "node:crypto";

export function beijingDayOf(ts) {
  const ms = Date.parse(String(ts || ""));
  if (!Number.isFinite(ms)) return "";
  return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function dialogueIdOf(day, round) {
  return "D-" + String(day || "").replace(/-/g, "") + "-" + String(Number(round) || 0).padStart(4, "0");
}

export function dialogueHashOf(sourceHash) {
  return createHash("sha1").update("dialogue|" + String(sourceHash || "")).digest("hex").slice(0, 16);
}

/** 一轮对话 → 对话文件的一行。day 优先用传入，否则从 ts 按北京时间切。 */
export function makeDialogueRecord(d = {}) {
  const day = String(d.day || beijingDayOf(d.ts));
  const round = Number(d.round) || 0;
  const sourceHash = String(d.sourceHash || "");
  const rec = {
    kind: "dialogue",
    id: dialogueIdOf(day, round),
    day,
    round,
    ts: String(d.ts || ""),
    session: String(d.session || ""),
    ...(Number.isInteger(d.seqFrom) ? { seqFrom: d.seqFrom } : {}),
    ...(Number.isInteger(d.seqTo) ? { seqTo: d.seqTo } : {}),
    ...(d.where ? { where: String(d.where) } : {}),
    sourceHash,
    hash: dialogueHashOf(sourceHash),
    user: String(d.user ?? ""),
    assistant: String(d.assistant ?? ""),
  };
  if (Array.isArray(d.tools) && d.tools.length) rec.tools = d.tools;
  if (d.cwd) rec.cwd = String(d.cwd);
  if (d.textSource) rec.textSource = String(d.textSource);
  return rec;
}
