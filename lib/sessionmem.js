// 木偶记忆 v0.28「会话级记忆管理」：给一个会话屏蔽 / 删除记忆片段，避免脏记忆污染上下文。
//
// 为什么需要：注入类记忆一旦进了每轮上下文，一条坏数据会跟着每个 turn 走，越聊越偏（真机场景：
// 错误记忆/超大条目把上下文带歪，模型反复绕圈）。所以要有两层：
//   1. 屏蔽（suppress）：只在当前会话不注入/不出现，数据留着，随时可解除；
//   2. 删除（delete）：只删「当前会话自己产生的」片段（turn 日记 / auto-summary），删前归档到
//      behavior/archive/deleted-*.jsonl，可手工找回。全局记忆的删除仍走原有工具，不在这里放开。
//
// 数据只落 <memDir>/state/session-memory.json，不碰其它层。

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

const SPECIAL_KEYS = ["core", "state", "social", "persona"]; // 注入块级屏蔽（没有 hash 的那几块）

export function sessionMemoryPaths(memDir) {
  const layout = layoutNameOf(memDir);
  const physical = (logical) => toPhysicalPath(logical, memDir, layout);
  return {
    dir: physical("state"),
    file: physical("state/session-memory.json"),
    diaryDir: physical("behavior/diary"),
    archiveDir: physical("behavior/archive"),
    arrayIndex: physical("array/index.jsonl"),
    guide: physical("deep/guide.jsonl"),
    sessionsIndex: physical("array/sessions.jsonl"),
  };
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), "utf8");
}

function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function writeJsonl(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""), "utf8");
}

function appendJsonl(file, row) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + "\n", "utf8");
}

export function isSpecialKey(key) {
  return SPECIAL_KEYS.includes(String(key || ""));
}

// 会话 id 归一：允许带/不带 session- 前缀
export function normalizeSessionId(id) {
  return String(id || "").replace(/^session-/, "").trim();
}

