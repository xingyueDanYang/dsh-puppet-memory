// 2026-12-28：长期来源语义召回（对话原文按说话人分块 + 标签条目摘要块 + notes/relations）单测。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-source-recall-"));
for (const d of ["deep/dialogue", "behavior", "deep"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const write = (rel, rows) => fs.writeFileSync(path.join(TMP, rel), rows.map(J).join("\n") + "\n", "utf8");

const longUser = "苹果派".repeat(200); // 600 字 → 240/200 切成 3 块
write("deep/dialogue/2026-12-20.jsonl", [
  { kind: "dialogue", id: "D1", day: "2026-12-20", round: 1, ts: "2026-12-20T01:00:00.000Z", session: "s1", seqFrom: 1, seqTo: 2, where: "s1#1-2", sourceHash: "b111111111111111", hash: "a111111111111111", user: longUser, assistant: "先削皮" },
  { kind: "dialogue", id: "D2", day: "2026-12-20", round: 2, ts: "2026-12-20T02:00:00.000Z", session: "s1", seqFrom: 3, seqTo: 4, where: "s1#2-3", sourceHash: "b222222222222222", hash: "a222222222222222", user: "香蕉牛奶好喝吗", assistant: "还行" },
  { kind: "dialogue", id: "D3", day: "2026-12-20", round: 3, ts: "2026-12-20T03:00:00.000Z", session: "s2", seqFrom: 1, seqTo: 2, where: "s2#1-1", sourceHash: "b333333333333333", hash: "a333333333333333", user: "今天天气不错", assistant: "嗯" },
]);
const tl = (id, title, kw, labels, ct, cs, review, where, hash) => ({
  schemaVersion: 1, id, tsFrom: "2026-12-20T01:00:00.000Z", tsTo: "2026-12-20T01:00:00.000Z",
  rounds: [{ session: "s1", where, hash }], treeRefs: [], source: { by: ["user"], authenticity: "未知", attachments: [] },
  content: { type: ct, subtype: cs }, labels, review, status: "closed", title, keywords: kw,
});
write("deep/timeline.jsonl", [
  tl("T1", "苹果派做法", ["苹果派", "烤箱"], ["日常"], "日常", "做饭", "pending", "s1#1-2", "b111111111111111"),
  tl("T2", "香蕉奶昔", ["香蕉", "奶昔"], ["知识", "技术"], "知识技术", "知识", "confirmed", "s1#2-3", "b222222222222222"),
]);
write("behavior/notes.jsonl", [
  { kind: "note", ts: "2026-12-21T00:00:00.000Z", text: "苹果派的故事：源自古英文", hash: "c111111111111111" },
  { kind: "note", ts: "2026-12-21T00:00:00.000Z", text: "苹果派作废条目", hash: "c122222222222222", voided: { reason: "test" } },
]);
write("behavior/relations.jsonl", [
  { kind: "relation", ts: "2026-12-21T00:00:00.000Z", keyword: "苹果派", meaning: "测试关系", hash: "c222222222222222" },
  { kind: "relation", ts: "2026-12-21T00:00:00.000Z", keyword: "苹果派", meaning: "作废关系", hash: "c233333333333333", voided: { reason: "test" } },
]);
write("deep/experiences.jsonl", [
  { kind: "experience", ts: "2026-12-21T00:00:00.000Z", hash: "c333333333333333", text: "做苹果派的经验", voided: null },
]);

const sm = await import(new URL("../source-recall.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

ok("chunkText：600 字 240/200 切 3 块", sm.chunkText("a".repeat(600), 240, 200).length === 3);
const docs = sm.collectSourceDocs(TMP);
const byK = {}; for (const d of docs) byK[d.k] = (byK[d.k] || 0) + 1;
ok("collect：对话按说话人分块 8 块（3+1+1+1+1+1）", byK.dialogue === 8, JSON.stringify(byK));
ok("collect：对话带 speaker/where/ts", docs.some((d) => d.k === "dialogue" && d.sp === "user" && d.where === "s1#1-2" && d.n === 2) && docs.some((d) => d.k === "dialogue" && d.sp === "assistant"));
ok("collect：timeline 2 条；待确认/已确认都带上", byK.timeline === 2 && docs.find((d) => d.id === "T1").review === "pending");
ok("collect：voided note/relation 被排除；未作废的留下", byK.note === 1 && byK.relation === 1 && !docs.some((d) => /作废/.test(d.text)));
ok("collect：experience 进池", byK.experience === 1);
ok("collect：timeline rounds 带上 where", docs.find((d) => d.id === "T1").rounds[0] === "s1#1-2");

function vecFor(text) {
  const t = String(text);
  const v = [0, 0, 0, 0];
  if (t.includes("苹果")) v[0] = 1;
  if (t.includes("香蕉")) v[1] = 1;
  if (t.includes("天气")) v[2] = 1;
  if (!v.some(Boolean)) v[3] = 1;
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => x / n);
}
const fakeFetch = async (url, opt = {}) => {
  const b = JSON.parse(opt.body);
  const input = Array.isArray(b.input) ? b.input : [b.input];
  return { ok: true, json: async () => ({ model: "fake-embed", data: input.map((t) => ({ embedding: vecFor(t) })) }) };
};
const built = await sm.buildSourceIndex({ memDir: TMP, cfg: { endpoint: "http://fake/v1/embeddings", chunkChars: 240, chunkStep: 200 }, fetchImpl: fakeFetch });
ok("build：docs 数=13、dim=4", built.docs === 13 && built.dim === 4, JSON.stringify(built).slice(0, 200));
ok("build：counts 有 dialogue/timeline/note/relation/experience", built.counts.dialogue === 8 && built.counts.timeline === 2 && built.counts.note === 1 && built.counts.relation === 1 && built.counts.experience === 1);
const idx = sm.loadSourceIndex(TMP);
ok("load：读回 13 条 + vecs 长度=13*4", idx && idx.docs.length === 13 && idx.vecs.length === 52 && idx.dim === 4, idx ? String(idx.vecs.length) : "null");
const paths = sm.sourceIndexPaths(TMP);
ok("索引三件套都落盘（docs/meta/f32）", fs.existsSync(paths.docs) && fs.existsSync(paths.meta) && fs.existsSync(paths.vec));

const scopeDay = sm.scopeForSourceFilter(idx, { type: "日常" });
ok("scope：type=日常 → 圈到 T1 的 where（1 个话题 1 轮）", scopeDay.entries === 1 && scopeDay.wheres.has("s1#1-2") && scopeDay.rounds === 1, JSON.stringify([scopeDay.entries, scopeDay.rounds]));
ok("scope：无筛选=null", sm.scopeForSourceFilter(idx, null) === null && sm.scopeForSourceFilter(idx, { type: "", subtype: "", dirs: [] }) === null);

const hits = sm.rankSourceHits(idx, [vecFor("苹果派")], { topK: 8 });
ok("rank：top1 是含苹果的条目（不是香蕉）", hits.length > 0 && hits[0].doc.text.includes("苹果"));
const wheres = new Set(hits.filter((g) => g.doc.k === "dialogue").map((g) => g.doc.where));
ok("rank：同一轮多个块聚成一个（s1#1-2 只算一条）", [...hits].filter((g) => g.doc.k === "dialogue" && g.doc.where === "s1#1-2").length <= 1);
ok("rank：同轮去重（话题 T1 的 rounds 下的对话块不再单列）", !hits.some((g) => g.doc.k === "dialogue" && g.doc.where === "s1#1-2"));
const hitsDay = sm.rankSourceHits(idx, [vecFor("苹果派")], { topK: 8, scope: scopeDay });
ok("rank：标签范围内只剩 T1 这一话题（笔记不混入）", hitsDay.length === 1 && hitsDay[0].doc.k === "timeline" && hitsDay[0].doc.id === "T1", JSON.stringify(hitsDay.map((g) => [g.doc.k, g.doc.id || g.doc.where])));
ok("scope：type=学习 → 空（entries 0）", sm.scopeForSourceFilter(idx, { type: "学习" }).entries === 0);

const r1 = await sm.sourceRecallForQuery({ memDir: TMP, text: "苹果派", cfg: { ...sm.SOURCE_DEFAULTS, enabled: true, endpoint: "http://fake/v1/embeddings" }, fetchImpl: fakeFetch });
ok("sourceRecallForQuery：出块、带抬头", typeof r1.block === "string" && r1.block.includes("【语义补充·长期来源】") && r1.block.includes("苹果派"), String(r1.block).slice(0, 120));
ok("sourceRecallForQuery：enabled=false → null", (await sm.sourceRecallForQuery({ memDir: TMP, text: "苹果派", cfg: { enabled: false }, fetchImpl: fakeFetch })) === null);
const r2 = await sm.sourceRecallForQuery({ memDir: TMP, text: "苹果派", cfg: { ...sm.SOURCE_DEFAULTS, enabled: true, endpoint: "http://fake/v1/embeddings" }, filter: { type: "日常" }, fetchImpl: fakeFetch });
ok("sourceRecallForQuery：带标签范围只回范围内的 T1", r2.block.includes("苹果派做法") && !r2.block.includes("香蕉奶昔") && r2.block.includes("标签范围：type=日常"), String(r2.block).slice(0, 150));
const r3 = await sm.sourceRecallForQuery({ memDir: TMP, text: "苹果派", cfg: { ...sm.SOURCE_DEFAULTS, enabled: true, endpoint: "http://fake/v1/embeddings" }, filter: { type: "学习" }, fetchImpl: fakeFetch });
ok("sourceRecallForQuery：空范围给 note、不出块", r3.block === "" && /0 条/.test(r3.note || ""), String(r3.note || ""));
const r4 = await sm.sourceRecallForQuery({ memDir: TMP, text: "苹果派", cfg: { ...sm.SOURCE_DEFAULTS, enabled: true, endpoint: "http://fake/v1/embeddings" }, sinceMs: Date.parse("2027-01-01T00:00:00Z"), fetchImpl: fakeFetch });
ok("sourceRecallForQuery：时间窗挡住旧块 → 无结果", r4.block === "" || r4.hits === 0, "hits " + r4.hits);

// 2026-12-29：每轮自动「顺手取回」的小候选（sourceAutoRecallForTurn / formatSourceAutoBlock）
const autoBase = { ...sm.SOURCE_DEFAULTS, enabled: true, endpoint: "http://fake/v1/embeddings", auto: { ...sm.SOURCE_AUTO_DEFAULTS, enabled: true } };
const a1 = await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "苹果派到底好吃吗", cfg: autoBase, fetchImpl: fakeFetch });
ok("auto：过阈值出小候选块（抬头/来源/日期/hash）", Boolean(a1 && a1.block && a1.block.includes("【记忆·语义候选·长期来源】") && a1.block.includes("[用户原话·2026-12-20]") && /（#[0-9a-f]{8}）/.test(a1.block) && a1.hits === 1), String(a1 && a1.block).slice(0, 160));
ok("auto：块 ≤420 字、单条正文截到 120 字、只带 1 条", Boolean(a1 && a1.block.length <= 420 && a1.block.includes("…") && (a1.block.match(/^1\. /gm) || []).length === 1 && !/^2\. /m.test(a1.block) && !a1.block.includes("语义 top")), a1 ? String(a1.block.length) : "");
let cnt = 0; const counted = async (...args) => { cnt += 1; return fakeFetch(...args); };
const aShort = await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "苹果派", cfg: autoBase, fetchImpl: counted });
ok("auto：短句不算（skipped short，且没去嵌向量）", aShort && aShort.skipped === "short" && aShort.block === "" && cnt === 0, JSON.stringify(aShort));
const aEcho = await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "今天天气不错", cfg: autoBase, fetchImpl: counted });
ok("auto：最高分是重复原话 → 整轮不带（skipped echo）", aEcho && aEcho.skipped === "echo" && aEcho.block === "" && cnt === 1, JSON.stringify({ skipped: aEcho && aEcho.skipped, score: aEcho && aEcho.topScore }));
// 2026-12-29 19:33 真机漏网：长句被切成短单元，短单元 1.000 命中旧原话（「重启好了」）。包含关系也要算回声。
const aEcho2 = await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "今天天气不错，天气真适合出去玩", cfg: autoBase, fetchImpl: counted });
ok("auto：短旧句被长句包含也算回声（skipped echo，不注旧寒暄）", aEcho2 && aEcho2.skipped === "echo" && aEcho2.block === "", JSON.stringify({ skipped: aEcho2 && aEcho2.skipped, score: aEcho2 && aEcho2.topScore }));
const lowFetch = async (url, opt = {}) => { const b = JSON.parse((opt && opt.body) || "{}"); const input = Array.isArray(b.input) ? b.input : [b.input]; return { ok: true, json: async () => ({ data: input.map(() => ({ embedding: [0.5, 0.5, 0.5, 0.5] })) }) }; };
const aLow = await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "苹果派到底好吃吗", cfg: autoBase, fetchImpl: lowFetch });
ok("auto：最高分不过 0.78 → 不出块（below-threshold）", aLow && aLow.skipped === "below-threshold" && aLow.block === "", JSON.stringify(aLow));
ok("auto：enabled=false → null", (await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "苹果派到底好吃吗", cfg: { ...autoBase, auto: { ...autoBase.auto, enabled: false } }, fetchImpl: fakeFetch })) === null);
ok("auto：semanticSource.enabled=false → null", (await sm.sourceAutoRecallForTurn({ memDir: TMP, text: "苹果派到底好吃吗", cfg: { ...autoBase, enabled: false }, fetchImpl: fakeFetch })) === null);
const tlHit = { doc: { k: "timeline", id: "T1", title: "苹果派做法", labels: ["日常"], ct: "日常", cs: "做饭", review: "pending", rounds: ["a", "b"], ts: "2026-12-20T01:00:00.000Z", text: "苹果派做法" }, samples: [{ sp: "user", ts: "2026-12-20T01:00:00.000Z", text: "苹果派怎么做" }, { sp: "user", ts: "2026-12-20T01:00:00.000Z", text: "第二条不该出现" }] };
const tlBlock = sm.formatSourceAutoBlock([tlHit], { maxChars: 120, maxBlockChars: 420 });
ok("auto 话题块：带待确认/方向/原文轮数，只给 1 条摘录，有页脚提示", tlBlock.includes("话题·日常/做饭·待确认") && tlBlock.includes("方向：日常") && tlBlock.includes("原文 2 轮") && (tlBlock.match(/↳/g) || []).length === 1 && !tlBlock.includes("第二条不该出现") && tlBlock.includes("不相关就忽略") && tlBlock.length <= 420, tlBlock.slice(0, 220));
if (fails.length) { console.log(`❌ source-recall：${pass} 过，${fails.length} 失败`); for (const f of fails) console.log("   - " + f); process.exit(1); }
console.log(`✅ source-recall：${pass} 项全过`);
fs.rmSync(TMP, { recursive: true, force: true });
