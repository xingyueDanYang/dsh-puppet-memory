// 2026-12-21：语义召回接线测试——假宿主跑真 apply + pre-step，确认开关和注入块。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.MEMORY_TOOLSET = "full";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic-inject-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
fs.writeFileSync(path.join(TMP, "config.json"), J({ enabled: true, backup: { enabled: false }, inject: { maxChars: 2000, mode: "first-step" }, semanticRecall: { enabled: true, threshold: 0.5, endpoint: "http://fake/v1/embeddings", timeoutMs: 1000 } }), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user.jsonl"), J({ kind: "user", keyword: "饮食", text: "不能吃辣", hash: "u000000000000001" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "semantic-index.jsonl"), J({ layer: "user", id: "u000000000000001", title: "饮食", text: "饮食：不能吃辣", vec: [1, 0, 0, 0] }) + "\n", "utf8");

let fetchCalls = 0;
globalThis.fetch = async (url) => {
  if (String(url).includes("/v1/embeddings")) { fetchCalls += 1; return { ok: true, status: 200, json: async () => ({ data: [{ embedding: [1, 0, 0, 0] }] }) }; }
  throw new Error("unexpected fetch: " + url);
};

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

const handlers = new Map(); const tools = [];
const ctx = {
  handlers, toolList: tools,
  on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; },
  tools: { register: (d) => tools.push(d) },
  effect(fn) { try { fn(); } catch {} },
  inject() {},
  agentDefaultModel: { currentSelection: () => ({ provider: "fake", model: "fake-model" }) },
  get() { return null; },
};
let applyErr = ""; try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply() 不抛异常", !applyErr, applyErr);
const rawPreStep = handlers.get("agent/pre-step")?.[0];
ok("pre-step 注册上了", typeof rawPreStep === "function");

const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
const say = (decision) => (decision?.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""))).join("\n");
async function turn(agent, text) {
  const messages = [{ id: "m-" + Math.random(), role: "user", content: [{ type: "text", text }] }];
  const decision = await rawPreStep({ agent, signal: undefined, messages }, async () => ({ kind: "enter", messages }));
  return say(decision);
}

const a1 = mkAgent("semantic-s1");
const warm = await turn(a1, "热身一句");
ok("首轮 cardsOnly 不注入语义候选", !warm.includes("语义候选"), warm.slice(0, 120));
ok("首轮不调用 embedding", fetchCalls === 0, "calls=" + fetchCalls);
const got = await turn(a1, "我吃不了辣");
ok("第二轮语义过阈值：注入【记忆·语义候选】", got.includes("【记忆·语义候选】"), got.slice(0, 300));
ok("候选块含条目正文与 hash", got.includes("不能吃辣") && got.includes("u0000000"), got.slice(-200));
ok("候选块标明只是候选", got.includes("只是候选") && got.includes("不相关就忽略"));
ok("调用了 embedding 一次", fetchCalls === 1, "calls=" + fetchCalls);

// 关掉开关→新会话不调、不是候选
const cfgPath = path.join(TMP, "config.json"); const c = JSON.parse(fs.readFileSync(cfgPath, "utf8")); c.semanticRecall.enabled = false; fs.writeFileSync(cfgPath, J(c), "utf8");
const c0 = fetchCalls; const a2 = mkAgent("semantic-s2");
await turn(a2, "热身一句");
const got2 = await turn(a2, "我吃不了辣");
ok("关掉开关：不注入、不发请求", !got2.includes("语义候选") && fetchCalls === c0, "calls=" + fetchCalls);

if (fails.length) { console.error("✗ semantic-inject：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ semantic-inject：" + pass + " 项全部通过");
process.exit(0);
