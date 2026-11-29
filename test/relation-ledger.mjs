// 2026-11-25：关系往来——主册摘要 + 副册明细（只追加、带出处、摘要可能失真）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-ledger-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, locateMemory, searchMemory, ledgerRelOf } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

const readLedger = (rel) => {
  const p = path.join(TMP, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
};
const rowsOf = (text) => text.split(/\r?\n/).filter((x) => x.startsWith("- "));

try {
  const longExcerpt = "这是一封很长的邮件摘要".repeat(20);
  const out1 = writeMemory({
    layer: "note",
    text: "往来测试一",
    interactions: [
      { who: "霜霜", what: "我给她发了结婚请柬邮件", result: "等她回复", promise: "周末前确认", excerpt: "请柬已发，问她能不能来当伴娘", source: "邮件 关于婚礼的那封 2026-11-25" },
      { who: "霜霜", what: "对方回信说会来", result: "答应了", excerpt: longExcerpt, points: ["改期到下月", "要西装尺码", "先确认排班", "第四条应被截断", "第五条也应被截断"], source: "session=abc123#42" },
    ],
  });
  ok("写入回执里有往来记录", /往来已记 2 条/.test(out1), out1.slice(0, 80));

  const rel = ledgerRelOf("霜霜");
  const text1 = readLedger(rel);
  ok("副册文件已建", text1.length > 0, rel);
  ok("副册文件路径正确", rel === path.join("behavior", "cold", "relation-霜霜.md"), rel);
  ok("文件头写明摘要可能失真", text1.includes("摘要为转述，可能失真"));
  ok("文件头写明只追加", text1.includes("只追加"));

  const lines1 = rowsOf(text1);
  ok("副册写了两行", lines1.length === 2, String(lines1.length));
  ok("行里有时间", /^- 20\d\d-\d\d-\d\d \d\d:\d\d/.test(lines1[0]), lines1[0]?.slice(0, 40));
  ok("行里有对方名字和事", lines1[0].includes("霜霜") && lines1[0].includes("请柬"));
  ok("行尾有出处", lines1[0].includes("〔出处：邮件 关于婚礼的那封 2026-11-25〕"));
  ok("第二条出处分址式", lines1[1].includes("〔出处：session=abc123#42〕"));
  ok("超长摘要被截断", lines1[1].includes("…（原文未存）"));
  const excerptPart = lines1[1].slice(lines1[1].lastIndexOf("｜") + 1);
  const excerptCore = excerptPart.split("；")[0].replace("…（原文未存）", "").trim();
  ok("摘要正文不超过 200 字（不含「原文未存」标记）", excerptCore.length > 0 && excerptCore.length <= 200, String(excerptCore.length));
  ok("要点最多 3 条（超出被截断）", (lines1[1].match(/第[四五]条应被截断/g) || []).length === 0 && lines1[1].includes("先确认排班"));
  ok("要点跟在摘要后面（；分隔）", /…（原文未存）；改期到下月；要西装尺码；先确认排班/.test(lines1[1]), lines1[1].slice(-120));

  // 主册
  const relRows = fs.readFileSync(path.join(TMP, "behavior", "relations.jsonl"), "utf8").trim().split(/\r?\n/).map((x) => JSON.parse(x));
  const main1 = relRows.find((r) => r.keyword === "霜霜");
  ok("主册建了条目", Boolean(main1));
  ok("主册带 ledger 指针", main1.ledger === rel, String(main1?.ledger));
  ok("主册 count=2", Number(main1.count) === 2, String(main1?.count));
  ok("主册有 lastAt", Boolean(main1.lastAt));
  ok("主册有 lastExcerpt", String(main1.lastExcerpt || "").length > 0);
  ok("主册 source 写明自动汇总", String(main1.source || "").includes("自动汇总自"), String(main1?.source));
  ok("主册 source 带首条出处", String(main1.source || "").includes("邮件 关于婚礼的那封"));

  // 再写一次：只追加、count 累加
  writeMemory({ layer: "note", text: "往来测试二", interactions: [{ who: "霜霜", what: "对方确认周六到", result: "定了" }] });
  const text2 = readLedger(rel);
  ok("第二次写入后副册变三行", rowsOf(text2).length === 3, String(rowsOf(text2).length));
  ok("旧行没被覆盖", text2.includes("请柬"));
  const relRows2 = fs.readFileSync(path.join(TMP, "behavior", "relations.jsonl"), "utf8").trim().split(/\r?\n/).map((x) => JSON.parse(x));
  const main2 = relRows2.find((r) => r.keyword === "霜霜");
  ok("主册 count 累加到 3", Number(main2.count) === 3, String(main2?.count));
  ok("没给 source 时记「未记」", rowsOf(text2)[2].includes("〔出处：未记〕"), rowsOf(text2)[2]);
  ok("没给 excerpt 时不报错（占位 -）", /\｜ - 〔出处/.test(rowsOf(text2)[2]), rowsOf(text2)[2]);

  // slug：含空格/斜杠的名字
  const slugRel = ledgerRelOf("霜 霜/姐");
  ok("slug 处理空格与斜杠", slugRel === path.join("behavior", "cold", "relation-霜-霜-姐.md"), slugRel);

  // 读取侧：locate / search 附最近往来
  const loc = String(locateMemory({ keyword: "霜霜" }));
  ok("locate 命中时附最近往来", loc.includes("最近往来"));
  ok("locate 里的往来带出处", loc.includes("〔出处："));
  ok("注入只报要点条数（另有 3 个要点）", loc.includes("（另有 3 个要点）"), loc.slice(0, 300));
  ok("注入不展开要点原文", !loc.includes("改期到下月"), loc.slice(0, 300));
  const src = String(searchMemory("霜霜", "behavior"));
  ok("search 命中时附最近往来", src.includes("最近往来"));

  // 无 ledger 的条目不附
  fs.appendFileSync(path.join(TMP, "behavior", "relations.jsonl"), JSON.stringify({ kind: "relation", keyword: "房东", meaning: "房东姓王", ts: "2026-10-01T00:00:00.000Z" }) + "\n", "utf8");
  const loc2 = String(locateMemory({ keyword: "房东" }));
  ok("没有 ledger 的条目不附往来", !loc2.includes("最近往来"), loc2.slice(0, 80));
} catch (e) {
  fails.push("抛异常：" + (e && e.message ? e.message : String(e)));
}

if (fails.length) {
  console.error("✗ relation-ledger: " + pass + " 通过，" + fails.length + " 失败");
  for (const f of fails) console.error("  - " + f);
  process.exit(1);
}
console.log("✓ relation-ledger: " + pass + " 项全部通过");