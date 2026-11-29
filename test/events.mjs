// 2026-11-26：事件册——主题历程（主册摘要 + 副册时间线，只追加、带出处）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-events-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, eventRelOf, locateMemory } = mod;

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
const rowsOf = (t) => t.split(/\r?\n/).filter((x) => x.startsWith("- "));

try {
  const out1 = writeMemory({
    layer: "note",
    text: "事件册测试一",
    events: [
      { topic: "大肥鱼", what: "B站开始出现大量二创", tag: "背景", excerpt: "10 月起二创激增", source: "B站榜单 2026-10" },
      { topic: "大肥鱼", what: "古风大肥鱼单条破百万", tag: "进展", source: "BV16VxM6dEeb 2026-10-29" },
    ],
  });
  ok("回执里有事件记录", /事件已记 2 条/.test(out1), out1.slice(0, 120));
  const rel = eventRelOf("大肥鱼");
  ok("副册路径在 cold 下且带前缀", /behavior[\\/]cold[\\/]event-/.test(rel), rel);
  const ledger = readLedger(rel);
  ok("副册头部说明有主题名", ledger.includes("大肥鱼 的历程"));
  ok("副册写明只追加", ledger.includes("只追加"));
  const rows = rowsOf(ledger);
  ok("两行时间线", rows.length === 2, String(rows.length));
  ok("行内有标签", rows[0].includes("｜ 背景 ｜") || rows[0].includes("｜ 进展 ｜"), rows[0]);
  ok("行内带出处", rows[0].includes("〔出处："), rows[0].slice(-40));
  ok("缺出处时写未记", rows.every((r) => !/〔出处：]/.test(r)));

  // 第二个主题
  writeMemory({ layer: "note", text: "事件册测试二", events: [{ topic: "千问", what: "官方认领二创形象大小姐", tag: "转折", source: "小黑盒 197807377" }] });
  const rel2 = eventRelOf("千问");
  ok("第二个主题单独一副册", rel2 !== rel && fs.existsSync(path.join(TMP, rel2)), rel2);

  // 再追加同一主题：只追加不改旧行
  const before = rowsOf(readLedger(rel)).length;
  writeMemory({ layer: "note", text: "事件册测试三", events: [{ topic: "大肥鱼", what: "播放量复核 317.5 万", tag: "进展", source: "B站接口 2026-11-25" }] });
  const after = rowsOf(readLedger(rel)).length;
  ok("追加不覆盖", after === before + 1, before + "→" + after);
  ok("旧行还在", readLedger(rel).includes("古风大肥鱼单条破百万"));

  // 主册
  const main = fs.readFileSync(path.join(TMP, "behavior", "events.jsonl"), "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const big = main.find((r) => r.keyword === "大肥鱼");
  ok("主册有该主题", !!big);
  ok("主册 count 累加", big && Number(big.count) === 3, String(big && big.count));
  ok("主册有 ledger 指针", big && String(big.ledger).includes("event-"));
  ok("主册 kind=event", big && big.kind === "event");
  ok("主册摘要来自首条", big && String(big.meaning).includes("二创"), String(big && big.meaning));

  // 检索能搜到（events.jsonl 在 behavior 层）
  const hit = String(searchMemory("大肥鱼", "behavior", 5) || "");
  ok("检索能命中事件主册", hit.includes("大肥鱼"), hit.slice(0, 60));

  // 2026-11-27：事件命中时标签是「最近进展」，不是关系册的「最近往来」
  const main2 = fs.readFileSync(path.join(TMP, "behavior", "events.jsonl"), "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
  const ev = main2.find((r) => r.kind === "event");
  const loc = String(locateMemory({ hash: String(ev.hash || "").slice(0, 8) }) || "");
  ok("事件命中标「最近进展」", loc.includes("最近进展"), loc.slice(0, 100));
  ok("事件不再用「最近往来」", !loc.includes("最近往来"), loc.slice(0, 100));

  // 空/坏数据不炸
  const bad = writeMemory({ layer: "note", text: "事件册测试四", events: [{ topic: "", what: "没有主题" }, { topic: "空内容" }] });
  ok("坏数据不报错", typeof bad === "string", bad.slice(0, 60));
} catch (e) {
  fails.push("异常：" + (e && e.message));
}

console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) {
  for (const f of fails) console.log("  ✗ " + f);
  process.exitCode = 1;
}
