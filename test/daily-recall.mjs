// 随机回忆（dailyRecall）：只收 auto-summary 和「不带工具」的纯对话轮；一天 perDay 条；抽过不再抽。
// 用临时 DSH_MEMORY_DIR，不碰真实记忆。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-dailyrecall-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, backup: { enabled: false } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { buildDailyRecall, commitDailyRecall } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") { if (cond) pass++; else fails.push(name + (extra ? `（${extra}）` : "")); }

const now = new Date();
const mk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const month = mk(now);
const old = new Date(now.getTime() - 10 * 86400000).toISOString();
const fresh = new Date(now.getTime() - 1 * 86400000).toISOString();
const diary = path.join(TMP, "behavior", "diary", month + ".jsonl");
const rows = [
  { kind: "auto-summary", ts: old, hash: "h-sum-1", text: "自动摘要：" + "整理素材与目录归档，参考文件移到参考目录，索引文件同步更新".repeat(2) },
  { kind: "turn", ts: old, hash: "h-turn-1", user: "这个拼装到时候整合进提词器里，免得各自处理", assistant: "我明白整合进提词器的意思了：提炼结果只保留一份，下次直接取用，不用重新检索全部内容。" },
  { kind: "turn", ts: old, hash: "h-turn-tools", tools: ["bash"], user: "跑一下测试", assistant: "好的。" },
  { kind: "turn", ts: fresh, hash: "h-turn-fresh", user: "昨天说的那个事情怎么样了", assistant: "已经做完了，回执在日志里。" },
];
fs.writeFileSync(diary, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const store = path.join(TMP, "deep", "daily-recall.jsonl");
const readStore = () => (fs.existsSync(store) ? fs.readFileSync(store, "utf8").split("\n").filter(Boolean).map(JSON.parse) : []);

// 1 默认关
ok("默认关返回空", buildDailyRecall({}, "s1") === "");

// 2 开启后能抽到
const t1 = buildDailyRecall({ dailyRecall: { enabled: true, perDay: 1 } }, "s1");
ok("开启后返回块", t1.includes("【记忆·随机想起】"), t1.slice(0, 40));
ok("块里带「不是他刚说的」", t1.includes("不是他刚说的"));
// 两阶段：build 不落盘，commit 才落盘
ok("build 后还没落盘", readStore().length === 0, "实际 " + readStore().length);
const t1b = buildDailyRecall({ dailyRecall: { enabled: true, perDay: 1 } }, "s1");
ok("未 commit 时复用同一条，不重抽", t1b === t1);
commitDailyRecall();

// 3 配额：同一天第二次为空
const t2 = buildDailyRecall({ dailyRecall: { enabled: true, perDay: 1 } }, "s1");
ok("同一天配额满了不再给", t2 === "", t2.slice(0, 30));

// 4 记录写进去了
const s1 = readStore();
ok("记录写了 1 条", s1.length === 1, "实际 " + s1.length);
ok("记录带 day/hash/kind", Boolean(s1[0] && s1[0].day && s1[0].hash && s1[0].kind), JSON.stringify(s1[0]));

// 5 perDay=2 还能再给一条，且不重复
const t3 = buildDailyRecall({ dailyRecall: { enabled: true, perDay: 2 } }, "s1");
ok("perDay=2 时再给一条", t3.includes("【记忆·随机想起】"));
commitDailyRecall();
const s2 = readStore();
ok("两条 hash 不同", s2.length === 2 && s2[0].hash !== s2[1].hash, JSON.stringify(s2.map((x) => x.hash)));

// 6 池子排除了带工具轮和太新的轮
const picked = new Set(s2.map((x) => x.hash));
ok("没抽到带工具的轮", !picked.has("h-turn-tools"));
ok("没抽到最近 7 天内的轮", !picked.has("h-turn-fresh"));

// 7 池子抽干后返回空
fs.writeFileSync(store, "", "utf8");
const hard = { dailyRecall: { enabled: true, perDay: 3, months: 1 } };
const got = [];
for (let i = 0; i < 5; i++) { const t = buildDailyRecall(hard, "s1"); if (t) { got.push(t); commitDailyRecall(); } }
ok("池子只有2条时最多给2次", got.length === 2, "实际 " + got.length);

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n通过 ${pass} 项${fails.length ? "，失败 " + fails.length + " 项：" : "，全部通过。"}`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }