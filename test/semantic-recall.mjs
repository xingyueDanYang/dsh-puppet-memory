// 2026-12-21：向量语义候选——独立模块单测 + 阈值/top1 逻辑。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "behavior/diary", "deep/workbook", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const write = (rel, rows) => fs.writeFileSync(path.join(TMP, rel), rows.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");

// 四层有效条目：user 1（+1 voided）、memo 1、lorebook 1（+1 disabled）、sayings 1
write("behavior/user.jsonl", [
  { kind: "user", keyword: "饮食", text: "不能吃辣", hash: "u000000000000001", tags: ["背景"] },
  { kind: "user", keyword: "旧事", text: "已作废", hash: "u000000000000002", voided: { reason: "test" } },
]);
write("behavior/memo.jsonl", [{ kind: "memo", text: "明天要做测试", hash: "m000000000000001" }]);
write("deep/lorebook.jsonl", [
  { id: "l000000000000001", name: "时间口径", keywords: ["北京时间"], content: "一律北京时间", enabled: true },
  { id: "l000000000000002", name: "停用", keywords: ["x"], content: "停用条", enabled: false },
]);
write("deep/sayings.jsonl", [{ kind: "saying", keyword: "能工智人", meaning: "指人类", hash: "s000000000000001" }]);

const sm = await import(new URL("../semantic-recall.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

const docs = sm.semanticDocs(TMP);
ok("四层筛选：voided/enabled=false 都去掉", docs.length === 4, JSON.stringify(docs.map((d) => d.layer)));
ok("含 user 的 keyword/tags", docs.some((d) => d.layer === "user" && d.text.includes("饮食") && d.text.includes("背景")));
ok("排除停用 lorebook", !docs.some((d) => d.id === "l000000000000002"));
fs.writeFileSync(path.join(TMP, "state", "circles.jsonl"), JSON.stringify({ id: "c000000000000001", name: "AI娘圈", tone: "短句带梗", impression: "爱做二创", enabled: true }) + "\n", "utf8");
const docsC = sm.semanticDocs(TMP);
ok("circle 层也进候选", docsC.length === 5 && docsC.some((d) => d.layer === "circle" && d.text.includes("爱做二创")), JSON.stringify(docsC.map((d) => d.layer)));
// 2026-12-25：标题段 / 正文段分开取文本（标题段不含正文；正文段不含标题）
const uDoc = docs.find((d) => d.layer === "user");
ok("user 标题段=keyword、正文段=text+标签（不含标题）", uDoc.titleText === "饮食" && uDoc.bodyText === "不能吃辣｜标签：背景" && !uDoc.bodyText.includes("饮食"), JSON.stringify({ t: uDoc.titleText, b: uDoc.bodyText }));
const lDoc = docs.find((d) => d.layer === "lorebook");
ok("lorebook 标题段=name+keywords、正文段=content", lDoc.titleText === "时间口径\n北京时间" && lDoc.bodyText === "一律北京时间", JSON.stringify({ t: lDoc.titleText, b: lDoc.bodyText }));
const cDoc = docsC.find((d) => d.layer === "circle");
ok("circle 标题段=名字、正文段=tone/impression", cDoc.titleText === "AI娘圈" && cDoc.bodyText.includes("说话：短句带梗") && cDoc.bodyText.includes("印象：爱做二创"), JSON.stringify({ t: cDoc.titleText, b: cDoc.bodyText }));

// fake embedding：/tokenize 返回字长；/v1/embeddings 按文字给 [1,0,0,0] or [0,1,0,0]
const fakeFetch = async (url, opt = {}) => {
  const u = String(url);
  if (u.endsWith("/tokenize")) { const b = JSON.parse(opt.body); return { ok: true, json: async () => ({ tokens: Array.from({ length: Math.max(1, String(b.content).length) }) }) }; }
  if (u.endsWith("/v1/embeddings")) { const b = JSON.parse(opt.body); const input = Array.isArray(b.input) ? b.input : [b.input]; return { ok: true, json: async () => ({ data: input.map((t) => ({ embedding: String(t).includes("辣") ? [1, 0, 0, 0] : [0, 1, 0, 0] })) }) }; }
  return { ok: false, status: 404, json: async () => ({}) };
};
const built = await sm.buildSemanticIndex({ memDir: TMP, endpoint: "http://fake/v1/embeddings", fetchImpl: fakeFetch });
ok("buildSemanticIndex 写入 5 条（含 circle）", built.count === 5 && built.dim === 4, JSON.stringify(built));
const idx = sm.loadSemanticIndex(TMP);
ok("loadSemanticIndex 读回 5 条+向量", idx.length === 5 && idx.every((r) => Array.isArray(r.vec) && r.vec.length === 4));
// 2026-12-25：v2 索引每条 = 整段 vec（旧口径兜底） + 正文段 bodyVec + 标题段 titleVec；无标题的 memo 没有 titleVec
const uRow = idx.find((r) => r.layer === "user");
ok("v2 索引：整段 vec + 正文段 bodyVec + 标题段 titleVec 都有", idx.every((r) => r.v === 2) && Array.isArray(uRow.titleVec) && uRow.titleVec.length === 4 && Array.isArray(uRow.bodyVec) && uRow.bodyVec.length === 4 && Array.isArray(uRow.vec) && uRow.vec.length === 4, JSON.stringify({ v: uRow.v, hasTitleVec: !!uRow.titleVec, hasBodyVec: !!uRow.bodyVec }));
ok("无标题的 memo 没有 titleVec，titleText 为空", (() => { const m = idx.find((r) => r.layer === "memo"); return m && !m.titleVec && m.titleText === ""; })());
ok("三段向量各嵌各的段文本（fake 按含辣分）", uRow.vec[0] === 1 && uRow.bodyVec[0] === 1 && uRow.titleVec[1] === 1, JSON.stringify({ vec: uRow.vec.slice(0, 2), body: uRow.bodyVec.slice(0, 2), tv: uRow.titleVec.slice(0, 2) }));
ok("build 回执报 titleSegments", built.titleSegments === 4, String(built.titleSegments));

// 手造一条干净的索引验 top1/阈值（复用 TMP 的索引路径，新文件大小不同会刷新 cache）
const T2 = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic2-"));
fs.mkdirSync(path.join(T2, "deep"), { recursive: true });
const idxFile = sm.semanticIndexPath(T2);
fs.writeFileSync(idxFile, [
  { layer: "user", id: "aaaa000000000001", title: "A", text: "吃不了辣", vec: [1, 0, 0, 0] },
  { layer: "user", id: "bbbb000000000002", title: "B", text: "明天要做测试", vec: [0, 1, 0, 0] },
].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
fs.mkdirSync(path.join(T2, "behavior"), { recursive: true });
fs.writeFileSync(path.join(T2, "behavior", "user.jsonl"), [
  { kind: "user", keyword: "", text: "吃不了辣", hash: "aaaa000000000001" },
  { kind: "user", keyword: "", text: "明天要做测试", hash: "bbbb000000000002" },
].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
let called = 0;
const qfetch = async () => { called += 1; return { ok: true, json: async () => ({ data: [{ embedding: [1, 0, 0, 0] }] }) }; };
const hit = await sm.semanticRecallForTurn({ memDir: T2, text: "我吃不了辣", cfg: { enabled: true, threshold: 0.6, endpoint: "http://fake/v1/embeddings" }, fetchImpl: qfetch });
ok("top1 过阈值命中", hit && hit.id.startsWith("aaaa") && hit.score >= 0.6, JSON.stringify(hit && { id: hit.id, score: hit.score }));
ok("候选块标明只是候选、不是字面命中", Boolean(hit && hit.block.includes("语义候选") && hit.block.includes("只是候选") && hit.block.includes("不是字面命中")), hit && hit.block.slice(0, 80));
const qfetchLow = async () => ({ ok: true, json: async () => ({ data: [{ embedding: [1, 1, 1, 1] }] }) }); // norm 后与 [1,0,0,0] dot=0.5
const miss = await sm.semanticRecallForTurn({ memDir: T2, text: "我吃不了辣", cfg: { enabled: true, threshold: 0.6, endpoint: "http://fake/v1/embeddings" }, fetchImpl: qfetchLow });
ok("未过阈值不返回", miss === null);
const nanTh = await sm.semanticRecallForTurn({ memDir: T2, text: "我吃不了辣", cfg: { enabled: true, threshold: "auto", endpoint: "http://fake/v1/embeddings" }, fetchImpl: qfetchLow });
ok("阈值非数字时回落 0.6，不把 .5 分放行", nanTh === null);
const c0 = called;
const off = await sm.semanticRecallForTurn({ memDir: T2, text: "我吃不了辣", cfg: { enabled: false, threshold: 0.6 }, fetchImpl: qfetch });
ok("enabled=false 不发请求也不返回", off === null && called === c0);

// 丹阳 12-21：「要带出的内容不一定在开头，不用整句都匹配」→ 整句+分句都当查询单元，取最高分
const units = sm.semanticQueryUnits("今天天气不错，我吃不了辣。好");
ok("整句+≥4字分句成查询单元，丢掉碎片", units[0] === "今天天气不错，我吃不了辣。好" && units.includes("今天天气不错") && units.includes("我吃不了辣") && !units.includes("好"), JSON.stringify(units));
ok("裸链接不被当成查询单元", sm.semanticQueryUnits("https://www.bilibili.com/video/BV1KRUfznEiz/?").length === 0 && sm.semanticQueryUnits("b23.tv/abc").length === 0);
ok("版本号不是链接：6.3 仍要照常查", sm.semanticQueryUnits("6.3").length === 1);
ok("工具回执 JSON 不当查询单元", sm.semanticQueryUnits(JSON.stringify({ frames: [{ index: 0 }] })).length === 0 && sm.semanticQueryUnits('"frames": [ { "index": 0 }').length === 0);
let seenInputs = null;
const qsplit = async (url, opt = {}) => { const b = JSON.parse(opt.body); const input = Array.isArray(b.input) ? b.input : [b.input]; seenInputs = input; return { ok: true, json: async () => ({ data: input.map((t) => ({ embedding: String(t).includes("吃不了辣") && !String(t).includes("天气") ? [1, 0, 0, 0] : [1, 1, 1, 1] })) }) }; };
const hitSplit = await sm.semanticRecallForTurn({ memDir: T2, text: "今天天气不错，我吃不了辣", cfg: { enabled: true, threshold: 0.6, endpoint: "http://fake/v1/embeddings" }, fetchImpl: qsplit });
ok("整句分不够、后面分句够了 → 命中", Boolean(hitSplit && hitSplit.id.startsWith("aaaa")), JSON.stringify(hitSplit && { id: hitSplit.id, score: hitSplit.score, queryUsed: hitSplit.queryUsed }));
ok("命中记下是哪一个分句触发", hitSplit && hitSplit.queryUsed === "我吃不了辣", hitSplit && hitSplit.queryUsed);
ok("一次 batch 里既有整句也有分句", Array.isArray(seenInputs) && seenInputs.length >= 3 && seenInputs[0] === "今天天气不错，我吃不了辣" && seenInputs.includes("我吃不了辣"), JSON.stringify(seenInputs));
ok("formatSemanticCandidate 带 hash", sm.formatSemanticCandidate({ layer: "user", id: "aaaa000000000001", text: "吃不了辣" }).includes("#aaaa0000"));

// 小狐狸复审：索引文本改过后旧向量不能再带旧候选（等 rebuild）
fs.writeFileSync(path.join(T2, "behavior", "user.jsonl"), [
  { kind: "user", keyword: "", text: "吃不了辣了", hash: "aaaa000000000001" },
  { kind: "user", keyword: "", text: "明天要做测试", hash: "bbbb000000000002" },
].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
const staleHit = await sm.semanticRecallForTurn({ memDir: T2, text: "我吃不了辣", cfg: { enabled: true, threshold: 0.6, endpoint: "http://fake/v1/embeddings" }, fetchImpl: qfetch });
ok("文字改过、索引未重建时不注入", staleHit === null);
// 2026-12-25：分段分过阈值线才作数（标题/正文取高者），没过就回退旧整段 vec
const scoreTitle = sm.rankSemanticDocs([
  { layer: "user", id: "aa", title: "天气", text: "", titleVec: [1, 0, 0, 0], bodyVec: [0, 1, 0, 0], vec: [0.2, 0.98, 0, 0] },
  { layer: "user", id: "bb", title: "别的", text: "", titleVec: [0, 1, 0, 0], bodyVec: [0.9, 0.435, 0, 0], vec: [0.9, 0.435, 0, 0] },
], [1, 0, 0, 0], 2, { threshold: 0.6 });
ok("分段分过线 → 标题段赢出取 title 分", scoreTitle[0].id === "aa" && Math.abs(scoreTitle[0].score - 1) < 1e-9 && scoreTitle[0].via === "title" && scoreTitle[0].bodyScore === 0, JSON.stringify(scoreTitle.map((h) => ({ id: h.id, s: h.score, via: h.via }))));
ok("正文段赢出 → via=body", scoreTitle[1].via === "body" && Math.abs(scoreTitle[1].score - 0.9) < 1e-9, JSON.stringify({ s: scoreTitle[1].score, via: scoreTitle[1].via }));
const legacyDoc = sm.rankSemanticDocs([{ layer: "user", id: "cc", title: "老", text: "", vec: [0.95, 0.312, 0, 0] }], [1, 0, 0, 0], 1, { threshold: 0.6 })[0];
ok("旧 v1 索引行（没有 bodyVec/titleVec）仍按 vec 评，via=full", legacyDoc.via === "full" && Math.abs(legacyDoc.score - 0.95) < 1e-9, JSON.stringify({ s: legacyDoc.score, via: legacyDoc.via }));
const gateDocArr = [{ layer: "user", id: "g1", title: "", text: "", titleVec: [0.85, 0.5268, 0, 0], bodyVec: [0.85, 0.5268, 0, 0], vec: [0.5, 0.866, 0, 0] }];
const gateOn = sm.rankSemanticDocs(gateDocArr, [1, 0, 0, 0], 1, { threshold: 0.8 })[0];
const gateOff = sm.rankSemanticDocs(gateDocArr, [1, 0, 0, 0], 1, { threshold: 0.9 })[0];
ok("分段分 0.85 ≥ 阈值 0.8 → 用分段分", Math.abs(gateOn.score - 0.85) < 1e-3 && gateOn.via !== "full", JSON.stringify({ s: gateOn.score, via: gateOn.via }));
ok("分段分 0.85 < 阈值 0.9 → 回退整段分 0.5（via=full）", Math.abs(gateOff.score - 0.5) < 1e-3 && gateOff.via === "full", JSON.stringify({ s: gateOff.score, via: gateOff.via }));
const T3 = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic3-"));
fs.mkdirSync(path.join(T3, "behavior"), { recursive: true });
fs.mkdirSync(path.join(T3, "deep"), { recursive: true });
fs.writeFileSync(path.join(T3, "behavior", "user.jsonl"), [
  { kind: "user", keyword: "天气", text: "今天有雨", hash: "aaaa0000000000c1" },
  { kind: "user", keyword: "别的", text: "晴天", hash: "bbbb0000000000c2" },
].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
fs.writeFileSync(sm.semanticIndexPath(T3), [
  { v: 2, layer: "user", id: "aaaa0000000000c1", title: "天气", text: "天气：今天有雨", titleText: "天气", bodyText: "今天有雨", titleTruncated: false, bodyTruncated: false, titleVec: [1, 0, 0, 0], bodyVec: [0, 1, 0, 0], vec: [0.5, 0.866, 0, 0] },
  { v: 2, layer: "user", id: "bbbb0000000000c2", title: "别的", text: "别的：晴天", titleText: "别的", bodyText: "晴天", titleTruncated: false, bodyTruncated: false, titleVec: [0, 1, 0, 0], bodyVec: [0.9, 0.435, 0, 0], vec: [0.9, 0.435, 0, 0] },
].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
const qTitleFetch = async () => ({ ok: true, json: async () => ({ data: [{ embedding: [1, 0, 0, 0] }] }) });
const hitTitle = await sm.semanticRecallForTurn({ memDir: T3, text: "天气如何", cfg: { enabled: true, threshold: 0.6, endpoint: "http://fake/v1/embeddings" }, fetchImpl: qTitleFetch });
ok("标题段赢出时 semanticRecallForTurn 带 via=title", Boolean(hitTitle && hitTitle.id.startsWith("aaaa") && hitTitle.via === "title" && hitTitle.titleScore === 1 && hitTitle.bodyScore === 0), JSON.stringify(hitTitle && { id: hitTitle.id, s: hitTitle.score, via: hitTitle.via }));
ok("hit 里带三段分（fullScore/bodyScore/titleScore）", Boolean(hitTitle && Math.abs(hitTitle.fullScore - 0.5) < 1e-3 && hitTitle.bodyScore === 0 && hitTitle.titleScore === 1), JSON.stringify(hitTitle && { f: hitTitle.fullScore, b: hitTitle.bodyScore, t: hitTitle.titleScore }));

if (fails.length) { console.error("✗ semantic-recall：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ semantic-recall：" + pass + " 项全部通过");
