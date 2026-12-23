// 2026-12-23：用户情绪值接入 pre-step 的端到端测试（temp DSH_MEMORY_DIR，不碰真实记忆）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mood-int-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 3000, mode: "every-step" }, backup: { enabled: false } }));

let pass = 0; const fails = [];
const ok = (n, c, x = "") => { if (c) pass += 1; else fails.push(n + (x ? "（" + x + "）" : "")); };

const mod = await import(new URL("../index.js", import.meta.url).href);
const handlers = new Map();
const ctx = { on(e, f) { if (!handlers.has(e)) handlers.set(e, []); handlers.get(e).push(f); return () => {}; }, tools: { register() {} }, effect(fn) { try { fn(); } catch {} }, get: () => null, inject() {} };
mod.apply(ctx);
const preStep = handlers.get("agent/pre-step")?.[0];
ok("pre-step 注册上了", typeof preStep === "function");
const agent = { session: { header: { id: "mood-s1", cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } };
const join = (d) => (d?.messages || []).map((m) => Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || "")).join("\n");
let seq = 0;
async function call(text, id) {
  seq += 1;
  const d = await preStep({ agent }, async () => ({ kind: "enter", messages: [{ role: "user", content: [{ type: "text", text }], id: id || "mm" + seq }] }));
  return join(d);
}
const moodFile = path.join(TMP, "state", "mood.json");
const readMood = () => JSON.parse(fs.readFileSync(moodFile, "utf8"));
const patch = (fn) => { const s = readMood(); fn(s); fs.writeFileSync(moodFile, JSON.stringify(s)); };

try {
  let t1 = await call("累死了", "m1");
  ok("第一条重度负向 → 注入里出现用户情绪行 -2", t1.includes("【用户情绪·推测】") && t1.includes("-2/10"), t1.slice(-300));
  let m1 = readMood();
  ok("state: value -2, turns 1", m1.value === -2 && m1.turns === 1, JSON.stringify(m1));
  ok("注入后记了 lastInjectAt/lastInjectTurn", m1.lastInjectAt > 0 && m1.lastInjectTurn === 1);

  let t2 = await call("今天有点累", "m2");
  ok("第二条轻度：不到点不给模型看", !t2.includes("用户情绪"));
  ok("轻度只记不动（value 仍 -2, streak 1）", readMood().value === -2 && readMood().streak === 1, JSON.stringify(readMood()));
  let t3 = await call("还是有点累", "m3");
  ok("连续第二条轻度 → value -3", readMood().value === -3, JSON.stringify(readMood()));
  ok("还在 30 分钟/10 轮窗内 → 不注入", !t3.includes("用户情绪"));

  patch((s) => { s.lastInjectAt = Date.now() - 31 * 60000; });
  let t4 = await call("还行", "m4");
  ok("到 30 分钟 → 再次注入情绪行 -3", t4.includes("【用户情绪·推测】") && t4.includes("-3/10"), t4.slice(-260));
  ok("注入后 lastInjectTurn 更新", readMood().lastInjectTurn === readMood().turns, JSON.stringify({ a: readMood().lastInjectTurn, b: readMood().turns }));
  let t5 = await call("周日在家歇着", "m5");
  ok("刚注入过 → 下一条不重复注入", !t5.includes("用户情绪"));

  patch((s) => { s.lastInjectAt = Date.now() - 31 * 60000; });
  let t6 = await call("太好了", "m6");
  ok("正向强度2 → -3 加 2 得 -1", readMood().value === -1, JSON.stringify(readMood()));
  ok("到点 + 值变了 → 注入 -1", t6.includes("-1/10"));
  patch((s) => { s.lastInjectAt = Date.now() - 31 * 60000; });
  let t7 = await call("嗯", "m7");
  ok("同样的 -1 再次到点也能注入（不被内容去重挡掉）", t7.includes("-1/10"), t7.slice(-260));

  // 睡醒：把状态改成 -8，lastAt 拨到 7 小时前 → 应回 -5 而不是按 7 小时衰减
  patch((s) => { s.value = -8; s.lastAt = Date.now() - 7 * 3600000; s.lastDecayAt = Date.now() - 7 * 3600000; s.lastInjectAt = Date.now() - 31 * 60000; });
  let t8 = await call("醒了", "m8");
  ok("睡醒后 value 从 -8 → -5", readMood().value === -5, JSON.stringify(readMood()));
  ok("睡醒那次注入里写的是 -5", t8.includes("-5/10"), t8.slice(-260));
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
console.log(fails.length ? "❌ user-mood-inject：" + pass + " 过，" + fails.length + " 失败\n   - " + fails.join("\n   - ") : "✅ user-mood-inject：" + pass + " 项全过");
if (fails.length) process.exit(1);
