// 2027-01-02：语义候选重排（semantic-rerank.js）单测。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic-rerank-"));
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
fs.writeFileSync(path.join(TMP, "behavior", "user.jsonl"),
  J({ kind: "user", keyword: "饮食", text: "不能吃辣", hash: "u000000000000001" }) + "\n" +
  J({ kind: "user", keyword: "游戏", text: "喜欢玩策略游戏", hash: "u000000000000002" }) + "\n" +
  [1,2,3,4,5].map((i) => J({ kind: "user", keyword: "杂物" + i, text: "一条无关的旧事" + i, hash: "f00000000000000" + i })).join("\n") + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "semantic-index.jsonl"),
  J({ layer: "user", id: "u000000000000001", title: "饮食", text: "饮食：不能吃辣", vec: [1, 0, 0, 0] }) + "\n" +
  J({ layer: "user", id: "u000000000000002", title: "游戏", text: "游戏：喜欢玩策略游戏", vec: [0, 1, 0, 0] }) + "\n" +
  [1,2,3,4,5].map((i) => J({ layer: "user", id: "f00000000000000" + i, title: "杂物" + i, text: "杂物" + i + "：一条无关的旧事" + i, vec: [0, 1, 0, 0] })).join("\n") + "\n" +
  J({ layer: "user", id: "u-deleted-xxxxxx", title: "已删", text: "已删条目", vec: [1, 0, 0, 0] }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user-profile.md"), [
  "<!-- 展示段（注入，≤600 字） -->",
  "- 饮食：不吃辣、不抽烟。〔出处：#91f9336f；状态：confirmed；verifiedAt：2026-12-31〕",
  "<!-- /展示段 -->",
  "<!-- 全量信息段 -->",
  "- 隐私：不要外传",
  "<!-- /全量信息段 -->"
].join("\n"), "utf8");

