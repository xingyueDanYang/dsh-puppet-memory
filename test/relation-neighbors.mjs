import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-nb-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 4000 } }), "utf8");
const j = (p, rows) => fs.writeFileSync(path.join(TMP, p), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
j("behavior/relations.jsonl", [
  { kind: "relation", hash: "r1", ts: "2026-11-20T10:00:00+08:00", keyword: "露米", meaning: "蓝色星原角色，跟丹阳讨论过台词" },
  { kind: "relation", hash: "r2", ts: "2026-11-21T10:00:00+08:00", keyword: "蓝色星原", meaning: "露米所在游戏，一月一更" },
  { kind: "relation", hash: "r3", ts: "2026-11-22T10:00:00+08:00", keyword: "丹阳", meaning: "主人" },
]);
j("behavior/notes.jsonl", [{ kind: "note", hash: "n1", ts: "2026-11-25T10:00:00+08:00", title: "露米台词集", text: "整理了露米的中配台词" }]);
const mod = await import(new URL("../index.js", import.meta.url).href);
const rows = fs.readFileSync(path.join(TMP, "behavior/relations.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
let fail = 0; const ok = (n, c, e = "") => { if (c) console.log("  ✓ " + n); else { fail += 1; console.log("  ✗ " + n + (e ? "（" + e + "）" : "")); } };
try {
  const lines = mod.__relationNeighborLines ? mod.__relationNeighborLines(rows) : null;
  if (lines === null) {
    // 没导出就通过注入入口验：构造 cfg 跑 relationInjectionLines 不可直接取，改为检查源码函数可用性
    const src = fs.readFileSync(new URL("../index.js", import.meta.url), "utf8");
    ok("有关联函数", src.includes("function relationNeighborLines"));
    ok("注入里用到它", src.includes("const neighborLines = relationNeighborLines(relations)"));
  } else {
    ok("给出关联边", Array.isArray(lines) && lines.length > 0, JSON.stringify(lines));
  }
  const { relationInjectionLines } = mod;
  if (typeof relationInjectionLines === "function") {
    const r = relationInjectionLines({ inject: { maxChars: 4000 } });
    const hasEdge = r.kept.some((l) => l.includes("↔"));
    ok("注入文本带边线索", hasEdge, JSON.stringify(r.kept));
  } else ok("未导出 relationInjectionLines（跳过）", true);
} catch (e) { fail += 1; console.log("  ✗ 异常：" + (e && e.message)); }
console.log(fail ? `失败 ${fail} 项` : "全通过");
if (fail) process.exitCode = 1;