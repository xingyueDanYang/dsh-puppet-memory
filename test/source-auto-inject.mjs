// 2026-12-29：每轮自动「顺手取回」接长期来源（semanticSource.auto）的端到端测试。
// 假宿主跑真 apply + pre-step：验证只在新用户消息算一次、闸门（短句/回声/阈值）、开关、注入内容。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.MEMORY_TOOLSET = "full";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-source-auto-inject-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const write = (rel, rows) => fs.writeFileSync(path.join(TMP, rel), rows.map(J).join("\n") + "\n", "utf8");

const cfg = { enabled: true, backup: { enabled: false }, inject: { maxChars: 2000, mode: "first-step" }, semanticSource: { enabled: true, endpoint: "http://fake/v1/embeddings", timeoutMs: 1000, auto: { enabled: true } } };
fs.writeFileSync(path.join(TMP, "config.json"), J(cfg), "utf8");
write("deep/dialogue/2026-12-20.jsonl", [
  { kind: "dialogue", id: "D1", day: "2026-12-20", round: 1, ts: "2026-12-20T01:00:00.000Z", session: "s1", seqFrom: 1, seqTo: 2, where: "s1#1-2", sourceHash: "b111111111111111", hash: "a111111111111111", user: "上次说的苹果派配方是先削皮再切丁", assistant: "对，苹果派要放肉桂粉。" },
]);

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
const fakeEmbed = async (url, opt = {}) => {
  const b = JSON.parse((opt && opt.body) || "{}");
  const input = Array.isArray(b.input) ? b.input : [b.input];
  return { ok: true, status: 200, json: async () => ({ data: input.map((t) => ({ embedding: vecFor(t) })) }) };
};

const sm = await import(new URL("../source-recall.js", import.meta.url).href);
const built = await sm.buildSourceIndex({ memDir: TMP, cfg: { endpoint: "http://fake/v1/embeddings" }, fetchImpl: fakeEmbed });

let fetchCalls = 0;
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opt) => {
  if (String(url).includes("/v1/embeddings")) { fetchCalls += 1; return fakeEmbed(url, opt); }
  throw new Error("unexpected fetch: " + url);
};

function vecHalf(text) { return [0.5, 0.5, 0.5, 0.5]; }
const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };
const HDR = "【记忆·语义候选·长期来源】";

try {
  const handlers = new Map(); const tools = [];
  const realCtx = {
    handlers,
    tools: { register(def) { tools.push(def); } },
    on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; },
    effect(fn) { try { fn(); } catch {} },
    inject() {},
    agentDefaultModel: { currentSelection: () => ({ provider: "fake", model: "fake-model" }) },
    get() { return null; },
  };
  let applyErr = ""; try { mod.apply(realCtx); } catch (err) { applyErr = err?.message || String(err); }
  ok("apply() 不抛异常", !applyErr, applyErr);
  const rawPreStep = handlers.get("agent/pre-step")?.[0];
  ok("pre-step 注册上了", typeof rawPreStep === "function");

  const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
  const say = (decision) => (decision?.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""))).join("\n");
  async function turn(agent, text, mid = "m-" + Math.random()) {
    const messages = [{ id: mid, role: "user", content: [{ type: "text", text }] }];
    const decision = await rawPreStep({ agent, signal: undefined, messages }, async () => ({ kind: "enter", messages }));
    return say(decision);
  }

  const a1 = mkAgent("auto-s1");
  const warm = await turn(a1, "你好呀");
  ok("首轮 cardsOnly：不带长期来源候选，也不调 embedding", !warm.includes(HDR) && fetchCalls === 0, "calls=" + fetchCalls);

  const APPLE_MID = "m-apple-1";
  const got = await turn(a1, "苹果派到底怎么做才好吃", APPLE_MID);
  ok("新用户消息过阈值：注入长期来源小候选", got.includes(HDR), got.slice(0, 200));
  ok("候选带来源/日期/hash/原文摘录", got.includes("[用户原话·2026-12-20]") && got.includes("苹果派配方") && got.includes("#a1111111"), got.slice(-260));
  ok("候选块写明只是候选、不相关就忽略", got.includes("只是候选，可能不相关") && got.includes("不相关就忽略"));
  ok("这一轮 embedding 只调一次（batch，多单元一次请求）", fetchCalls === 1, "calls=" + fetchCalls);
  const seg = got.slice(got.indexOf(HDR));
  const block = seg.slice(0, seg.indexOf("（不相关就忽略；要细看用 memory_read）") + "（不相关就忽略；要细看用 memory_read）".length);
  ok("注入的候选块 ≤420 字、只带 1 条", block.length > 0 && block.length <= 420 && (block.match(/^1\. /gm) || []).length === 1 && !/^2\. /m.test(block), String(block.length));

  // 同一条用户消息的后续 step（工具往返）：不该再嵌、不该再给候选
  const again = await turn(a1, "苹果派到底怎么做才好吃", APPLE_MID);
  ok("同一句用户消息的后续 step：不再调 embedding", fetchCalls === 1, "calls=" + fetchCalls);
  ok("同一句用户消息的后续 step：不再出现手动块头", !again.includes(HDR));

  const short = await turn(a1, "好的");
  ok("短句/寒暄：不调 embedding、不带候选", !short.includes(HDR) && fetchCalls === 1, "calls=" + fetchCalls);

  const echo = await turn(a1, "上次说的苹果派配方是先削皮再切丁");
  ok("回声（最高分就是原话复述）：调了 embedding 但不带候选", echo.includes(HDR) === false && fetchCalls === 2, "calls=" + fetchCalls);

  const below = await turn(a1, "随便聊点别的完全无关的话题");
  ok("低于 0.78：不带候选", !below.includes(HDR) && fetchCalls === 3, "calls=" + fetchCalls);

  // 关掉 auto 开关 → 新会话不调、不带
  const c2 = JSON.parse(fs.readFileSync(path.join(TMP, "config.json"), "utf8"));
  c2.semanticSource.auto = { enabled: false };
  fs.writeFileSync(path.join(TMP, "config.json"), J(c2), "utf8");
  const a2 = mkAgent("auto-s2");
  await turn(a2, "你好呀");
  const off = await turn(a2, "苹果派到底怎么做才好吃");
  ok("auto.enabled=false：不注入、不调 embedding", !off.includes(HDR) && fetchCalls === 3, "calls=" + fetchCalls);

  ok("built index 有对话块（>=2）", built.docs >= 2, String(built.docs));
} finally {
  globalThis.fetch = origFetch;
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (fails.length) { console.error("✗ source-auto-inject：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ source-auto-inject：" + pass + " 项全部通过");
process.exit(0);
