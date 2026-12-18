// 0.71.0 输出判断：用模型写出来的正文找 experience；shadow 只记，apply 才在 finish 前插一个提示块。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-outjudge-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 1600, mode: "first-step" }, backup: { enabled: false } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const oj = await import(new URL("../output-judge.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };
const exp = mod.writeMemory({ layer: "experience", situation: "总结三十分钟以上的长视频时", judgment: "先核对原始字幕和时间点，别直接照着摘要下结论", basis: "测试：只读摘要漏过时间点", boundary: "短视频闲聊不适用", triggers: ["长视频总结"], state: "done", proof: "测试" });
const hash = (exp.match(/hash ([0-9a-f]{16})/) || [])[1] || "";
const answer = "这个三十分钟以上的长视频总结说模型作弊。如果只看摘要会漏掉原始字幕里的时间点，结论不可靠，得先核对原始字幕和时间点。";
const base = mod.loadConfig();
const shadowCfg = { ...base, outputJudge: { ...base.outputJudge, enabled: true, mode: "shadow", minChars: 20 } };
let sh = await mod.reviewOutputWithExperience(answer, { cfg: shadowCfg, sessionId: "s1" });
ok("shadow 模式命中候选但不改文字", sh.action === "shadow" && Array.isArray(sh.candidates) && sh.candidates.includes(hash), JSON.stringify(sh).slice(0, 200));
const logFile = path.join(TMP, "state", "output-judge-log.jsonl");
let logs = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").trim().split("\n").map((x) => JSON.parse(x)) : [];
ok("shadow 留日志", logs.some((x) => x.verdict === "shadow" && x.hits.includes(hash)));

let calls = [];
const fakeLlm = { stream: async function* (opts) { calls.push(opts); yield { type: "text-delta", text: JSON.stringify({ verdict: "apply", index: 1, note: "先核对原始时间点再下结论" }) }; yield { type: "finish", reason: { kind: "stop" } }; } };
const applyCfg = { ...base, outputJudge: { ...base.outputJudge, enabled: true, mode: "apply", minChars: 20 } };
let ap = await mod.reviewOutputWithExperience(answer, { cfg: applyCfg, llm: fakeLlm, provider: "p", model: "m", sessionId: "s1" });
ok("apply 经复核后返回追加块", ap.action === "append" && ap.append.includes("经验复核") && ap.append.includes("先核对原始时间点"), JSON.stringify(ap).slice(0, 200));
ok("复核调用带 experience-review purpose 和候选卡", calls.length === 1 && calls[0].purpose === "experience-review" && calls[0].messages[0].content[0].text.includes(hash), JSON.stringify(calls[0]?.purpose));
let noneLlm = { stream: async function* () { yield { type: "text-delta", text: JSON.stringify({ verdict: "none", index: 0, note: "" }) }; yield { type: "finish", reason: { kind: "stop" } }; } };
let no = await mod.reviewOutputWithExperience(answer, { cfg: applyCfg, llm: noneLlm, provider: "p", model: "m" });
ok("复核判不适用就不追加", no.action === "none");

const chunks = [
  { type: "block-start", index: 0, blockType: "text" },
  { type: "text-delta", index: 0, text: "先在原始字幕" },
  { type: "text-delta", index: 0, text: "里核对时间点" },
  { type: "block-end", index: 0, block: { type: "text", text: "先在原始字幕里核对时间点" } },
  { type: "finish", reason: { kind: "stop" } },
];
const collect = async (it) => { const a = []; for await (const x of it) a.push(x); return a; };
let added = await collect(oj.judgeOutputStream((async function* () { yield* chunks; })(), { mode: "apply", review: async () => ({ action: "append", append: "〔经验复核〕先核对原字幕" }) }));
const extraEnd = added.find((c) => c.type === "block-end" && c.index === 1);
ok("apply 在 finish 前多了新 text block", added.filter((c) => c.type === "block-end").length === 2 && extraEnd?.block?.text.includes("经验复核") && added[added.length - 1].type === "finish");
ok("原 block 未改，索引不撞", added[0].index === 0 && added[3].block.text === "先在原始字幕里核对时间点" && added.filter((c) => c.type === "block-start").every((c) => c.index === 0 || c.index === 1));
let same = await collect(oj.judgeOutputStream((async function* () { yield* chunks; })(), { mode: "shadow", review: async () => ({ action: "append", append: "不该出现" }) }));
ok("shadow 原样放行不改块", JSON.stringify(same) === JSON.stringify(chunks));
let tcall = chunks.slice(0, 3).concat([{ type: "tool-call-delta", index: 1, id: "c1", argumentsDelta: "{}" }], chunks.slice(3));
let seen = 0; let tt = await collect(oj.judgeOutputStream((async function* () { yield* tcall; })(), { mode: "apply", review: async () => { seen += 1; return { action: "append", append: "x" }; } }));
ok("工具调用轮不判正文", seen === 0 && JSON.stringify(tt) === JSON.stringify(tcall));
let err = await collect(oj.judgeOutputStream((async function* () { yield* chunks; })(), { mode: "apply", review: async () => { throw new Error("boom"); } }));
ok("review 失败原样放行", JSON.stringify(err) === JSON.stringify(chunks));

if (fails.length) { console.log(`失败 ${fails.length} 项：\n- ` + fails.join("\n- ")); process.exitCode = 1; } else { console.log(`通过 ${pass} 项，失败 0 项\n全部通过`); }
