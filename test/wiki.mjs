// 2026-11-26：wiki 式认识页——按主体成页、每句带出处、进检索
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-wiki-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, wikiPagesOf, wikiSlugOf, searchMemory } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
try {
  const out1 = writeMemory({ layer: "note", text: "wiki 测试一", wiki: [{ subject: "霜霜", text: "在小酒窝调酒，爱加桂花", source: "2026-10-23 对话" }] });
  ok("回执里有认识页", /认识页已写 1 条/.test(out1), out1.slice(0, 80));
  const pages = wikiPagesOf("霜霜");
  ok("jsonl 里有条目", pages.length === 1 && pages[0].text.includes("桂花"), JSON.stringify(pages).slice(0, 100));
  ok("带出处", pages[0].source === "2026-10-23 对话");
  const file = path.join(TMP, "behavior", "wiki", wikiSlugOf("霜霜") + ".md");
  const md = fs.readFileSync(file, "utf8");
  ok("md 页有标题", md.startsWith("# 霜霜") || md.includes("# 霜霜"));
  ok("md 行带出处", md.includes("〔出处：2026-10-23 对话〕"));
  writeMemory({ layer: "note", text: "wiki 测试二", wiki: [{ subject: "霜霜", text: "借了我一百二交水电，说月底还", source: "2026-09-18" }] });
  ok("同主体追加到同一页", wikiPagesOf("霜霜").length === 2);
  ok("md 追加不覆盖", fs.readFileSync(file, "utf8").includes("桂花") && fs.readFileSync(file, "utf8").includes("一百二"));
  writeMemory({ layer: "note", text: "wiki 测试三", wiki: [{ subject: "汤团", text: "九斤二，米朵让控制零食", source: "2026-11-16 称重" }] });
  ok("不同主体分页", wikiSlugOf("汤团") !== wikiSlugOf("霜霜") && wikiPagesOf("汤团").length === 1);
  const hit = String(searchMemory("桂花", "behavior", 5) || "");
  ok("检索能命中认识页", hit.includes("桂花"), hit.slice(0, 80));
  writeMemory({ layer: "note", text: "wiki 日期开头", wiki: [{ subject: "露米", text: "2026-11-26 开服；露米登场", source: "测试" }] });
  const lumiFile = path.join(TMP, "behavior", "wiki", wikiSlugOf("露米") + ".md");
  const lumiMd = fs.readFileSync(lumiFile, "utf8");
  ok("正文自带日期时不重复加日期", !/\d{4}-\d{2}-\d{2} \d{4}-\d{2}-\d{2}/.test(lumiMd), lumiMd.slice(0, 120));
  const bad = writeMemory({ layer: "note", text: "wiki 坏数据", wiki: [{ subject: "", text: "空主体" }, { subject: "只有主体" }] });
  ok("坏数据不炸", typeof bad === "string", bad.slice(0, 60));
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }