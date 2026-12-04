// 2026-12-04：记录册自动抽取——从一轮对话里抽「主词｜属性｜状态」，并带上出处。
// 隔离在临时 DSH_MEMORY_DIR，不碰真实记忆。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mem-autorec-"));
process.env.DSH_MEMORY_DIR = TMP;

const mod = await import(new URL("../index.js", import.meta.url).href);
const { autoRecordFromTurn } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); }

const recFile = path.join(TMP, "deep", "records.jsonl");
fs.mkdirSync(path.dirname(recFile), { recursive: true });
fs.writeFileSync(recFile, JSON.stringify({ kind: "record", ts: new Date().toISOString(), sub: "高姐", attr: "身份", state: "同事", hash: "seed0001" }) + "\n", "utf8");
// 主词两个来源：关系册（relations.jsonl 的 keyword）+ 记录册主词表
const relFile = path.join(TMP, "behavior", "relations.jsonl");
fs.mkdirSync(path.dirname(relFile), { recursive: true });
fs.writeFileSync(relFile, JSON.stringify({ keyword: "霜霜", meaning: "室友", aliases: [] }) + "\n", "utf8");
const subFile = path.join(TMP, "deep", "record-subjects.jsonl");
fs.writeFileSync(subFile, JSON.stringify({ kind: "subject", sub: "高姐", enabled: true }) + "\n", "utf8");

await autoRecordFromTurn({
  session: "s-test",
  ts: new Date().toISOString(),
  where: "s-test#3-4",
  user: "高姐爱吃话梅，麻辣烫她吃不吃辣",
  assistant: "话梅的话她肯定喜欢。",
});

const rows = fs.readFileSync(recFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const hit = rows.find((r) => r.sub === "高姐" && r.attr === "饮食");
ok("抽出一条饮食记录", Boolean(hit), rows.map((r) => r.attr).join(","));
ok("状态里有话梅", hit && String(hit.state).includes("话梅"), hit && hit.state);
ok("带出处 where", hit && String(hit.where || "") === "s-test#3-4", hit && hit.where);
ok("带来源标记", hit && String(hit.source || "").includes("自动抽取"), hit && hit.source);

// 关系册里的名字也能当主词（dueEntities 的第二个来源）
await autoRecordFromTurn({ session: "s-test", ts: new Date().toISOString(), where: "s-test#7-8", user: "霜霜爱吃酸的，话梅那种", assistant: "她确实爱酸口。" });
const rows2 = fs.readFileSync(recFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
ok("关系册人名当主词能抽", rows2.some((r) => r.sub === "霜霜" && r.attr === "饮食"), rows2.map((r) => r.sub + "/" + r.attr).join(","));

// 同一句再跑一次不该重复写
const before = fs.readFileSync(recFile, "utf8").trim().split("\n").filter(Boolean).length;
await autoRecordFromTurn({ session: "s-test", ts: new Date().toISOString(), where: "s-test#3-4", user: "高姐爱吃话梅，麻辣烫她吃不吃辣", assistant: "话梅的话她肯定喜欢。" });
const after = fs.readFileSync(recFile, "utf8").trim().split("\n").filter(Boolean).length;
ok("重复内容不重写", after === before, before + "->" + after);

if (fails.length) { console.log(`❌ auto-record：${fails.length} 项失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✅ auto-record：${pass} 项全过`);