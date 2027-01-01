// now-directory.js — 「现在」卡 + 记忆目录（2027-01-01 丹阳定）
//
// 为什么：notes.jsonl 507 条、53 万字，但 12-11 起默认不注入、也不进「顺手取回」——写得多、看得少。
// 学 Claude Code / dsh-auto-memory 的「目录常驻、正文按需」：每轮放进上下文的不该是一本书，
// 而是一页「现在在做什么」+ 一页「最近记了什么（一行一条，带 hash 可点回去看全文）」。
//
// 这两个函数只拼字符串、不做 IO；读文件在 index.js 的 pre-step 里做。

function compact(text, max) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return t.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

function dayOf(ts) {
  const s = String(ts || "").slice(5, 10);
  return /^\d{2}-\d{2}$/.test(s) ? s : "";
}

function byNewest(a, b) {
  return String(b && b.ts || "").localeCompare(String(a && a.ts || ""));
}

function alive(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && !r.voided);
}

/** 【现在】当前任务：状态卡（带年龄）+ 未完成待办 + 最近工作日志 + 最近一条笔记。 */
export function buildNowBlock({
  stateText = "",
  stateMtimeMs = 0,
  nowMs = Date.now(),
  todos = [],
  worklog = [],
  worklogDate = "",
  latestNote = null,
} = {}) {
  const rows = [];
  const state = compact(stateText, 260);
  if (state) {
    let age = "";
    if (stateMtimeMs > 0) {
      const days = Math.max(0, Math.floor((nowMs - stateMtimeMs) / 86400000));
      age = days <= 0 ? "（今天改过）" : days >= 3 ? `（${days} 天没改，可能过时）` : `（${days} 天前改）`;
    }
    rows.push(`状态卡${age}：${state}`);
  }
  const open = Array.isArray(todos) ? todos.filter(Boolean) : [];
  if (open.length) {
    const list = open.slice(0, 3).map((t) => `${compact(t.text, 36)} #${String(t.hash || "").slice(0, 8)}`).join(" ｜ ");
    rows.push(`待办（未完成 ${open.length} 条）：${list}${open.length > 3 ? " …" : ""}`);
  }
  const wl = (Array.isArray(worklog) ? worklog : []).filter(Boolean).slice(-2);
  if (wl.length) {
    rows.push(`最近工作（${worklogDate || ""}）：${wl.map((s) => compact(String(s).replace(/^-\s*/, ""), 90)).join(" ｜ ")}`);
  }
  if (latestNote && latestNote.text) {
    rows.push(`最近笔记（${dayOf(latestNote.ts)}）：${compact(latestNote.text, 80)} #${String(latestNote.hash || "").slice(0, 8)}`);
  }
  if (!rows.length) return "";
  rows.push("（状态过期就更新：memory_core set target=state；看全文：memory_read mode=locate hash=前8位）");
  return ["【现在】当前任务（自动）", ...rows.map((r) => `· ${r}`)].join("\n");
}

/** 【记忆目录】各层最新几条，一行一条（标题/结论 + 日期 + hash 前 8 位）。 */
export function buildMemoryDirectory({ notes = [], relations = [], users = [], experiences = [], maxItems = 8, maxChars = 900 } = {}) {
  const nt = alive(notes);
  const rl = alive(relations);
  const us = alive(users);
  const ex = alive(experiences);
  const rows = [];
  const push = (layer, rec, text) => {
    const t = compact(text, 56);
    if (!t) return;
    const h = String(rec.hash || "").slice(0, 8);
    const d = dayOf(rec.ts);
    rows.push({ ts: String(rec.ts || ""), line: `- [${layer}] ${t}${d ? `（${d}）` : ""} #${h}` });
  };
  for (const n of nt.slice().sort(byNewest).slice(0, 3)) push("笔记", n, n.text);
  for (const r of rl.slice().sort(byNewest).slice(0, 2)) push("关系", r, `${r.keyword || ""}：${r.meaning || r.text || ""}`);
  for (const u of us.slice().sort(byNewest).slice(0, 2)) push("用户", u, `${u.keyword || ""}：${u.text || u.meaning || ""}`);
  for (const e of ex.slice().sort(byNewest).slice(0, 1)) push("经验", e, e.judgment || e.text || "");
  rows.sort(byNewest);
  const total = `笔记 ${nt.length} · 关系 ${rl.length} · 用户 ${us.length} · 经验 ${ex.length}`;
  const head = `【记忆目录】各层最近记下的几条（库里共：${total}）。看全文或引用：memory_read mode=locate hash=前8位；找别的：memory_read mode=search query=词`;
  const body = rows.slice(0, maxItems).map((r) => r.line);
  if (!body.length) return head;
  let text = [head, ...body].join("\n");
  if (text.length > maxChars) text = text.slice(0, maxChars - 1).trimEnd() + "…";
  return text;
}

/** 手挑的「笔记目录·常驻」：只有雪风放上来的名字才在（不按时间自动排）。
 *  entries: [{ hash, name }] 来自 behavior/note-index.jsonl；hash 前 8 位就够。
 *  找不到的 / 已标废的条目不显示。没列的不代表没有——照旧 memory_read mode=search 可搜。 */
export function buildCuratedNoteDirectory({ entries = [], notes = [], maxItems = 24, maxChars = 600 } = {}) {
  const all = Array.isArray(notes) ? notes : [];
  const lines = [];
  const seen = new Set();
  for (const e of entries || []) {
    const h = String((e && e.hash) || "").trim().toLowerCase();
    if (!h) continue;
    const found = all.find((n) => n && !n.voided && String(n.hash || "").toLowerCase().startsWith(h));
    if (!found || seen.has(found.hash)) continue;
    seen.add(found.hash);
    const name = compact((e && e.name) || found.title || "", 40);
    if (!name) continue;
    lines.push(`· ${name} #${String(found.hash).slice(0, 8)}`);
  }
  if (!lines.length) return "";
  const head = "【笔记目录·常驻】雪风挑的几条（不是全部）；看全文：memory_read mode=locate hash=，找别的：memory_read mode=search query=词";
  let text = [head, ...lines.slice(0, maxItems)].join("\n");
  if (text.length > maxChars) text = text.slice(0, maxChars - 1).trimEnd() + "…";
  return text;
}
