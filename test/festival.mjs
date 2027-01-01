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
  const { tomorrowFestivalLine } = mod;
  ok("导出 tomorrowFestivalLine", typeof tomorrowFestivalLine === "function");
  ok("重要节日提前一天：9-24 说明日中秋", tomorrowFestivalLine({}, at("2026-09-24")).includes("明日：中秋"), tomorrowFestivalLine({}, at("2026-09-24")));
  ok("跨年提前一天：12-31 说明日元旦", tomorrowFestivalLine({}, at("2026-12-31")).includes("明日：元旦"), tomorrowFestivalLine({}, at("2026-12-31")));
  ok("跨年前一天：12-30 说明日跨年", tomorrowFestivalLine({}, at("2026-12-30")).includes("明日：跨年"), tomorrowFestivalLine({}, at("2026-12-30")));
  ok("普通日子的明天不出现", tomorrowFestivalLine({}, at("2026-11-10")) === "", tomorrowFestivalLine({}, at("2026-11-10")));
  ok("节气不当作重要节日提前说", tomorrowFestivalLine({}, at("2026-10-22")) === "", tomorrowFestivalLine({}, at("2026-10-22")));
  ok("关掉后为空", tomorrowFestivalLine({ inject: { festivals: false } }, at("2026-09-24")) === "");
  // 2027-01-01 审后：节日开关关了，就不该再按重要节日零点换日。
  const midnightJan1 = new Date("2027-01-01T00:30:00+08:00").getTime();
  ok("元旦 00:30 默认算重要节日零点换日", typeof mod.isFestivalMidnightDay === "function" && mod.isFestivalMidnightDay(midnightJan1) === true);
  ok("inject.festivals=false 时不再零点换日", mod.isFestivalMidnightDay(midnightJan1, { inject: { festivals: false } }) === false);
} catch (e) { fail += 1; console.log("  ✗ 异常：" + (e && e.message)); }
console.log(fail ? `失败 ${fail} 项` : "全通过");
if (fail) process.exitCode = 1;