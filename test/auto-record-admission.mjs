// 2026-12-05：主词准入 + 邻近匹配的回归测试（修真实库里被抽出来的技术词污染）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-autorec-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const J = (o) => JSON.stringify(o);
const now = new Date().toISOString();
// 关系层里混着技术词（真实污染样本）：CP / memory_write 也进去了
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), [
  J({ kind: "relation", ts: now, keyword: "高姐", meaning: "熟人", hash: "r1" }),
  J({ kind: "relation", ts: now, keyword: "CP", meaning: "技术词误入", hash: "r2" }),
  J({ kind: "relation", ts: now, keyword: "memory_write", meaning: "工具名误入", hash: "r3" }),
].join("\n") + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { autoRecordFromTurn } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

try {
  autoRecordFromTurn({ user: "高姐说她就爱吃话梅", assistant: "", session: "s1", where: "t1" });
  let rows = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  ok("正常人名照抽", rows.some((r) => r.sub === "高姐"), JSON.stringify(rows.map((r) => r.sub)));

  autoRecordFromTurn({ user: "CP 和 memory_write 这两个词很关键，宠物也没关系", assistant: "", session: "s1", where: "t2" });
  rows = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  ok("纯英文技术词不当主词", !rows.some((r) => r.sub === "CP" || r.sub === "memory_write"), JSON.stringify(rows.map((r) => r.sub)));

  autoRecordFromTurn({ user: "高姐今天没来，隔壁的猫爱吃鱼", assistant: "", session: "s1", where: "t3" });
  rows = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  ok("远处属性不硬配给人名", !rows.some((r) => r.where === "t3" && r.sub === "高姐" && r.attr === "饮食"), JSON.stringify(rows.filter((r) => r.where === "t3")));

  const bad = rows.filter((r) => /[）)]$|跳过|^[（(]/.test(String(r.state || "")));
  ok("属性值不留标点碎片", bad.length === 0, JSON.stringify(bad));
} catch (e) { fails.push("异常：" + (e && e.message)); }
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
console.log("全部通过");