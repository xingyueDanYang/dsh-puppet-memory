// 2026-11-25：memory_read（mode=locate）按 keyword 定位时列出同一 keyword 的所有版本
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-versions-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state", "config"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const relRows = [
  { hash: "v1v1v1v1v1v1v1v1", kind: "relation", keyword: "房东", meaning: "房东姓王（旧说法）", ts: "2026-10-01T00:00:00.000Z" },
  { hash: "v2v2v2v2v2v2v2v2", kind: "relation", keyword: "房东", meaning: "房东姓李（改口）", ts: "2026-10-05T00:00:00.000Z", voided: { at: "2026-10-06T00:00:00.000Z", reason: "说错了", supersededBy: "v3v3v3v3v3v3v3v3" } },
  { hash: "v3v3v3v3v3v3v3v3", kind: "relation", keyword: "房东", meaning: "房东姓陈（最终）", ts: "2026-10-06T00:00:00.000Z", supersedes: ["v1v1v1v1v1v1v1v1"], changeKind: "改口", invalidFrom: "2026-10-04T00:00:00.000Z" },
];
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), relRows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const noteRows = [
  { hash: "n1n1n1n1n1n1n1n1", kind: "note", text: "阳台的花死了" },
  { hash: "n2n2n2n2n2n2n2n2", kind: "note", text: "阳台的花又活了" },
];
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), noteRows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

// 记录册：同一 (主词,副词) 两个版本
const recRows = [
  { hash: "r1r1r1r1r1r1r1r1", kind: "record", sub: "霜霜", attr: "忌口", state: "不吃辣", ts: "2026-10-02T00:00:00.000Z" },
  { hash: "r2r2r2r2r2r2r2r2", kind: "record", sub: "霜霜", attr: "忌口", state: "不吃辣也不吃香菜", ts: "2026-10-09T00:00:00.000Z" },
];
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "deep", "records.jsonl"), recRows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const { locateMemory } = await import(new URL("../index.js", import.meta.url).href);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  const v = locateMemory({ keyword: "房东" });
  ok("开头给出总版本数", v.includes("共 3 个版本"), v.slice(0, 40));
  ok("按时间正序：旧说法在前", v.indexOf("旧说法") < v.indexOf("最终"), v.slice(0, 200));
  ok("标出最新生效", v.includes("〔最新生效〕"));
  ok("标出已标废", v.includes("〔已标废"));
  ok("显示取代链", v.includes("被 #v3v3v3v3"), v.slice(0, 400));
  ok("每条给 hash（≥12 位）", v.includes("#v2v2v2v2v2v2v2v2") && v.includes("#v3v3v3v3v3v3v3v3"));
  ok("给日期", v.includes("2026-10-05"));
  ok("摘要不超过 80 字", !/旧说法\){2}/.test(v));
  // 2026-12-12：双时间轴——版本行要能看出变更类型和失效日
  ok("版本行标出变更类型", v.includes("改口"), v.slice(0, 400));
  ok("版本行标出失效日", v.includes("2026-10-04 起失效"), v.slice(0, 400));

  // 记录册（sub|attr 版本）
  const rec = locateMemory({ keyword: "忌口" });
  ok("记录册按 主词｜副词 成组", rec.includes("霜霜|忌口") && rec.includes("共 2 个版本"), rec.slice(0, 120));
  ok("记录册最新状态排最后", rec.indexOf("不吃辣") < rec.indexOf("香菜"));

  // hash 定位行为不变：单条 + 不列版本
  const byHash = locateMemory({ hash: "v3v3v3v3" });
  ok("hash 定位仍单条", byHash.includes("behavior/relations.jsonl:3") && !byHash.includes("共 3 个版本"), byHash.slice(0, 80));

  // keyword 无版本时回落旧逻辑
  const none = locateMemory({ keyword: "阳台" });
  ok("非版本层 keyword 仍走旧逻辑", none.includes("没有找到") || none.includes("behavior/notes.jsonl"), none.slice(0, 80));

  // 不同层不串：限定 memo 层查「房东」→ 没有版本
  const memoOnly = locateMemory({ keyword: "房东", layer: "memo" });
  ok("限定 memo 层不串关系层", !memoOnly.includes("房东姓陈"), memoOnly.slice(0, 80));

  // 超过 10 个版本时截断提示
  const many = [];
  for (let i = 0; i < 13; i++) many.push({ hash: "m" + String(i).padStart(2, "0") + "mmmmmmmmmmmm", kind: "relation", keyword: "多版本", meaning: "第" + (i + 1) + "版", ts: "2026-10-" + String(i + 1).padStart(2, "0") + "T00:00:00.000Z" });
  fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), [...relRows, ...many].map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  const capped = locateMemory({ keyword: "多版本" });
  ok("超过 10 个版本给截断提示", capped.includes("共 13 个版本") && capped.includes("已列前 10"), capped.slice(0, 80));
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log(pass + " 项通过" + (fails.length ? "，" + fails.length + " 项失败：\n - " + fails.join("\n - ") : ""));
if (fails.length) process.exitCode = 1;
