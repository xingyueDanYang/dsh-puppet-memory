// 2026-12-04：memory_text —— 字数统计 + 重复输出（0.66.0 并入 memory_admin action=text）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.MEMORY_TOOLSET = "full";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-text-tool-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }));
const diary = path.join(TMP, "behavior", "diary", "2026-12.jsonl");
fs.writeFileSync(diary, [
  JSON.stringify({ kind: "turn", ts: "2026-12-04T10:00:00Z", session: "s1", user: "你好啊", assistant: "您好，有什么可以帮您？" }),
  JSON.stringify({ kind: "turn", ts: "2026-12-04T10:01:00Z", session: "s1", user: "今天天气不错", assistant: "是啊，适合出门走走。" }),
].join("\n") + "\n");

const mod = await import(new URL("../index.js", import.meta.url).href);
const tools = [];
const ctx = { on() { return () => {}; }, tools: { register(def) { tools.push(def); } } };
await mod.apply(ctx);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); }

const t = tools.find((x) => x.name === "memory_admin");
ok("工具已注册", Boolean(t));
if (t) {
  const r3 = await t.execute({ action: "text", text: "重要的事情说三遍", times: 3 });
  ok("重复 3 遍", r3.split("\n").length === 3 && r3.includes("重要的事情说三遍"), r3.slice(0, 30));
  const r20 = await t.execute({ action: "text", text: "x", times: 20, sep: "" });
  ok("重复 20 遍", r20.length === 20, String(r20.length));
  const r99 = await t.execute({ action: "text", text: "y", times: 99, sep: "" });
  ok("上限 50", r99.length === 50, String(r99.length));
  const last = await t.execute({ action: "text" });
  ok("默认查上一轮", last.includes("上一轮") && last.includes("助手："), last.replace(/\n/g, " | "));
  ok("上一轮字数对得上", last.includes("助手：10"), last.replace(/\n/g, " | "));
  const st = await t.execute({ action: "text", range: "session" });
  ok("整场统计回合数", st.includes("回合：2"), st.replace(/\n/g, " | "));
  ok("整场分开统计两边", st.includes("用户：") && st.includes("助手："), st.replace(/\n/g, " | "));
}

if (fails.length) { console.log(`❌ text-tool：${fails.length} 项失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✅ text-tool：${pass} 项全过`);