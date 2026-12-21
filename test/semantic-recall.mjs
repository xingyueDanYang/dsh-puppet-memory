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

if (fails.length) { console.error("✗ semantic-recall：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ semantic-recall：" + pass + " 项全部通过");
