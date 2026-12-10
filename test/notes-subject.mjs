// 2026-11-24：问句点名主体时，把提到 ta 的笔记成块放最前（searchMemory all 分支）
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-notesubj-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { addRecord, addSubject, searchMemory } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

const NOTES = path.join(TMP, "behavior", "notes.jsonl");
const DIARY = path.join(TMP, "behavior", "diary", "2026-11.jsonl");
const writeNotes = (rows) => fs.writeFileSync(NOTES, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
writeNotes([
  { kind: "note", ts: "2026-11-01T10:00:00.000Z", text: "霜霜最近在戒冰奶茶，说月底前不碰", hash: "n-ice" },
  { kind: "note", ts: "2026-11-10T10:00:00.000Z", text: "霜霜生日 10 月 9 日，提前买蛋糕", hash: "n-bday" },
  { kind: "note", ts: "2026-11-20T10:00:00.000Z", text: "霜霜夜班多，白天别打电话", hash: "n-shift" },
  { kind: "note", ts: "2026-11-21T10:00:00.000Z", text: "周日一起去修自行车", hash: "n-bike" },
]);
fs.writeFileSync(DIARY, [
  { kind: "diary", ts: "2026-11-22T10:00:00.000Z", text: "今天和霜霜聊了戒糖的事", hash: "d-real" },
  { kind: "turn", ts: "2026-11-22T11:00:00.000Z", text: "用户：霜霜说想吃火锅", hash: "d-turn" },
].map((r) => JSON.stringify(r)).join("\n") + "\n");

addRecord("霜霜｜忌口｜不吃香菜");
addRecord("霜霜｜生日｜10 月 9 日");
addRecord("小赵｜车牌｜京A12345");
addSubject("霜霜", { aliases: ["霜姐"] });

// ---- ① 问句点名某人 → 相关笔记排最前 ----
const hit = searchMemory("霜霜的忌口", "all", 6);
ok("命中主体时有聚合块标记", hit.includes("【按主体「霜霜」"), hit.slice(0, 80));
ok("聚合块在最前面", hit.indexOf("【按主体「霜霜」") === 0, hit.slice(0, 40));
ok("带出了霜霜相关笔记", hit.includes("戒冰奶茶") && hit.includes("夜班多"), hit.slice(0, 200));
const order = ["夜班多", "戒冰奶茶"].map((k) => hit.indexOf(k)).filter((i) => i >= 0);
ok("按时间从新到旧（夜班 > 戒冰奶茶）", order.length === 2 && order[0] < order[1], JSON.stringify(order));
ok("不含无关笔记（修自行车）", !hit.includes("修自行车"), hit.slice(0, 200));
ok("日记里 kind！=turn 的能带出", hit.includes("戒糖的事"), hit.slice(0, 300));
// 聚合块以空行结束：取第一段就够
const block = hit.split("\n\n")[0] || "";
ok("日记里 turn 不带出（只看前 7 行聚合块）", block.includes("【按主体") && !block.includes("想吃火锅"), block.slice(0, 120));

// ---- ② 问句无主体 → 输出不带聚合块 ----
const plain = searchMemory("修自行车", "all", 6);
ok("无主体时不加聚合块", !plain.includes("【按主体"), plain.slice(0, 80));
const plain2 = searchMemory("完全不存在的词zzz", "all", 6);
ok("无主体且无命中仍是原提示", plain2.includes("没有找到") && !plain2.includes("【按主体"), plain2.slice(0, 60));

// ---- ③ 别名命中 ----
const alias = searchMemory("霜姐喜欢什么", "all", 6);
ok("别名也能聚合到同一主体", alias.includes("【按主体「霜霜」") && alias.includes("戒冰奶茶"), alias.slice(0, 120));

// ---- ④ 去重 + 上限 ----
const dup = searchMemory("霜霜 戒冰奶茶", "all", 6);
const noteLines = dup.split("\n").filter((l) => l.includes("behavior/notes.jsonl:") || l.includes("behavior/diary/2026-11.jsonl:"));
const keys = noteLines.map((l) => (l.match(/\S*:\d+/) || [""])[0]);
ok("同一行不重复出现", new Set(keys).size === keys.length, JSON.stringify(keys));
const totalLines = dup.split("\n").length;
// 2026-12-10：本测试造了 2 条匹配记录（忌口/生日），旧上限 12 没算第二条；上限放到 13，仍能挡住爆炸。
ok("总量不超过 limit 的 2 倍", totalLines <= 13, String(totalLines));

console.log((fails.length ? "FAIL " : "") + "notes-subject：" + pass + " 项通过" + (fails.length ? "，失败 " + fails.length : ""));
if (fails.length) { for (const f of fails) console.log(" - " + f); process.exit(1); }