// 2026-11-27：压缩摘要只留对话，工具过程丢掉、末尾统一记一行
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-sumtools-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { summaryInputOf, summaryToolsLineOf } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
const turns = [
  { ts: "2026-11-27T10:00:00+08:00", user: "看下这个插件", assistant: "好，我去查", tools: ["run_code", "memory_search"] },
  { ts: "2026-11-27T10:01:00+08:00", user: "再查一下", assistant: "查到了", tools: ["memory_search", "read"] },
  { ts: "2026-11-27T10:02:00+08:00", user: "谢谢", assistant: "不客气" },
];
try {
  const lines = summaryInputOf(turns, 8000);
  const joined = lines.join("\n");
  ok("对话内容在", joined.includes("看下这个插件") && joined.includes("查到了"));
  ok("行内不再逐轮列工具", !/用过：/.test(joined), joined.slice(0, 120));
  ok("行内不含工具名", !/memory_search|run_code/.test(joined), joined.slice(0, 160));
  const tl = summaryToolsLineOf(turns);
  ok("工具统一记一行", /^工具记录：这段用过 /.test(tl), tl);
  ok("工具去重", (tl.match(/memory_search/g) || []).length === 1, tl);
  ok("工具行含 run_code 与 read", tl.includes("run_code") && tl.includes("read"), tl);
  ok("明确说了细节已丢", tl.includes("细节已丢"), tl);
  const many = [{ tools: Array.from({ length: 20 }, (_, i) => "tool" + i) }];
  const tl2 = summaryToolsLineOf(many);
  ok("超过 12 个时截断并报总数", tl2.includes("等 20 个"), tl2);
  ok("没有工具时不生成行", summaryToolsLineOf([{ tools: [] }]) === "");
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }