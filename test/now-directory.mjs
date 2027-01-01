// 「现在」卡 + 记忆目录（2027-01-01）：常驻当前任务，一行一条目录带 hash。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-nowdir-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.MEMORY_TOOLSET = "full";
for (const d of ["behavior", "behavior/worklog", "behavior/diary", "deep", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ version: 1, enabled: true, backup: { enabled: false }, inject: { mode: "every-step" } }), "utf8");
const stateFile = path.join(TMP, "behavior", "core-state.md");
fs.writeFileSync(stateFile, "【下一步】\n1) 把「现在」卡接上注入\n2) 跑测试\n", "utf8");
const old = new Date(Date.now() - 5 * 86400000);
fs.utimesSync(stateFile, old, old);
const notes = [
  { kind: "note", ts: "2026-12-20T00:00:00Z", text: "旧笔记：讲过的东西。", hash: "aaaa1111aaaa1111" },
  { kind: "note", ts: "2026-12-30T00:00:00Z", text: "新笔记：记忆目录要常驻，正文按需取用。", hash: "bbbb2222bbbb2222" },
  { kind: "note", ts: "2026-12-31T00:00:00Z", text: "这条已标废不该出现。", hash: "cccc3333cccc3333", voided: { at: "2027-01-01T00:00:00Z" } },
];
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), notes.map((n) => JSON.stringify(n)).join("\n") + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), JSON.stringify({ kind: "relation", ts: "2026-12-29T00:00:00Z", keyword: "小狐狸", meaning: "外部 AI 代码审查同事。", hash: "dddd4444dddd4444" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user.jsonl"), JSON.stringify({ kind: "user", ts: "2026-12-28T00:00:00Z", keyword: "作息", text: "常深夜在线。", hash: "eeee5555eeee5555" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "experiences.jsonl"), JSON.stringify({ kind: "experience", ts: "2026-12-27T00:00:00Z", judgment: "先做小卡，别先上自动提炼。", hash: "ffff6666ffff6666" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "todos.jsonl"), JSON.stringify({ kind: "add", hash: "abcd1234abcd1234", text: "把「现在」卡接上注入", ts: "2026-12-30T00:00:00Z" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "worklog", "2026-12-30.md"), "# 2026-12-30 工作日志（北京时间）\n- 22:10 ｜ 写了 now 卡 ｜ 产物：lib/now-directory.js ｜ 验过\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "note-index.jsonl"), JSON.stringify({ hash: "bbbb2222bbbb2222", name: "记忆目录要常驻" }) + "\n" + JSON.stringify({ hash: "cccc3333cccc3333", name: "已标废不该出现" }) + "\n", "utf8");
const u = await import(new URL("../lib/now-directory.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? "（" + extra + "）" : "")));
const nowMs = Date.now();
const nb = u.buildNowBlock({ stateText: "【下一步】发版", stateMtimeMs: nowMs - 5 * 86400000, nowMs, todos: [{ text: "把「现在」卡接上注入", hash: "abcd1234abcd1234" }], worklog: ["- 22:10 ｜ 写了 now 卡 ｜ 验过"], worklogDate: "2026-12-30", latestNote: { ts: "2026-12-30T00:00:00Z", text: "新笔记：记忆目录要常驻，正文按需取用。", hash: "bbbb2222bbbb2222" } });
ok("现在卡：带状态卡与年龄", nb.includes("【现在】") && nb.includes("5 天没改") && nb.includes("【下一步】发版"), nb.slice(0, 120));
ok("现在卡：带未完成待办", nb.includes("待办") && nb.includes("把「现在」卡接上注入") && nb.includes("#abcd1234"), nb);
ok("现在卡：带最近工作日志", nb.includes("最近工作") && nb.includes("22:10") && nb.includes("写了 now 卡"), nb);
ok("现在卡：带最近一条笔记", nb.includes("最近笔记") && nb.includes("新笔记") && nb.includes("#bbbb2222"), nb);
const cur = u.buildCuratedNoteDirectory({ entries: [{ hash: "bbbb2222", name: "记忆目录要常驻" }, { hash: "cccc3333", name: "已标废不该出现" }, { hash: "deadbeef", name: "找不到的" }], notes });
ok("手挑目录：只列放上去的那几条（名字 + hash）", cur.includes("【笔记目录·常驻】") && cur.includes("记忆目录要常驻 #bbbb2222") && !cur.includes("旧笔记") && !cur.includes("找不到的"), cur);
ok("手挑目录：已标废的条目不显示", !cur.includes("已标废不该出现") && !cur.includes("cccc3333"));
ok("手挑目录：没有放上去的就不出（返回空）", u.buildCuratedNoteDirectory({ entries: [], notes }) === "");
// ---- 真 apply + pre-step：首轮不给；第二轮给【现在】+【笔记目录·常驻】 ----
const mod = await import(new URL("../index.js", import.meta.url).href);
const tools = []; const handlers = new Map();
const ctx = { on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; }, tools: { register: (d) => tools.push(d) }, effect(fn) { try { fn(); } catch {} }, get: () => null, inject() {} };
let applyErr = ""; try { mod.apply(ctx); } catch (e) { applyErr = e?.message || String(e); }
ok("apply 不抛异常", !applyErr, applyErr);
const preStep = handlers.get("agent/pre-step")?.[0];
const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
let seq = 0;
async function run(agent) { seq += 1; const base = [{ role: "user", content: `第 ${seq} 条用户消息` }]; const decision = await preStep({ agent }, async () => ({ kind: "enter", messages: base })); const texts = (decision?.messages || []).slice(base.length).map((m) => Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || "")); return { texts, joined: texts.join("\n") }; }
const agent = mkAgent("nowdir-test");
const first = await run(agent);
ok("首轮只给三卡，不给现在卡/笔记目录", !first.joined.includes("【现在】") && !first.joined.includes("【笔记目录·常驻】"), first.joined.slice(0, 200));
const second = await run(agent);
ok("第二轮自动给【现在】卡", second.joined.includes("【现在】") && second.joined.includes("把「现在」卡接上注入"), second.joined.slice(0, 300));
ok("现在卡带状态年龄（5 天没改）", second.joined.includes("5 天没改") || second.joined.includes("天没改"), second.joined.slice(0, 300));
ok("第二轮同时给常驻笔记目录", second.joined.includes("【笔记目录·常驻】") && second.joined.includes("记忆目录要常驻 #bbbb2222"), second.joined.slice(-500));
ok("手挑目录不列没放上去的笔记", !second.joined.includes("旧笔记：讲过的东西"));
ok("手挑目录不显示已标废条目", !second.joined.includes("已标废不该出现") && !second.joined.includes("cccc3333"));
console.log(`now-directory：${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