const rr = await import(new URL("../semantic-rerank.js", import.meta.url).href);
const sr = await import(new URL("../semantic-recall.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

const calls = [];
function chatOf(answers) { return async (prompt) => { calls.push(prompt); const a = answers.length ? answers.shift() : ""; return typeof a === "function" ? a(prompt) : a; }; }
let embedCalls = 0;
const fetchImpl = async (url, opts) => {
  embedCalls += 1;
  const body = JSON.parse(opts.body);
  const txt = String(body.input[0]);
  const v = txt.includes("辣") ? [1, 0, 0, 0] : [0, 1, 0, 0];
  return { ok: true, status: 200, json: async () => ({ data: [{ embedding: v }] }) };
};

{
  calls.length = 0; const e0 = embedCalls;
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: false }, chat: chatOf([]), fetchImpl });
  ok("enabled:false：返回 null、不嵌、不调模型", r === null && calls.length === 0 && embedCalls === e0, "calls=" + calls.length);
}
{
  calls.length = 0; embedCalls = 0;
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "重启好了", cfg: {}, chat: chatOf([]), fetchImpl });
  ok("短句闸：<6 实字不跑（「重启好了」4 字）", r === null && calls.length === 0 && embedCalls === 0, "calls=" + calls.length + " emb=" + embedCalls);
}
{
  calls.length = 0; embedCalls = 0;
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "重启好了", cfg: { minQueryChars: 2, needJudge: false }, chat: chatOf([J({ expansions: [] }), J({ pick: 0 })]), fetchImpl });
  ok("短句闸可配：minQueryChars=2 时短句照跑", calls.length === 2, "calls=" + calls.length);
}
{
  calls.length = 0; embedCalls = 0;
  const pickTarget = (prompt) => { const m = prompt.match(/\[(\d+)\] 标题：饮食/); return m ? J({ pick: Number(m[1]) }) : J({ pick: 0 }); };
  const chat = chatOf([J({ expansions: ["吃不了辣的东西"] }), pickTarget]);
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false }, chat, fetchImpl });
  ok("重排选中扩写带进来的那条", !!r && r.id === "u000000000000001" && r.layer === "user", r && r.id);
  ok("候选池 = 向量 top5 + 扩写新增 1 = 6", !!r && r.nCandidates === 6 && r.expansions === 1 && r.pick >= 6, JSON.stringify(r && { n: r.nCandidates, pick: r.pick, ex: r.expansions }));
  ok("块写明只是候选、带 hash 和原文", !!r && r.block.includes("只是候选") && r.block.includes("#u0000000") && r.block.includes("不能吃辣") && r.block.includes("不相关就忽略"), r && r.block);
  ok("先扩写再重排，prompt 各含关键词", calls.length === 2 && calls[0].includes("扩写助手") && calls[0].includes("那个东西叫什么来着") && calls[1].includes("重排员") && calls[1].includes("标题：游戏") && calls[1].includes("标题：饮食"), "calls=" + calls.length);
  ok("带画像：重排 prompt 含画像正文", calls[1].includes("【用户画像·供参考】") && calls[1].includes("不吃辣、不抽烟"));
  ok("嵌入次数：原问法 1 + 扩写 1", embedCalls === 2, "emb=" + embedCalls);
}
{
  calls.length = 0;
  const chat = chatOf([J({ pick: 1 })]);
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false, withProfile: false, expand: { enabled: false } }, chat, fetchImpl });
  ok("关扩写：只调一次模型（重排）", calls.length === 1 && calls[0].includes("重排员"), "calls=" + calls.length);
  ok("withProfile=false：不带画像", !calls[0].includes("【用户画像·供参考】") && !calls[0].includes("不吃辣、不抽烟"));
  ok("关扩写时仍按向量 top1 选（游戏条）", !!r && r.id === "u000000000000002" && r.expansions === 0, r && r.id);
}
{
  const notes = [];
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false, expand: false }, chat: chatOf([J({ pick: 0 })]), fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("重排选 0：不带、记一行说明", r === null && notes.some((m) => m.includes("不相关")), notes.join("|"));
}
{
  const notes = [];
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false, expand: false }, chat: chatOf(["胡言乱语"]), fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("重排输出无法解析：不带、不炸", r === null && notes.some((m) => m.includes("无法解析")), notes.join("|"));
}
{
  const notes = [];
  const chat = chatOf(["不是JSON，模型随便说了点东西", J({ pick: 1 })]);
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false }, chat, fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("扩写输出坏了：退回纯向量候选仍能重排", !!r && r.id === "u000000000000002" && r.expansions === 0, r && r.id);
  ok("扩写失败：diag 记了原始回复长度+片段+耗时", notes.some((m) => m.includes("原始回复") && m.includes("不是JSON") && /\d+ms/.test(m)), notes.join(" | "));
  ok("返回带耗时字段 ms / expandMs", typeof r.ms === "number" && typeof r.expandMs === "number" && r.ms >= 0, JSON.stringify({ ms: r.ms, expandMs: r.expandMs }));
}
{
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true, needJudge: false }, fetchImpl });
  ok("没有模型调用器：返回 null", r === null);
}
{
  const rows = sr.semanticActiveRows(TMP);
  ok("semanticActiveRows 过滤掉已删条目", rows.length === 7 && !rows.some((x) => x.id === "u-deleted-xxxxxx"), "rows=" + rows.length);
  const base = await rr.semanticRerankCandidates({ rows, text: "那个东西叫什么来着", cfg: { enabled: true, threshold: 0.8 }, fetchImpl });
  ok("候选取 top5、不含已删条目", base.length === 5 && !base.some((x) => x.id === "u-deleted-xxxxxx") && base[0].id === "u000000000000002", JSON.stringify(base.map((x) => x.id)));
}
{
  ok("parseRerankPick 越界算无效", rr.parseRerankPick(J({ pick: 9 }), 2) === null && rr.parseRerankPick(J({ pick: 0 }), 2) === 0 && rr.parseRerankPick(J({ pick: 2 }), 2) === 2);
  const ex = rr.parseExpansions(J({ expansions: ["a", "a", "b", "", "c"] }), 2);
  ok("parseExpansions 去重并截到 count", ex.length === 2 && ex[0] === "a" && ex[1] === "b", JSON.stringify(ex));
  const b = rr.formatRerankedCandidate({ layer: "user", id: "u000000000000001", text: "饮食：不能吃辣" }, { maxChars: 320 });
  ok("formatRerankedCandidate 带层标签/hash/提示", b.includes("[用户档案]") && b.includes("#u0000000") && b.includes("不是字面命中"));
}

