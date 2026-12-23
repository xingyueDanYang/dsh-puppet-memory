// 0.71.2 回归（2026-12-23 改显示 kind=habit）：没有内容时 selfText 为空，但【用户背景】仍要跟"本轮该发自我卡"一起注入
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-selfbg-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.MEMORY_TOOLSET = "full";
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, personaHint: { mode: "on" }, self: { enabled: true, inject: { enabled: true, maxChars: 3000 } } }), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user-background.md"), "<!-- 展示段 -->\n- 回归用户背景：夜里写代码\n<!-- /展示段 -->\n<!-- 全文段 -->\n- 不该进注入的全文\n<!-- /全文段 -->\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
const handlers = new Map();
const ctx = { on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; }, tools: { register: () => {} }, effect(fn) { try { fn(); } catch {} }, get: () => null, inject() {} };
let applyErr = "";
try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply 不抛异常", !applyErr, applyErr);
const preStep = handlers.get("agent/pre-step")?.[0];
const agent = { session: { header: { id: "self-bg-s1", cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } };
let seq = 0;
async function run(userText = `第 ${seq + 1} 条用户消息`) {
  seq += 1;
  const base = [{ role: "user", content: userText }];
  const d = await preStep({ agent }, async () => ({ kind: "enter", messages: base }));
  return (d?.messages || []).slice(base.length).map((m) => Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || "")).join("\n");
}
try {
  const first = await run(); // 第 1 轮：只有三张卡，不发自我卡
  const second = await run("第二轮普通消息"); // 第 2 轮：该发自我卡；当前没有任何 experience 内容。不加关系提示，专测 digest 修复。
  ok("第 2 轮没有经历正文时不出空的【我的经历】块", !second.includes("【记忆·我的习惯】"), second.slice(0, 120));
  ok("无习惯条目仍注入【用户背景】（无需额外占位触发）", second.includes("【用户背景】") && second.includes("回归用户背景：夜里写代码"), second.slice(0, 600));
  ok("全文段仍不注入", !second.includes("不该进注入的全文"));

  // 0.71.4：只改 self 的 experience、其它注入内容不变时，digest 也要变，不能「内容未变」挡回去。
  const { createSelfLayer } = await import(new URL("../lib/self-layer.js", import.meta.url).href);
  const sl = createSelfLayer({ memDir: TMP });
  sl.write({ kind: "habit", text: "只改习惯也能被看见", importance: 3 });
  const third = await run("第三轮普通消息");
  ok("只改 self 的下一轮能补上（digest 含 self 预览）", third.includes("【记忆·我的习惯】") && third.includes("只改习惯也能被看见"), third.slice(0, 300));

  sl.write({ kind: "habit", text: "满".repeat(2800), importance: 2 });
  const fourth = await run("第四轮普通消息");
  ok("习惯 >=2700 字时显示「快满了」提醒", fourth.includes("【记忆·我的习惯】") && fourth.includes("快满了"), fourth.slice(0, 300));
} catch (err) { fails.push("异常：" + (err?.stack || err)); }
if (fails.length) { console.log(`✗ self-display-0712: ${pass} 通过，${fails.length} 失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✓ self-display-0712: ${pass} 项全部通过`);
