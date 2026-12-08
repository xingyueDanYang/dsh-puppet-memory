// todos.js — 待办区（0.62，2026-12-08 丹阳：「某种意思是漏洞了，光记没有看」）
//
// 为什么单开一层：待办以前塞进自我层 kind=state / 笔记里，跟风格习惯抢 400 字预算，
// 又只在第 2 轮注入一次——结果是「记了，但没人看」。这里单独一张表：
// 首轮必现、每条带 hash、做完划掉，没做完的一直在。
//
// 落点：behavior/todos.jsonl（逻辑路径；v2 布局下自动落 core/todos.jsonl）
// 行格式（append-only，只追加、不改历史）：
//   {kind:"add",  hash, text, ts, source?}
//   {kind:"done", hash, ts, by?}
//   {kind:"drop", hash, ts, reason?}
// 读的时候按 hash 折叠：add 之后出现过 done/drop 的就不算「没做完」。

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

export const TODO_LOGICAL = "behavior/todos.jsonl";

export function todoPathOf(memDir) {
  return toPhysicalPath(TODO_LOGICAL, memDir, layoutNameOf(memDir));
}

function sha1(text) {
  return crypto.createHash("sha1").update(String(text)).digest("hex");
}

function textOf(v) {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

function readRows(memDir) {
  const file = todoPathOf(memDir);
  let raw = "";
  try {
    if (!fs.existsSync(file)) return [];
    raw = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const line of raw.split("\n")) {
    const s = line.trim();
    if (!s) continue;
    try {
      const row = JSON.parse(s);
      if (row && typeof row === "object") out.push(row);
    } catch {
      // 坏行跳过：宁可少一条待办，也不让整张表读不出来
    }
  }
  return out;
}

function appendRow(memDir, row) {
  const file = todoPathOf(memDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + "\n", "utf8");
  return row;
}

function dayOf(ts) {
  const s = String(ts || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(5) : "";
}

// 折叠：add 之后被 done/drop 掉的不算未完成
export function openTodos(memDir, { limit = 50 } = {}) {
  const rows = readRows(memDir);
  const closed = new Set();
  const seen = new Map();
  for (const r of rows) {
    const kind = String(r.kind || "add");
    const hash = String(r.hash || "");
    if (!hash) continue;
    if (kind === "add") {
      if (closed.has(hash)) continue;
      if (!seen.has(hash)) seen.set(hash, { hash, text: textOf(r.text), ts: String(r.ts || ""), source: String(r.source || "") });
    } else if (kind === "done" || kind === "drop") {
      closed.add(hash);
      seen.delete(hash);
    }
  }
  const list = [...seen.values()].filter((x) => x.text);
  list.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
  return list.slice(0, Math.max(1, limit));
}

function findByHash(memDir, input) {
  const key = textOf(input).replace(/^#/, "").toLowerCase();
  if (key.length < 4) return { ok: false, error: "hash 至少给 4 位（可只给前 8 位）" };
  const open = openTodos(memDir, { limit: 500 });
  const hit = open.filter((x) => x.hash.toLowerCase().startsWith(key));
  if (!hit.length) return { ok: false, error: "没找到这条未完成的待办（先用 action=list 看看）" };
  if (hit.length > 1) return { ok: false, error: `hash 前缀 ${key} 对上 ${hit.length} 条，给长一点` };
  return { ok: true, row: hit[0] };
}

export function addTodo(memDir, text, { source = "" } = {}) {
  const t = textOf(text);
  if (!t) return { ok: false, error: "内容不能为空" };
  if (t.length > 300) return { ok: false, error: "太长了（>300 字），拆成几条" };
  const same = openTodos(memDir, { limit: 500 }).find((x) => x.text === t);
  if (same) return { ok: true, existed: true, row: same };
  const row = appendRow(memDir, {
    kind: "add",
    hash: sha1(t + "\u0000" + Date.now()).slice(0, 16),
    text: t,
    ts: new Date().toISOString(),
    ...(source ? { source: textOf(source) } : {}),
  });
  return { ok: true, existed: false, row };
}

export function doneTodo(memDir, hash, { by = "" } = {}) {
  const f = findByHash(memDir, hash);
  if (!f.ok) return f;
  appendRow(memDir, { kind: "done", hash: f.row.hash, ts: new Date().toISOString(), ...(by ? { by: textOf(by) } : {}) });
  return { ok: true, row: f.row };
}

export function dropTodo(memDir, hash, { reason = "" } = {}) {
  const f = findByHash(memDir, hash);
  if (!f.ok) return f;
  appendRow(memDir, { kind: "drop", hash: f.row.hash, ts: new Date().toISOString(), ...(reason ? { reason: textOf(reason) } : {}) });
  return { ok: true, row: f.row };
}

// 注入块：首轮/压缩后/每 100 轮各现一次（去重按内容，内容没变就不会重复刷）
export function renderTodoBlock(memDir, { max = 5, maxChars = 220 } = {}) {
  let open = [];
  try {
    open = openTodos(memDir, { limit: 50 });
  } catch {
    return "";
  }
  if (!open.length) return "";
  const shown = open.slice(0, Math.max(1, max));
  const lines = shown.map((r, i) => {
    const day = dayOf(r.ts);
    const text = r.text.length > 90 ? r.text.slice(0, 88) + "…" : r.text;
    return `${i + 1}. ${text}  #${r.hash.slice(0, 8)}${day ? `（${day}）` : ""}`;
  });
  const more = open.length > shown.length ? `\n（另有 ${open.length - shown.length} 条，memory_todo action=list 看全）` : "";
  const head = `【待办·没做完 ${open.length} 条】做完用 memory_todo action=done hash=xxxxxxxx 划掉；只记不看等于没记`;
  const body = lines.join("\n");
  const clipped = body.length > maxChars ? body.slice(0, maxChars) + "…" : body;
  return [head, clipped].join("\n") + more;
}
