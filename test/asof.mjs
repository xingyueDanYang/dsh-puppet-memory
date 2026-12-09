// 0.62（2026-12-08）：asOf 硬截断——按那一刻检索时，后来的记录必须被丢掉（不是降权）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-asof-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
const J = (o) => JSON.stringify(o);
fs.writeFileSync(
  path.join(TMP, "config.json"),
  J({ enabled: true, inject: { maxChars: 3000, mode: "first-step" }, search: {}, brief: { enabled: false } }),
);
fs.writeFileSync(
  path.join(TMP, "behavior", "notes.jsonl"),
  [
    J({ kind: "note", hash: "cafe000000000001", text: "截断方案：先把时间窗做成硬截断", ts: "2026-12-01T10:00:00.000Z" }),
    J({ kind: "note", hash: "cafe000000000002", text: "截断方案改了口径：降权不算，必须直接丢", ts: "2026-12-06T10:00:00.000Z" }),
    J({ kind: "note", hash: "cafe000000000003", text: "截断方案后来又推翻：改成 asOf 参数", ts: "2026-12-10T10:00:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a000", text: "无关条目 0：今天吃了白米饭", ts: "2026-12-08T09:00:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a010", text: "无关条目 1：今天吃了白米饭", ts: "2026-12-07T09:01:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a020", text: "无关条目 2：今天吃了白米饭", ts: "2026-12-08T09:02:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a030", text: "无关条目 3：今天吃了白米饭", ts: "2026-12-07T09:03:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a040", text: "无关条目 4：今天吃了白米饭", ts: "2026-12-08T09:04:00.000Z" }),
    J({ kind: "note", hash: "cafe00000000a050", text: "无关条目 5：今天吃了白米饭", ts: "2026-12-07T09:05:00.000Z" }),
  ].join("\n") + "\n",
);

const { searchMemory } = await import(new URL("../index.js", import.meta.url).href);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  // ---- 基线：不加时间窗，三条都该能找到 ----
  const all = await Promise.resolve(searchMemory("截断方案", { limit: 10 }));
  const nAll = (all.match(/截断方案/g) || []).length;
  ok("基线能命中 3 条", nAll >= 3, `命中 ${nAll}`);

  // ---- asOf 2026-12-03：只该剩 12-01 那条 ----
  const asOf = await Promise.resolve(searchMemory("截断方案", { limit: 10, asOf: "2026-12-03" }));
  ok("asOf 保留 12-01 那条", asOf.includes("先把时间窗做成硬截断"), asOf.slice(0, 120));
  ok("asOf 丢掉 12-06 那条（当时还没说）", !asOf.includes("降权不算"), asOf.slice(0, 200));
  ok("asOf 丢掉 12-10 那条（今后才发生的）", !asOf.includes("改成 asOf 参数"), asOf.slice(0, 200));
  ok("asOf 报出挡掉几条", /时间窗挡掉 \d+ 条/.test(asOf), asOf.slice(-120));
  ok("asOf 说明里用 asOf 这个名字", asOf.includes("晚于 asOf"), asOf.slice(-120));
  // 0.63.0：挡掉数只数「本来会命中」的——12-07/12-08 有 6 条无关记录，不能算进去
  ok("挡掉数只算会命中的（=2，不是 8）", /时间窗挡掉 2 条/.test(asOf), asOf.slice(-140));

  // ---- until 的老口径仍然有效 ----
  const until = await Promise.resolve(searchMemory("截断方案", { limit: 10, until: "2026-12-03" }));
  ok("until 与 asOf 等价截断", !until.includes("改成 asOf 参数") && until.includes("先把时间窗做成硬截断"));
  ok("until 的说明里用 until 这个名字", until.includes("晚于 until"), until.slice(-120));

  // ---- asOf 与 since 一起用：窗口两端都硬 ----
  const both = await Promise.resolve(searchMemory("截断方案", { limit: 10, since: "2026-12-02", asOf: "2026-12-03" }));
  ok("since+asOf 空窗时给「没找到」", both.includes("没有找到") || both.includes("时间窗挡掉"), both.slice(0, 120));

  // ---- 非法日期要明确报错，不猜 ----
  const bad = await Promise.resolve(searchMemory("截断方案", { limit: 10, asOf: "不是日期" }));
  ok("非法 asOf 明确报错", bad.includes("asOf 不是合法日期"), bad.slice(0, 120));
} catch (err) {
  fails.push("抛异常：" + (err && err.message ? err.message : String(err)));
}

console.log(`asof: ${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