{
  const fence = "好的，以下是扩写：\n\x60\x60\x60json\n" + J({ expansions: ["a", "b"] }) + "\n\x60\x60\x60\n希望有用";
  ok("解析容错：前后带话+代码围栏", JSON.stringify(rr.parseExpansions(fence, 8)) === JSON.stringify(["a", "b"]), JSON.stringify(rr.parseExpansions(fence, 8)));
  ok("解析容错：纯数组", JSON.stringify(rr.parseExpansions(J(["x", "y"]), 8)) === JSON.stringify(["x", "y"]));
  ok("解析容错：尾逗号", JSON.stringify(rr.parseExpansions('{"expansions":["c","d",]}', 8)) === JSON.stringify(["c", "d"]));
  ok("解析容错：废话里夹对象", JSON.stringify(rr.parseExpansions('说明 {不是json} 然后 {"expansions":["e"]}', 8)) === JSON.stringify(["e"]));
  ok("解析容错：截断 JSON 返回空不抛错", JSON.stringify(rr.parseExpansions('{"expansions":["f","g"', 8)) === JSON.stringify([]));
}

{
  calls.length = 0; embedCalls = 0;
  const notes = [];
  const chat = chatOf([J({ need: false, reason: "应答确认" })]);
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true }, chat, fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("判官说不用：返回 null，只调判官一次，不嵌不扩写", r === null && calls.length === 1 && calls[0].includes("该不该找") && calls[0].includes("那个东西叫什么来着") && embedCalls === 0 && notes.some((m) => m.includes("该不该找") && m.includes("不用")), "calls=" + calls.length + " emb=" + embedCalls);
}
{
  calls.length = 0; embedCalls = 0;
  const notes = [];
  const chat = chatOf([J({ need: true, reason: "问旧事" }), J({ expansions: [] }), J({ pick: 0 })]);
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true }, chat, fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("判官说要：按顺序 判官→扩写→重排 三次调用", calls.length === 3 && calls[0].includes("该不该找") && calls[1].includes("扩写助手") && calls[2].includes("重排员"), "calls=" + calls.length);
  ok("判官放行后照常重排（pick0 不带）+ note 记要", r === null && notes.some((m) => m.includes("该不该找") && m.includes("要")), notes.join(" | ").slice(0, 150));
}

{
  const p = rr.buildNeedJudgePrompt("我刚吃了个饭");
  ok("判官口径含「新内容/时间近/别人新鲜事」补充（2027-01-02 宿主模型实测后收窄）", p.includes("该不该找") && p.includes("刚发生的新内容") && p.includes("时间很近的新消息") && p.includes("别人身上的新鲜事") && p.includes("旧梗、旧说法、关于某人的旧条目不算这一类"), p.slice(0, 80));
}
{
  calls.length = 0; embedCalls = 0;
  const notes = [];
  const r = await rr.semanticRerankForTurn({ memDir: TMP, text: "那个东西叫什么来着", cfg: { enabled: true }, chat: chatOf(["胡言乱语不是JSON"]), fetchImpl, onNote: (m) => notes.push(String(m)) });
  ok("判官输出解析不了：保守不找（null，只一次调用）", r === null && calls.length === 1 && embedCalls === 0 && notes.some((m) => m.includes("无法解析")), notes.join(" | ").slice(0, 120));
}

if (fails.length) { console.error("✗ semantic-rerank：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ semantic-rerank：" + pass + " 项全部通过");
process.exit(0);
