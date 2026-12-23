// 0.71.0 输出判断：用模型写出来的正文找 experience；shadow 只记，apply 才在 finish 前插一个提示块。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-outjudge-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 1600, mode: "first-step" }, backup: { enabled: false } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const oj = await import(new URL("../lib/output-judge.js", import.meta.url).href);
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


// ---- 0.73.4 patch mode: 局部改稿 ----
let e1 = oj.applyTextEdits("第一段。第二段。第三段。", [{ find: "第一段", replace: "头一段" }, { find: "第三段", replace: "末段" }]);
ok("applyTextEdits 多条局部补丁：按原文位置落", e1.ok && e1.text === "头一段。第二段。末段。", e1.reason || "");
let e2 = oj.applyTextEdits("哈哈 哈哈", [{ find: "哈哈", replace: "嘿" }]);
ok("applyTextEdits 非唯一命中拒绝", !e2.ok && e2.reason.startsWith("find-not-unique"), e2.reason);
let e3 = oj.applyTextEdits("第一段第二段", [{ find: "不存在", replace: "x" }]);
ok("applyTextEdits 找不到原句拒绝", !e3.ok && e3.reason.startsWith("find-not-found"), e3.reason);
let e4 = oj.applyTextEdits("abcdefghij", [{ find: "abcdef", replace: "x" }, { find: "cdefgh", replace: "y" }]);
ok("applyTextEdits 重叠改动拒绝", !e4.ok && e4.reason === "overlapping-edits", e4.reason);
let e5 = oj.applyTextEdits(answer, [{ find: answer, replace: "整篇重答" }]);
ok("applyTextEdits 不许整篇重写", !e5.ok && e5.reason.startsWith("too-large"), e5.reason);
let rw = oj.rewriteTextChunks(chunks, "校正后的正文");
let rwText = rw.ok ? rw.chunks.filter((c) => c.type === "text-delta").map((c) => c.text).join("") : "";
let rwEnd = rw.ok ? rw.chunks.find((c) => c.type === "block-end" && c.index === 0) : null;
ok("rewriteTextChunks 同步改 text-delta 与 block-end", rw.ok && rwText === "校正后的正文" && rwEnd?.block?.text === "校正后的正文", rw.reason || "");
ok("rewriteTextChunks 不改原 chunks 对象", chunks[1].text === "先在原始字幕" && chunks[3].block.text === "先在原始字幕里核对时间点");
let multi = chunks.slice(0, 3).concat([{ type: "block-start", index: 1, blockType: "text" }, { type: "text-delta", index: 1, text: "第二块" }, { type: "block-end", index: 1, block: { type: "text", text: "第二块" } }, chunks[3], chunks[4]]);
let rwm = oj.rewriteTextChunks(multi, "x");
ok("rewriteTextChunks 多 text block 不猜、直接拒绝", !rwm.ok && rwm.reason.startsWith("multiple-text-blocks"), rwm.reason);
let patchedCalls = [];
let patchLlm = { stream: async function* (opts) { patchedCalls.push(opts); yield { type: "text-delta", text: JSON.stringify({ verdict: "apply", index: 1, edits: [{ find: "如果只看摘要会漏掉原始字幕里的时间点", replace: "只看摘要会漏掉原始字幕里的时间点，所以结论不可靠" }], note: "补一句：不能只看摘要" }) }; yield { type: "finish", reason: { kind: "stop" } }; } };
let patchCfg = { ...base, outputJudge: { ...base.outputJudge, enabled: true, mode: "patch", minChars: 20 } };
let pp = await mod.reviewOutputWithExperience(answer, { cfg: patchCfg, llm: patchLlm, provider: "p", model: "m", sessionId: "s1" });
ok("patch 模式返回改好的局部文本", pp.action === "patch" && typeof pp.text === "string" && pp.text.includes("只看摘要会漏掉原始字幕里的时间点，所以结论不可靠") && !pp.text.includes("如果只看摘要会漏掉"), JSON.stringify(pp).slice(0, 200));
ok("patch 复核 purpose 是 experience-review、候选 hash 进了 prompt、token 上限为 patchMaxTokens", patchedCalls.length === 1 && patchedCalls[0].purpose === "experience-review" && patchedCalls[0].messages[0].content[0].text.includes(hash) && patchedCalls[0].maxTokens === base.outputJudge.patchMaxTokens, JSON.stringify(patchedCalls[0]?.maxTokens));
logs = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").trim().split("\n").map((x) => JSON.parse(x)) : [];
ok("patch 留日志（含 chosen 与 edits）", logs.some((x) => x.verdict === "patch" && x.chosen === hash && Array.isArray(x.edits) && x.edits.length === 1));
let badPatchLlm = { stream: async function* () { yield { type: "text-delta", text: JSON.stringify({ verdict: "apply", index: 1, edits: [{ find: "这句话原文里没有", replace: "x" }], note: "bad" }) }; yield { type: "finish", reason: { kind: "stop" } }; } };
let bp = await mod.reviewOutputWithExperience(answer, { cfg: patchCfg, llm: badPatchLlm, provider: "p", model: "m", sessionId: "s1" });
ok("patch find 对不上 → 原样放过并记 patch-invalid", bp.action === "none" && bp.reason === "patch-invalid", JSON.stringify(bp).slice(0, 200));
let nonePatchLlm = { stream: async function* () { yield { type: "text-delta", text: JSON.stringify({ verdict: "none", index: 0, edits: [], note: "" }) }; yield { type: "finish", reason: { kind: "stop" } }; } };
let npp = await mod.reviewOutputWithExperience(answer, { cfg: patchCfg, llm: nonePatchLlm, provider: "p", model: "m" });
ok("patch 复核判不适用就不改", npp.action === "none");
let answerChunks = [{ type: "block-start", index: 0, blockType: "text" }, ...answer.match(/.{1,17}/gs).map((t) => ({ type: "text-delta", index: 0, text: t })), { type: "block-end", index: 0, block: { type: "text", text: answer } }, { type: "finish", reason: { kind: "stop" } }];
let integrated = await collect(oj.judgeOutputStream((async function* () { yield* answerChunks; })(), { mode: "patch", review: (t) => mod.reviewOutputWithExperience(t, { cfg: patchCfg, llm: patchLlm, provider: "p", model: "m", sessionId: "s1" }) }));
let intText = integrated.filter((c) => c.type === "text-delta" && c.index === 0).map((c) => c.text).join("");
let intEnd = integrated.find((c) => c.type === "block-end" && c.index === 0);
ok("judgeOutputStream patch：改掉原块、block-end 同步、再附 notice，finish 仍在最后", intText === pp.text && intEnd?.block?.text === pp.text && integrated.some((c) => c.type === "text-delta" && c.text.includes("经验复核") && c.index !== 0) && integrated[integrated.length - 1].type === "finish", JSON.stringify(integrated.map((c) => c.type)).slice(0, 200));

if (fails.length) { console.log(`失败 ${fails.length} 项：\n- ` + fails.join("\n- ")); process.exitCode = 1; } else { console.log(`通过 ${pass} 项，失败 0 项\n全部通过`); }
