import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-fest-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const at = (s) => Date.parse(s + "T12:00:00+08:00");
let fail = 0; const ok = (n, c, e = "") => { if (c) console.log("  ✓ " + n); else { fail += 1; console.log("  ✗ " + n + (e ? "（" + e + "）" : "")); } };
try {
  const { todayFestivalLine, festivalView } = mod;
  ok("导出 todayFestivalLine", typeof todayFestivalLine === "function");
  ok("中秋 2026-09-25", todayFestivalLine({}, at("2026-09-25")).includes("中秋"), todayFestivalLine({}, at("2026-09-25")));
  ok("春节 2026-02-17", todayFestivalLine({}, at("2026-02-17")).includes("春节"), todayFestivalLine({}, at("2026-02-17")));
  ok("霜降 2026-10-23", todayFestivalLine({}, at("2026-10-23")).includes("霜降"), todayFestivalLine({}, at("2026-10-23")));
  ok("冬至 2026-12-22", todayFestivalLine({}, at("2026-12-22")).includes("冬至"), todayFestivalLine({}, at("2026-12-22")));
  ok("普通日子不带", todayFestivalLine({}, at("2026-11-10")) === "", todayFestivalLine({}, at("2026-11-10")));
  ok("关掉后为空", todayFestivalLine({ inject: { festivals: false } }, at("2026-09-25")) === "");
  fs.writeFileSync(path.join(TMP, "deep", "opening-table.jsonl"), JSON.stringify({ label: "节日·测试节", date: "2026-11-28", repeat: "yearly", kind: "event" }) + "\n", "utf8");
  const custom = todayFestivalLine({}, at("2026-11-28"));
  ok("自定义节日能进行", custom.includes("测试节"), custom);
} catch (e) { fail += 1; console.log("  ✗ 异常：" + (e && e.message)); }
console.log(fail ? `失败 ${fail} 项` : "全通过");
if (fail) process.exitCode = 1;