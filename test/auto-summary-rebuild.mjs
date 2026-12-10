import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-sumrebuild-"));
process.env.DSH_MEMORY_DIR = TMP;
const mem = path.join(TMP);
fs.mkdirSync(path.join(mem, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(mem, "deep"), { recursive: true });
const month = new Date().toISOString().slice(0, 7);
const diaryFile = path.join(mem, "behavior", "diary", month + ".jsonl");
fs.writeFileSync(path.join(mem, "config.json"), JSON.stringify({ enabled: true, backup: { enabled: false }, autoSummary: { enabled: true, minTurns: 2 } }), "utf8");

const now = Date.now();
const turns = Array.from({ length: 4 }, (_, i) => ({
  kind: "turn",
  ts: new Date(now - (4 - i) * 1000).toISOString(),
  session: "s-rebuild",
  cwd: "D:/tmp",
  seqFrom: 100 + i * 2,
  seqTo: 101 + i * 2,
  where: `s-rebuild#${100 + i * 2}-${101 + i * 2}`,
  user: `第${i + 1}轮用户原话`,
  assistant: `第${i + 1}轮我的回答`,
  tools: [],
  keywords: [],
  hash: `t${i + 1}`.padEnd(16, "0"),
}));
const oldSummary = {
  kind: "auto-summary",
  ts: new Date(now - 5000).toISOString(),
  session: "s-rebuild",
  coveredHashes: [turns[0].hash, turns[1].hash],
  text: "【自动摘要】旧摘要旧摘要不应出现在输入",
  hash: "oldsummary000000",
};
fs.writeFileSync(diaryFile, [...turns, oldSummary].map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0;
const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));

let promptSeen = "";
const caller = async ({ prompt }) => {
  promptSeen = String(prompt || "");
  return { text: "依据：测试依据\n事实句一（[3]）。\n线索（未核）：猜的" };
};
const res = await mod.runAutoSummary({ sessionId: "s-rebuild", reason: "manual", force: true, caller });
ok("跑通并写入", res.ok === true, res.message || res.skipped);
const entry = res.entry || {};
ok("输入含压缩前原始回合（第1轮）", promptSeen.includes("第1轮用户原话"), promptSeen.slice(0, 80));
ok("输入不含旧摘要文本", !promptSeen.includes("旧摘要旧摘要"), "");
ok("输入带编号", promptSeen.includes("[1]") && promptSeen.includes("[4]"));
ok("只覆盖未摘要回合 t3/t4", JSON.stringify(entry.coveredHashes) === JSON.stringify([turns[2].hash, turns[3].hash]), JSON.stringify(entry.coveredHashes));
ok("摘要带门牌 where", entry.where === "s-rebuild#100-107", String(entry.where));
ok("锚点覆盖窗口 4 条", Array.isArray(entry.anchors) && entry.anchors.length === 4, String(entry.anchors && entry.anchors.length));
ok("锚点可回原文", entry.anchors?.[2]?.hash === turns[2].hash && entry.anchors?.[2]?.n === 3, JSON.stringify(entry.anchors?.[2]));
ok("点不回原文进线索", String(entry.clues || "").includes("猜的"), String(entry.clues));
const again = await mod.runAutoSummary({ sessionId: "s-rebuild", reason: "manual", force: true, caller });
ok("没有新回合就不重摘", again.ok === false && again.skipped === "too-few-turns", again.message);


// 只返回线索：不能写出空正文摘要，也不能把回合计成已覆盖
const clueTurns = [0, 1].map((i) => ({
  kind: "turn", ts: new Date(now - (2 - i) * 1000).toISOString(), session: "s-clue",
  user: "线索轮" + i, assistant: "答" + i, hash: ("clue" + i).padEnd(16, "0"),
}));
fs.appendFileSync(diaryFile, clueTurns.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const clueCaller = async () => ({ text: "线索（未核）：只有一条猜测" });
const clueRes = await mod.runAutoSummary({ sessionId: "s-clue", reason: "manual", force: true, caller: clueCaller });
ok("只返回线索不写摘要", clueRes.ok === false && clueRes.skipped === "empty", JSON.stringify(clueRes));
const clueRows = fs.readFileSync(diaryFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.session === "s-clue" && r.kind === "auto-summary");
ok("只返回线索时零落盘", clueRows.length === 0, String(clueRows.length));

console.log((fails.length ? "✗ " : "✓ ") + `auto-summary-rebuild: ${pass} 通过，${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
if (fails.length) process.exit(1);
