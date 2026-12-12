// 2026-12-11：同槽冲突提示（改/取代/保留）+ 笔记小纸条原地改/真删
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-conflict-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, hardDeleteNote } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));
const rowsOf = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const relFile = path.join(TMP, "behavior", "relations.jsonl");
const noteFile = path.join(TMP, "behavior", "notes.jsonl");
const supFile = path.join(TMP, "deep", "superseded.jsonl");

const r1 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "旧值A", source: "测试" });
ok("首次写入", /已写入/.test(r1), r1);
const oldHash = rowsOf(relFile)[0].hash;

const r2 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值B", source: "测试" });
ok("值不同先提示冲突", /同槽冲突/.test(r2), r2);
ok("冲突时旧值没被改", rowsOf(relFile)[0].meaning === "旧值A");
ok("提示带旧 hash", r2.includes(oldHash.slice(0, 8)), r2);

const r3 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值B", conflict: "保留" });
ok("保留：不写", /未写入/.test(r3), r3);
ok("保留：旧值还在", rowsOf(relFile)[0].meaning === "旧值A");

const r4 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值B", conflict: "取代" });
ok("取代：写入", /已更新/.test(r4), r4);
ok("取代：新值生效", rowsOf(relFile)[0].meaning === "新值B");
ok("取代：supersedes 记了旧 hash", JSON.stringify(rowsOf(relFile)[0].supersedes || []).includes(oldHash));
ok("取代：旧条进 superseded 留档", rowsOf(supFile).some((x) => x.meaning === "旧值A" && x.supersededBy));

const r5 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值C", conflict: "改" });
ok("改：写入", /已更新/.test(r5), r5);
ok("改：不留 supersedes", !rowsOf(relFile)[0].supersedes);
ok("改：不再新增留档", rowsOf(supFile).length === 1);


// 2026-12-11（小狐狸审计修）：改回旧值不能把自己写进 supersedes，否则当前值会"被自己取代"
const back = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "旧值A", conflict: "取代" });
const backRow = rowsOf(relFile)[0];
ok("改回旧值：写入", /已更新/.test(back), back);
ok("改回旧值：supersedes 不含自己", !(backRow.supersedes || []).includes(backRow.hash), JSON.stringify(backRow.supersedes));

// 2026-12-12：双时间轴——invalidFrom 记「从哪天起不算数」，changeKind 记变更类型
const r6 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值D", conflict: "取代", invalidFrom: "2026-12-01", changeKind: "推迟" });
ok("取代：带 invalidFrom 写入", /已更新/.test(r6), r6);
const cur6 = rowsOf(relFile).find((x) => x.meaning === "新值D");
ok("invalidFrom 落在新条", Date.parse(cur6?.invalidFrom) === new Date(2026, 11, 1).getTime(), JSON.stringify(cur6?.invalidFrom));
ok("changeKind 落在新条", cur6?.changeKind === "推迟", String(cur6?.changeKind));
ok("留档记失效时间", rowsOf(supFile).some((x) => x.meaning === "旧值A" && Date.parse(x.invalidFrom) === new Date(2026, 11, 1).getTime() && x.invalidFromDefaulted === false));

writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值E", conflict: "取代" });
ok("不传 invalidFrom：留档按登记日并标 defaulted", rowsOf(supFile).some((x) => x.meaning === "新值D" && x.invalidFromDefaulted === true && x.invalidFrom === x.supersededAt));

const bad1 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值F", conflict: "取代", invalidFrom: "上周三" });
ok("invalidFrom 乱写被拒", /不是合法日期/.test(bad1), bad1);
const bad2 = writeMemory({ layer: "relation", keyword: "测试槽", meaning: "新值G", conflict: "取代", changeKind: "改一下" });
ok("changeKind 乱写被拒", /只收/.test(bad2), bad2);

// 带 hash 参数不能绕过同槽冲突
writeMemory({ layer: "relation", keyword: "绕过测试", meaning: "A" });
const bypass = writeMemory({ layer: "relation", keyword: "绕过测试", meaning: "B", hash: "deadbeef" });
ok("带 hash 也不能绕过冲突", /同槽冲突/.test(bypass), bypass);

// 数字类：1.5万 与 15万 不能被判成同值
writeMemory({ layer: "relation", keyword: "数字槽", meaning: "1.5万" });
const num = writeMemory({ layer: "relation", keyword: "数字槽", meaning: "15万" });
ok("1.5万 vs 15万 算冲突", /同槽冲突/.test(num), num);

// 冲突拒写时，records 副册不能先落盘
const recFile = path.join(TMP, "deep", "records.jsonl");
const recBefore = rowsOf(recFile).length;
writeMemory({ layer: "relation", keyword: "数字槽", meaning: "15万", records: [{ sub: "测试主词", attr: "测试副词", state: "不该落" }] });
ok("冲突拒写时 records 不落", rowsOf(recFile).length === recBefore, String(rowsOf(recFile).length));

const n1 = writeMemory({ layer: "note", text: "临时说明A：凭证在 private 目录", tags: ["工具/插件"] });
ok("笔记写入", /已写入笔记/.test(n1), n1);
const noteHash = (n1.match(/hash ([0-9a-f]{8})/) || [])[1];
ok("拿到笔记 hash", !!noteHash, n1);

const n2 = writeMemory({ layer: "note", hash: noteHash, text: "临时说明B：凭证在 private 目录（已改）" });
ok("笔记原地改", /已修改笔记/.test(n2), n2);
ok("笔记只有一条", rowsOf(noteFile).length === 1);
ok("笔记内容已变", rowsOf(noteFile)[0].text.includes("已改"));

const d1 = hardDeleteNote(noteHash);
ok("笔记真删", /已删除/.test(d1), d1);
ok("笔记文件为空", rowsOf(noteFile).length === 0);
const arch = fs.readdirSync(path.join(TMP, "behavior", "archive")).filter((f) => f.includes("deleted-notes"));
ok("删除有归档", arch.length > 0);

if (fails.length) {
  console.log("通过 " + pass + " 项，失败 " + fails.length + " 项");
  for (const x of fails) console.log("  ✗ " + x);
  process.exit(1);
}
console.log("通过 " + pass + " 项，失败 0 项");
console.log("全部通过");