export function createSessionMemory({ memDir, now = () => new Date().toISOString() } = {}) {
  if (!memDir) throw new Error("createSessionMemory 需要 memDir");
  const paths = sessionMemoryPaths(memDir);

  function ensure() {
    fs.mkdirSync(paths.dir, { recursive: true });
    if (!fs.existsSync(paths.file)) writeJson(paths.file, { version: 1, sessions: {} });
  }

  function load() {
    ensure();
    const data = readJson(paths.file, null);
    if (!data || typeof data !== "object" || !data.sessions) return { version: 1, sessions: {} };
    return data;
  }

  function save(data) {
    writeJson(paths.file, { version: 1, sessions: data.sessions || {} });
  }

  function stateOf(sessionId) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) return { suppressed: [], maskedSpans: [], updatedAt: "" };
    const row = load().sessions[sid] || {};
    return {
      suppressed: Array.isArray(row.suppressed) ? [...new Set(row.suppressed.map(String))] : [],
      maskedSpans: Array.isArray(row.maskedSpans) ? row.maskedSpans : [],
      updatedAt: row.updatedAt || "",
    };
  }

  function suppressedSet(sessionId) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) return new Set();
    const row = load().sessions[sid];
    return new Set(Array.isArray(row?.suppressed) ? row.suppressed.map(String) : []);
  }

  function update(sessionId, mutate) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) throw new Error("需要 session id");
    const data = load();
    const prev = data.sessions[sid] || { suppressed: [] };
    const next = mutate({
      suppressed: Array.isArray(prev.suppressed) ? [...prev.suppressed] : [],
      maskedSpans: Array.isArray(prev.maskedSpans) ? [...prev.maskedSpans] : [],
    });
    data.sessions[sid] = {
      suppressed: [...new Set((next.suppressed || []).map(String))],
      maskedSpans: Array.isArray(next.maskedSpans) ? next.maskedSpans : Array.isArray(prev.maskedSpans) ? prev.maskedSpans : [],
      updatedAt: now(),
    };
    save(data);
    return stateOf(sid);
  }

  function suppress(sessionId, hashes = []) {
    const add = (Array.isArray(hashes) ? hashes : [hashes]).map((h) => String(h || "").trim()).filter(Boolean);
    if (!add.length) throw new Error("要给至少一个 hash（或 core / state / profile / social / persona 这类块名）");
    return update(sessionId, (cur) => ({ suppressed: [...cur.suppressed, ...add] }));
  }

  function unsuppress(sessionId, hashes = null) {
    if (!hashes || (Array.isArray(hashes) && !hashes.length)) {
      return update(sessionId, () => ({ suppressed: [] }));
    }
    const drop = new Set((Array.isArray(hashes) ? hashes : [hashes]).map(String));
    return update(sessionId, (cur) => ({ suppressed: cur.suppressed.filter((h) => !drop.has(h)) }));
  }

  // 2026-12-31：对话区间屏蔽的留痕（真正改模型历史的 surface replace 由 maskDialogueSpan 写）。
  function recordMask(sessionId, entry) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) throw new Error("需要 session id");
    return update(sessionId, (cur) => ({ maskedSpans: [...(cur.maskedSpans || []), { ...entry, at: entry?.at || now() }] }));
  }

  // 最近会话（沿用 array/sessions.jsonl 的登记顺序，去重）
  function sessions(limit = 10) {
    const rows = readJsonl(paths.sessionsIndex);
    const seen = new Set();
    const out = [];
    for (let i = rows.length - 1; i >= 0 && out.length < Math.max(1, Number(limit) || 10); i -= 1) {
      const id = normalizeSessionId(rows[i]?.session);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, ts: rows[i]?.ts || "", cwd: rows[i]?.cwd || "" });
    }
    return out;
  }

  // 本会话产生的条目（turn 日记 + auto-summary），从日记文件里汇总
  //   limit: 一页多少条；before: 取这个时间戳之前的（翻页用，越翻越早）
  function entries(sessionId, limit = 50, before = null) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) return [];
    const cut = before ? String(before) : "";
    const files = fs.existsSync(paths.diaryDir)
      ? fs.readdirSync(paths.diaryDir).filter((f) => f.endsWith(".jsonl")).sort()
      : [];
    const out = [];
    for (const file of files) {
      for (const row of readJsonl(path.join(paths.diaryDir, file))) {
        if (!row || normalizeSessionId(row.session) !== sid) continue;
        if (row.kind !== "turn" && row.kind !== "auto-summary") continue;
        if (cut && String(row.ts || "") >= cut) continue;
        out.push({
          hash: String(row.hash || ""),
          ts: row.ts || "",
          kind: row.kind,
          reason: row.reason || "",
          summary:
            row.kind === "auto-summary"
              ? String(row.text || "").slice(0, 200)
              : `用户：${String(row.user || "").slice(0, 80)} / 我：${String(row.assistant || "").slice(0, 80)}`,
        });
      }
    }
    out.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
    return out.slice(-Math.max(1, Math.min(200, Number(limit) || 50)));
  }

  // 本会话一共多少条片段（翻页要知道还有没有更早的）
  function countEntries(sessionId) {
    const sid = normalizeSessionId(sessionId);
    if (!sid) return 0;
    const files = fs.existsSync(paths.diaryDir)
      ? fs.readdirSync(paths.diaryDir).filter((f) => f.endsWith(".jsonl")).sort()
      : [];
    let n = 0;
    for (const file of files) {
      for (const row of readJsonl(path.join(paths.diaryDir, file))) {
        if (!row || normalizeSessionId(row.session) !== sid) continue;
        if (row.kind !== "turn" && row.kind !== "auto-summary") continue;
        n += 1;
      }
    }
    return n;
  }

  // 删掉本会话的一条条目：先归档，再从日记 / 阵列索引 / 引导里摘掉
  function deleteEntry(sessionId, hash) {
    const sid = normalizeSessionId(sessionId);
    const target = String(hash || "").trim();
    if (!sid || !target) throw new Error("deleteEntry 需要 session 和 hash");
    const files = fs.existsSync(paths.diaryDir)
      ? fs.readdirSync(paths.diaryDir).filter((f) => f.endsWith(".jsonl")).sort()
      : [];
    let removed = null;
    for (const file of files) {
      const full = path.join(paths.diaryDir, file);
      const rows = readJsonl(full);
      const idx = rows.findIndex((r) => String(r.hash || "") === target && normalizeSessionId(r.session) === sid);
      if (idx < 0) continue;
      removed = rows[idx];
      rows.splice(idx, 1);
      writeJsonl(full, rows);
      break;
    }
    if (!removed) return { ok: false, error: `这个会话里没有 hash=${target} 的条目（可能已经被删过）` };
    // 归档
    const stamp = now().replace(/[:.]/g, "-").slice(0, 19);
    appendJsonl(path.join(paths.archiveDir, `deleted-${stamp.slice(0, 10)}.jsonl`), {
      ts: now(),
      reason: "session-delete",
      session: sid,
      hash: target,
      row: removed,
    });
    // 阵列索引 / 引导里的同 hash 行也摘掉（它们只存指针，删掉不影响原始会话文件）
    for (const file of [paths.arrayIndex, paths.guide]) {
      const rows = readJsonl(file);
      const next = rows.filter((r) => String(r.hash || "") !== target);
      if (next.length !== rows.length) writeJsonl(file, next);
    }
    // 顺手把这个 hash 从屏蔽表里清掉（已经不存在的条目没必要继续屏蔽）
    try {
      update(sid, (cur) => ({ suppressed: cur.suppressed.filter((h) => h !== target) }));
    } catch {
      /* 忽略 */
    }
    return { ok: true, hash: target, kind: removed.kind, ts: removed.ts };
  }

  // 会话整体状态（给面板/工具看）
  function overview(sessionId) {
    const sid = normalizeSessionId(sessionId);
    const st = stateOf(sid);
    return {
      session: sid,
      suppressed: st.suppressed,
      maskedSpans: st.maskedSpans,
      updatedAt: st.updatedAt,
      specials: st.suppressed.filter(isSpecialKey),
      hashes: st.suppressed.filter((h) => !isSpecialKey(h)),
      entryCount: entries(sid, 200).length,
    };
  }

  return {
    paths,
    ensure,
    stateOf,
    suppressedSet,
    suppress,
    unsuppress,
    recordMask,
    sessions,
    entries,
    countEntries,
    deleteEntry,
    overview,
  };
}

