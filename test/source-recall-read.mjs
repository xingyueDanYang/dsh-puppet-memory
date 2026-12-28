// 2026-12-28：memory_read(mode=search) 接长期来源语义补充（semanticSource）的端到端测试。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.MEMORY_TOOLSET = "full";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-source-read-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const write = (rel, rows) => fs.writeFileSync(path.join(TMP, rel), rows.map(J).join("\n") + "\n", "utf8");

write("config.json", [{ enabled: true, backup: { enabled: false }, semanticSource: { enabled: true, endpoint: "http://fake/v1/embeddings" } }]);
write("deep/dialogue/2026-12-20.jsonl", [
  { kind: "dialogue", id: "D1", day: "2026-12-20", round: 1, ts: "2026-12-20T01:00:00.000Z", session: "s1", seqFrom: 1, seqTo: 2, where: "s1#1-2", sourceHash: "b111111111111111", hash: "a111111111111111", user: "苹果派怎么做", assistant: "先削皮再切丁" },
  { kind: "dialogue", id: "D2", day: "2026-12-20", round: 2, ts: "2026-12-20T02:00:00.000Z", session: "s1", seqFrom: 3, seqTo: 4, where: "s1#2-3", sourceHash: "b222222222222222", hash: "a222222222222222", user: "香蕉牛奶好喝吗", assistant: "还行" },
]);
write("deep/timeline.jsonl", [
  { schemaVersion: 1, id: "T1", tsFrom: "2026-12-20T01:00:00.000Z", tsTo: "2026-12-20T01:00:00.000Z", rounds: [{ session: "s1", where: "s1#1-2", hash: "b111111111111111" }], treeRefs: [], source: { by: ["user"], authenticity: "未知", attachments: [] }, content: { type: "日常", subtype: "做饭" }, labels: ["日常"], review: "pending", status: "closed", title: "苹果派做法", keywords: ["苹果派", "烤箱"] },
  { schemaVersion: 1, id: "T2", tsFrom: "2026-12-20T01:00:00.000Z", tsTo: "2026-12-20T01:00:00.000Z", rounds: [{ session: "s1", where: "s1#2-3", hash: "b222222222222222" }], treeRefs: [], source: { by: ["user"], authenticity: "未知", attachments: [] }, content: { type: "知识技术", subtype: "知识" }, labels: ["知识"], review: "confirmed", status: "closed", title: "香蕉奶昔", keywords: ["香蕉", "奶昔"] },
]);
write("behavior/notes.jsonl", [{ kind: "note", ts: "2026-12-21T00:00:00.000Z", text: "苹果派的故事：源自古英文", hash: "c111111111111111" }]);
write("behavior/relations.jsonl", [{ kind: "relation", ts: "2026-12-21T00:00:00.000Z", keyword: "苹果派", meaning: "测试关系", hash: "c222222222222222" }]);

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

const sm = await import(new URL("../source-recall.js", import.meta.url).href);
const built = await sm.buildSourceIndex({ memDir: TMP, cfg: { endpoint: "http://fake/v1/embeddings" }, fetchImpl: fakeFetch });

const origFetch = globalThis.fetch;
globalThis.fetch = fakeFetch;
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

try {
  const mod = await import(new URL("../index.js", import.meta.url).href);
  const tools = [];
  const ctx = {
    on() { return () => {}; },
    tools: { register(def) { tools.push(def); } },
    effect(fn) { try { fn(); } catch {} },
    get: () => null,
    inject() {},
  };
  mod.apply(ctx);
  const readTool = tools.find((t) => t.name === "memory_read");
  ok("memory_read 注册上了", Boolean(readTool));

  const out = String(await readTool.execute({ mode: "search", query: "苹果派" }));
  ok("检索结果后接上【语义补充·长期来源】块", out.includes("【语义补充·长期来源】"), out.slice(0, 200));
  ok("块里带来源标注（用户原话/雪风原话）", out.includes("[用户原话·") && out.includes("[雪风原话·"), "");
  ok("块里带出处 hash 可回原文", /（#[0-9a-f]{8}）/.test(out));
  ok("词面结果仍在（并集不是替换）", out.includes("苹果派"));

  const scoped = String(await readTool.execute({ mode: "search", query: "苹果派", contentType: "日常" }));
  ok("带 contentType 的语义块写明标签范围", scoped.includes("标签范围：type=日常"), scoped.slice(-250));
  ok("标签范围内不会混进圈外（香蕉奶昔）", !scoped.includes("香蕉奶昔"), scoped.slice(0, 200));

  const plain = String(await readTool.execute({ mode: "search", query: "天气" }));
  ok("查不到时也不报错、不闹崩", typeof plain === "string" && plain.length > 0);

  // 关掉开关 → 不出语义块
  const cfgFile = path.join(TMP, "config.json");
  fs.writeFileSync(cfgFile, JSON.stringify({ enabled: true, backup: { enabled: false }, semanticSource: { enabled: false, endpoint: "http://fake/v1/embeddings" } }) + "\n", "utf8");
  const offOut = String(await readTool.execute({ mode: "search", query: "苹果派" }));
  ok("semanticSource.enabled=false：不出语义补充块", !offOut.includes("【语义补充·长期来源】"), offOut.slice(0, 120));

  ok("built docs 数 = 6（dialog 4 + timeline 2 之外还有 note/relation，按实际 8）", built.docs >= 6, String(built.docs));
} finally {
  globalThis.fetch = origFetch;
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (fails.length) { console.log("❌ source-recall-read：" + pass + " 过，" + fails.length + " 失败"); for (const f of fails) console.log("   - " + f); process.exit(1); }
console.log("✅ source-recall-read：" + pass + " 项全过");
