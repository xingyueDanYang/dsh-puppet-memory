// 2026-12-06：未了结旧事的「带出」——合成生活场景，验证会带、冷却会挡、开关能关。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pm-openloop-"));
fs.mkdirSync(path.join(tmp, "behavior", "diary"), { recursive: true });
const old = new Date(Date.now() - 5 * 86400e3).toISOString();
const now = new Date().toISOString();
fs.writeFileSync(
  path.join(tmp, "behavior", "diary", "x.jsonl"),
  [
    { kind: "turn", ts: old, session: "s", user: "我姥姥说浆水菜给我留着，让我回去拿", assistant: "记得拿" },
    { kind: "turn", ts: now, session: "s", user: "今天上班有点累", assistant: "歇会儿" },
  ].map((r) => JSON.stringify(r)).join("\n") + "\n",
);
process.env.DSH_MEMORY_DIR = tmp;

const mod = await import(new URL("../index.js", import.meta.url).href);
const build = mod.buildOpenLoopInjection;
let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? " (" + extra + ")" : "")); };

const cfg = { openLoop: { enabled: true } };
const first = build(cfg, "在吗", { nowMs: Date.now() });
ok("寒暄会带出", typeof first === "string" && first.includes("浆水菜"), String(first).slice(0, 60));
ok("带出块有标记", first.includes("记忆·带出"));
const second = build(cfg, "在吗", { nowMs: Date.now() });
ok("冷却期内不再带", second === "", String(second).slice(0, 40));
ok("关掉开关就不带", build({ openLoop: { enabled: false } }, "在吗", { nowMs: Date.now() }) === "");

fs.rmSync(tmp, { recursive: true, force: true });
if (fails.length) {
  console.error("✗ 未了结带出：", pass, "通过 /", fails.length, "失败");
  for (const f of fails) console.error("  -", f);
  process.exit(1);
}
console.log("✓ 未了结带出：", pass, "项全过");