/**
 * 2026-12-31：把当前模型可见 surface 的一段换成一行占位。
 * 这是 DSH 自己的 surface replace（和 compaction 同一个机制），只影响模型请求；
 * 原始事件仍在会话日志里，界面上的原话也还在。不能靠 unsuppress 还原模型上下文。
 */
export const DIALOGUE_MASK_PLACEHOLDER =
  "【对话已屏蔽】按用户要求，此前一段对话已从本次模型上下文中移除（原文仍在本机会话日志中）。这不是提问，不要猜测或复述被移除的内容；请直接继续后面的对话。";

/** 2026-12-31：一次 assistant 工具回合里的从属节点类型（assistant/message 之后连续出现）。 */
const DIALOGUE_TOOL_PART_TYPES = new Set(["tool/call", "tool/result"]);

function surfaceNodeEventType(session, seq) {
  try {
    if (typeof session?.eventAt === "function") return session.eventAt(seq)?.type || null;
  } catch { /* 读不到就换下一个入口 */ }
  try {
    if (typeof session?.readEvents === "function") return session.readEvents(seq, seq + 1)?.[0]?.type || null;
  } catch { /* ignore */ }
  try {
    if (typeof session?.snapshotEvents === "function") return session.snapshotEvents(seq, seq + 1)?.[0]?.type || null;
  } catch { /* ignore */ }
  return null;
}

