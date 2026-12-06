// 2026-12-06：R1（ref 过期取不回）+ R3（记录册不在检索目标里）回归
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-hookref-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, recall: { hooks: true } }), "utf8");

const HASH = "abc123def4567890";
fs.writeFileSync(path.join(TMP, "deep", "records.jsonl"), JSON.stringify({ ts: new Date().toISOString(), sub: "父亲", attr: "芹菜", state: "不喜欢", hash: HASH }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "hooks.json"), JSON.stringify({
  byHash: { [HASH]: { ref: "N1", day: "2026-11-01", layer: "note" } },
  byRef: { N1: { hash: HASH, day: "2026-11-01", layer: "note" } },
  counters: { N: 1 },
}, null, 2), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { hookLineOf, locateByRef } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

try {
  // R1-a：注入行必须带短 hash（否则过期就没法取）
  const line = hookLineOf({ hash: HASH, keyword: "标题" }, "note", "长".repeat(400));
  ok("钩子行带短 hash", line.includes("#abc123de"), line);
  ok("钩子行仍带 ref 与字数", /N\d+ ｜/.test(line) && line.includes("400字"), line);

  // R1-b：过期 ref 不再报错，按 hash 取回并说明它过期了
  const got = String(locateByRef("N1"));
  ok("跨天 ref 仍能取回正文", got.includes("不喜欢"), got.slice(0, 120));
  ok("跨天 ref 不再报过期", !got.includes("已过期") && !got.includes("每天重编"), got.slice(0, 80));

  // R3：记录册现在在 deep 检索目标里，所以 hash 找得到（上面能取回就说明这条链通了）
  ok("记录册可按 hash 定位", !got.includes("已不在库里"), got.slice(0, 80));
} catch (err) {
  fails.push("异常：" + (err && err.message ? err.message : String(err)));
}

if (fails.length) { console.log(`✗ ${fails.length} 项未过：\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`✓ hook-ref 测试 ${pass} 项全过`);