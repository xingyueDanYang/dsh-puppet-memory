// knowledge.js — 知识指针（v0.48.0 / 2026-11-19）
//
// 约定（丹阳）：专业知识不必把原文抄进记忆库——存「原名 + 一句结论 + 出处」就够。
// 原名必须原样保存：术语是索引，记错名字就找不回正确的知识。
// 全文留在 dsh-library 里，按 term / aliases 去条目里找 library + documentId。

import fs from "node:fs";
import path from "node:path";
import { toPhysicalPath } from "./layout.js";

// 2026-12-06：原来这里硬编码 deep/，v2 布局下读到的是冻结的 v1 副本（facts/ 才是活的）。
// 逻辑路径保持 "deep/knowledge.jsonl"，由 layout.js 翻成物理路径。
const file = (memDir, layout = "v1") => toPhysicalPath("deep/knowledge.jsonl", memDir, layout);

export function readKnowledge(memDir, layout = "v1") {
  try {
    return fs.readFileSync(file(memDir, layout), "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch (err) {
    // 2026-12-07：原来所有读错误都当「文件不存在」返回空表，
    // 紧接着 addKnowledge 会拿空表覆盖原文件——权限/磁盘错误会变成丢数据。
    if (err && err.code === "ENOENT") return [];
    throw err;
  }
}

// term 原样保留（不再做大小写/空格规整）；aliases 用来兜住“我记得意思但叫法不确定”的情况
export function addKnowledge(memDir, { term, conclusion, library = "", doc = "", aliases = [], source = "", layout = "v1" } = {}) {
  const t = String(term || "").trim();
  if (!t) return { ok: false, error: "缺 term（原名必须存）" };
  const rows = readKnowledge(memDir, layout);
  const hit = rows.findIndex((r) => String(r.term || "") === t);
  const row = { term: t, conclusion: String(conclusion || "").trim(), library, doc, aliases: aliases.map((a) => String(a).trim()).filter(Boolean), source, updatedAt: new Date().toISOString() };
  if (hit >= 0) rows[hit] = row; else rows.push(row);
  fs.mkdirSync(path.dirname(file(memDir, layout)), { recursive: true });
  fs.writeFileSync(file(memDir, layout), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  return { ok: true, updated: hit >= 0, term: t, total: rows.length };
}

// 按原名/别名查；返回命中的指针（不含全文）
export function findKnowledge(memDir, query, { limit = 5, layout = "v1" } = {}) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const rows = readKnowledge(memDir, layout);
  const scored = [];
  for (const r of rows) {
    const keys = [r.term, ...(r.aliases || [])].map((k) => String(k || "").toLowerCase()).filter(Boolean);
    let score = 0;
    for (const k of keys) {
      if (k === q) score = Math.max(score, 3);
      else if (k.includes(q) || q.includes(k)) score = Math.max(score, 2);
    }
    if (score) scored.push({ ...r, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}