/**
 * 2026-12-31：把屏蔽区间 [a, b] 对齐到完整回合，避免把一次工具往返切开。
 * 块 = assistant/message + 紧随其后的连续 tool/call、tool/result；其余节点各成一块。
 * 切开的后果：assistant 的 tool_calls 被阴影掉、tool/result 留在 surface，
 * DeepSeek 会报 “tool result has no matching call”。
 * 读不到节点事件类型时按原区间返回（保持旧行为）。
 */
export function alignDialogueMaskRange(session, nodes, a, b) {
  const n = nodes.length;
  const typeAt = (i) => surfaceNodeEventType(session, nodes[i]);
  const isToolPart = (t) => typeof t === "string" && DIALOGUE_TOOL_PART_TYPES.has(t);
  // 起点落在工具节点上：一路向左走回发起它的 assistant/message（块首）
  while (a > 1 && isToolPart(typeAt(a))) a--;
  // 终点：若下一个节点是本块的工具从属节点，继续向右并入，直到块尾
  while (b + 1 < n) {
    const cur = typeAt(b);
    const next = typeAt(b + 1);
    if (!(cur === "assistant/message" || isToolPart(cur)) || !isToolPart(next)) break;
    b++;
  }
  return { a, b };
}

/** 2026-12-31：只算不改——面板在确认前先看对齐后的实际范围。 */
export function planDialogueMask(session, { fromSeq, toSeq } = {}) {
  const from = Number(fromSeq);
  const to = Number(toSeq);
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
    return { ok: false, error: "fromSeq / toSeq 要是整数 seq" };
  }
  const nodes = Array.from(session?.surface?.nodes || []);
  if (!nodes.length) return { ok: false, error: "拿不到当前会话的模型可见 surface" };
  const a = nodes.indexOf(from);
  const b = nodes.indexOf(to);
  if (a < 0) return { ok: false, error: "fromSeq " + from + " 不在当前 surface 里" };
  if (b < 0) return { ok: false, error: "toSeq " + to + " 不在当前 surface 里" };
  if (a > b) return { ok: false, error: "在 surface 顺序里 fromSeq 在 toSeq 后面" };
  if (a === 0) return { ok: false, error: "不能从系统提示词主节点开始（surface 第 0 个）" };
  // 2026-12-31：先把边界对齐到完整工具回合，再算 shadowed，避免切开 tool call/result 配对
  const aligned = alignDialogueMaskRange(session, nodes, a, b);
  if (aligned.a === 0) return { ok: false, error: "不能从系统提示词主节点开始（surface 第 0 个）" };
  return {
    ok: true,
    nodes,
    aligned: aligned.a !== a || aligned.b !== b,
    requestedFromSeq: from,
    requestedToSeq: to,
    fromSeq: nodes[aligned.a],
    toSeq: nodes[aligned.b],
    shadowedCount: aligned.b - aligned.a + 1,
  };
}

export function maskDialogueSpan(session, { fromSeq, toSeq, maskId = randomUUID() } = {}) {
  const plan = planDialogueMask(session, { fromSeq, toSeq });
  if (!plan.ok) return plan;
  const nodes = plan.nodes;
  const fromAligned = plan.fromSeq;
  const toAligned = plan.toSeq;
  const shadowed = nodes.slice(nodes.indexOf(fromAligned), nodes.indexOf(toAligned) + 1);
  const message = {
    id: maskId,
    role: "user",
    content: [{ type: "text", text: DIALOGUE_MASK_PLACEHOLDER }],
    source: { kind: "puppet-dialogue-mask", maskId },
  };
  let event = null;
  try {
    event = session.append("user/message", message, {
      surfaceOp: { op: "replace", startSeq: fromAligned, endSeq: toAligned },
      sourceEventSeqs: shadowed,
    });
  } catch (err) {
    return { ok: false, error: "宿主拒了 replace：" + (err?.message || err) };
  }
  return {
    ok: true,
    maskId,
    seq: event?.seq ?? null,
    fromSeq: fromAligned,
    toSeq: toAligned,
    requestedFromSeq: plan.requestedFromSeq,
    requestedToSeq: plan.requestedToSeq,
    aligned: plan.aligned,
    shadowedCount: shadowed.length,
    shadowed,
  };
}
