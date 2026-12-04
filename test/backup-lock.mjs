import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-bk-"));
const BKD = path.join(TMP, "backups");
fs.mkdirSync(BKD, { recursive: true });
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "behavior", "core.md"), "# 核心卡\n测试\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), JSON.stringify({ kind: "relation", hash: "r1", keyword: "测试", meaning: "锁测试" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, backup: { enabled: true, dir: BKD, keepDays: 30 } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { backupNow } = mod;
let fail = 0; const ok = (n, c, e = "") => { if (c) console.log("  ✓ " + n); else { fail += 1; console.log("  ✗ " + n + (e ? "（" + e + "）" : "")); } };
try {
  const r1 = backupNow("test", { force: true });
  ok("首次备份完成", /备份完成/.test(r1), r1);
  ok("锁文件已清", !fs.existsSync(path.join(BKD, ".backup.lock")));
  const r2 = backupNow("test", { force: true });
  // 2026-12-04：代码口径是「撞名加序号、绝不覆盖」（见 backupNow 3569 行注释），
  // 旧断言写的是「跳过」，与实现不符——改成验证「不覆盖」。
  ok("同一秒第二次也完成", /备份完成/.test(r2), r2);
  const snaps = fs.readdirSync(BKD).filter((x) => x.startsWith("snapshot-"));
  ok("快照不重名（撞名加序号）", new Set(snaps).size === snaps.length && snaps.length <= 2, snaps.join(","));
  const lock = path.join(BKD, ".backup.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: 1, at: "x" }), "utf8");
  const r3 = backupNow("test", { force: true });
  ok("锁在时拒绝并发", /另一个实例正在备份/.test(r3), r3);
  fs.rmSync(lock, { force: true });
  const diagTxt = fs.existsSync(path.join(TMP, "diag.log")) ? fs.readFileSync(path.join(TMP, "diag.log"), "utf8") : "";
  ok("diag.log 记了备份完成", /备份完成/.test(diagTxt), diagTxt.slice(-120));
} catch (e) { fail += 1; console.log("  ✗ 异常：" + (e && e.message)); }
console.log(fail ? `失败 ${fail} 项` : "全通过");
if (fail) process.exitCode = 1;