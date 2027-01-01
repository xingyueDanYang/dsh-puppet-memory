// 0.71.4：每天第一轮「昨日大概」提醒——5 点换日；有昨日 experience 就不提醒；同日只提醒一次
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-daily-review-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "state", "deep"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
try {
  const a = mod.dailyReviewDates(new Date("2026-12-20T04:59:00+08:00").getTime());
  ok("05:00 前算前一天", a.today === "2026-12-19" && a.yesterday === "2026-12-18", JSON.stringify(a));
  const b = mod.dailyReviewDates(new Date("2026-12-20T05:00:00+08:00").getTime());
  ok("05:00 起算新一天", b.today === "2026-12-20" && b.yesterday === "2026-12-19", JSON.stringify(b));
  const now1 = new Date("2026-12-19T18:00:00+08:00").getTime();
  const c1 = mod.buildDailyReviewCue(now1);
  ok("每天一开的提示改成积累+修正习惯", c1.includes("【记忆·每日习惯】") && c1.includes("2026-12-18") && c1.includes("memory_self") && c1.includes("kind=habit") && c1.includes("action=void") && c1.includes("旧习惯该改"), c1.slice(0, 300));
  mod.commitPendingSideEffects();
  ok("同一天只提醒一次（状态写盘）", mod.buildDailyReviewCue(now1) === "");
  const now2 = new Date("2026-12-20T18:00:00+08:00").getTime();
  fs.appendFileSync(path.join(TMP, "behavior", "self.jsonl"), JSON.stringify({ id: "e1", kind: "experience", text: "2026-12-19 昨日大概：昨天做了事", importance: 3, created: "", updated: "", source: "" }) + "\n", "utf8");
  ok("旧的 experience 不再挡今天的习惯提示", mod.buildDailyReviewCue(now2).includes("【记忆·每日习惯】"), String(mod.buildDailyReviewCue(now2)).slice(0, 120));
  // 2027-01-01 丹阳：重要节日（跨年等）0 点起算新一天；平常日子仍是 5 点日界。
  const ny = mod.dailyReviewDates(new Date("2027-01-01T00:30:00+08:00").getTime());
  ok("元旦 00:30 起算 2027-01-01，昨天=2026-12-31", ny.today === "2027-01-01" && ny.yesterday === "2026-12-31", JSON.stringify(ny));
  const nye = mod.dailyReviewDates(new Date("2026-12-31T00:30:00+08:00").getTime());
  ok("跨年 00:30 起算 12-31", nye.today === "2026-12-31" && nye.yesterday === "2026-12-30", JSON.stringify(nye));
  const cny = mod.dailyReviewDates(new Date("2026-02-17T00:30:00+08:00").getTime());
  ok("春节 00:30 起算 2026-02-17", cny.today === "2026-02-17" && cny.yesterday === "2026-02-16", JSON.stringify(cny));
} catch (err) { fails.push("异常：" + (err?.stack || err)); }
if (fails.length) { console.log(`✗ daily-review-0719: ${pass} 通过，${fails.length} 失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✓ daily-review-0719: ${pass} 项全部通过`);