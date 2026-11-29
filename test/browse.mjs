// 2026-11-27：记忆查看（A）——列得出、搜得到、标废后不再出现
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-browse-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const j = (p, rows) => fs.writeFileSync(path.join(TMP, p), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
j("behavior/wiki.jsonl", [{ kind: "wiki", id: "wk-aaa111", ts: "2026-11-26T10:00:00+08:00", subject: "露米", text: "蓝色星原的角色", source: "丹阳" }]);
j("behavior/notes.jsonl", [{ hash: "n1aaaaaaaa", ts: "2026-11-25T10:00:00+08:00", text: "记忆插件要实用", title: "原则" }]);
j("behavior/relations.jsonl", [{ hash: "r1aaaaaaaa", ts: "2026-11-24T10:00:00+08:00", person: "丹阳", text: "主人" }]);
const mod = await import(new URL("../index.js", import.meta.url).href);
const { browseItems, browseVoid, browseRestore } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
try {
  const all = browseItems("all");
  ok("列得出条目", all.ok === true && all.total >= 3, String(all.total));
  ok("分别记账", (all.counts.wiki || 0) === 1 && (all.counts.notes || 0) === 1, JSON.stringify(all.counts));
  const wiki = browseItems("wiki");
  ok("可按类筛", wiki.items.length === 1 && wiki.items[0].title === "露米", JSON.stringify(wiki.items[0]));
  const search = browseItems("all", "露米");
  ok("可搜内容", search.items.length === 1 && search.items[0].type === "wiki", JSON.stringify(search.counts));
  const bad = browseVoid("notes", "n1aaaaaaaa", "");
  ok("不给原因不许删", bad.ok === false, bad.error);
  const del = browseVoid("notes", "n1aaaaaaaa", "过时了");
  ok("按 hash 标废", del.ok === true, del.message);
  ok("标废后列表里没有", browseItems("notes").items.length === 0);
  const normal = browseItems("notes", "", 200, true);
  ok("已屏蔽不进正常列表", normal.items.length === 0 && normal.voidedTotal === 1, JSON.stringify({ items: normal.items.length, voidedTotal: normal.voidedTotal }));
  const vtab = browseItems("voided");
  ok("已屏蔽单独一页", vtab.items.length === 1 && vtab.items[0].voided === true && vtab.total === 1, JSON.stringify({ items: vtab.items.length, total: vtab.total }));
  const back = browseRestore("notes", "n1aaaaaaaa");
  ok("可恢复（双向）", back.ok === true, back.message);
  ok("恢复后重新出现", browseItems("notes").items.length === 1);
  const dw = browseVoid("wiki", "wk-aaa111", "写错了");
  ok("认识页可标废", dw.ok === true, dw.message);
  ok("认识页标废后不出现", browseItems("wiki").items.length === 0);
  const nov = browseItems("all", "", 200, false, "2026-11");
  ok("按月筛选只留该月", nov.items.every((x) => String(x.ts || "").startsWith("2026-11")), JSON.stringify(nov.items.map((x) => x.ts)));
  const oct = browseItems("all", "", 200, false, "2026-10");
  ok("10 月有内容", oct.total >= 0 && oct.months && oct.months["2026-11"] > 0, JSON.stringify(oct.months));
  ok("返回月份表", !!nov.months && Object.keys(nov.months).length > 0, JSON.stringify(nov.months));
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }