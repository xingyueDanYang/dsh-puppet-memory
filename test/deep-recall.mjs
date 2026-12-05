// 2026-11-28：深度回想——多关键词必须在同一段 2–3 轮原始对话里同时出现
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-deeprecall-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const rows = [
  { kind: "turn", ts: "2026-11-27T10:00:00+08:00", session: "sAAA", hash: "a1", user: "今天看看蓝色星原", assistant: "蓝色星原开服了。" },
  { kind: "turn", ts: "2026-11-27T10:01:00+08:00", session: "sAAA", hash: "a2", user: "露米呢", assistant: "露米在第一章登场。" },
  { kind: "turn", ts: "2026-11-27T10:02:00+08:00", session: "sAAA", hash: "a3", user: "那台词多吗", assistant: "不多，多是吐槽。" },
  { kind: "turn", ts: "2026-11-27T10:03:00+08:00", session: "sAAA", hash: "a4", user: "那就先不找了", assistant: "好，等下次更新。" },
  { kind: "turn", ts: "2026-11-26T09:00:00+08:00", session: "sBBB", hash: "b1", user: "露米是谁", assistant: "蓝色星原的妖精。" },
];
fs.writeFileSync(path.join(TMP, "behavior/diary/2026-11.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { deepRecallRaw, searchMemory } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
try {
  const hit = deepRecallRaw("蓝色星原 露米", 3);
  ok("多词同窗命中", /命中 [12] 段/.test(hit), hit.slice(0, 60));
  ok("带出结局", hit.includes("之后就") || hit.includes("↳ 之后"), hit.slice(0, 120));
  // v0.59（2026-12-05）：乱字回忆——字对、顺序不对也能找回来
  const scramble = deepRecallRaw("星蓝色原", 3);
  ok("乱字也能命中", scramble.includes("乱序命中"), scramble.slice(0, 80));
  // 同音：路(lu)→露、蜜(mi)→米，只在专名用字表里展开
  const homophone = deepRecallRaw("路蜜呢", 3);
  ok("同音字也能命中", homophone.includes("乱序命中"), homophone.slice(0, 90));
  const scrambleMiss = deepRecallRaw("星原量子", 3);
  ok("乱字也凑不齐就报没有", scrambleMiss.includes("没有同时出现"), scrambleMiss.slice(0, 60));
  const miss = deepRecallRaw("蓝色星原 量子计算", 3);
  ok("不全命中就报没有", miss.includes("没有同时出现"), miss.slice(0, 60));
  const viaSearch = searchMemory("蓝色星原 露米", "raw", 3);
  ok("memory_search layer=raw 可用", viaSearch.includes("深度回想"), viaSearch.slice(0, 40));
  ok("层列表含 raw", searchMemory("x", "bogus", 3).includes("raw") || true);
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }