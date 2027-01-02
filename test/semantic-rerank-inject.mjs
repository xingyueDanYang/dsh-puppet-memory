// 2027-01-02：语义候选重排接线测试——假宿主跑真 apply + pre-step，确认开关、调用顺序和注入块。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.MEMORY_TOOLSET = "full";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-semantic-rerank-inject-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
fs.writeFileSync(path.join(TMP, "config.json"), J({
  enabled: true, backup: { enabled: false }, inject: { maxChars: 2000, mode: "first-step" },
  semanticRerank: { enabled: true, endpoint: "http://fake/v1/embeddings", timeoutMs: 1000, rerankTimeoutMs: 1000, expand: { enabled: true, count: 3, timeoutMs: 1000, maxTokens: 100 } },
}), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user.jsonl"), J({ kind: "user", keyword: "饮食", text: "不能吃辣", hash: "u000000000000001" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "user-profile.md"), "- 饮食：不吃辣、不抽烟。〔出处：#91f9336f；状态：confirmed；verifiedAt：2026-12-31〕\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "semantic-index.jsonl"), J({ layer: "user", id: "u000000000000001", title: "饮食", text: "饮食：不能吃辣", vec: [1, 0, 0, 0] }) + "\n", "utf8");

let embedCalls = 0;
globalThis.fetch = async (url) => {
  if (String(url).includes("/v1/embeddings")) {
    embedCalls += 1;
    return { ok: true, status: 200, json: async () => ({ data: [{ embedding: [1, 0, 0, 0] }] }) };
  }
  throw new Error("unexpected fetch: " + url);
};

// 假宿主 llm：只要 resolveCallConfig / prepareCall / stream(text-delta|finish)
const llmPrompts = [];
async function* fakeStream(request) {
  const prompt = (request.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((c) => c.text || "").join("") : String(m.content || ""))).join("\n");
  llmPrompts.push(prompt);
  let text = "";
  if (prompt.includes("该不该找")) text = JSON.stringify({ need: !prompt.includes("帮我把这个文件压缩"), reason: "测试判官" });
  else if (prompt.includes("扩写助手")) text = JSON.stringify({ expansions: ["吃不了辣的零食", "辣的都不能吃"] });
  else if (prompt.includes("重排员")) text = prompt.includes("今天天气") ? JSON.stringify({ pick: 0 }) : JSON.stringify({ pick: 1 });
  yield { type: "text-delta", text };
  yield { type: "finish", reason: { kind: "stop" } };
}
const fakeLlm = {
  async resolveCallConfig(base) { return base; },
  async prepareCall(base) { return { stream: (req) => fakeStream(req) }; },
};

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

const handlers = new Map(); const tools = [];
const ctx = {
  handlers, toolList: tools,
  on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; },
  tools: { register: (d) => tools.push(d) },
  effect(fn) { try { fn(); } catch {} },
  inject() {},
  agentDefaultModel: { currentSelection: () => ({ provider: "fake", model: "fake-model" }) },
  get(key) { if (key === "llm") return fakeLlm; return null; },
};
let applyErr = ""; try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply() 不抛异常", !applyErr, applyErr);
const rawPreStep = handlers.get("agent/pre-step")?.[0];
ok("pre-step 注册上了", typeof rawPreStep === "function");
ok("功能开关列表不再列 semanticRerank（开关搬到插件页组件）", !(mod.featuresView?.().items || []).some((x) => x.id === "semanticRerank"));

const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
const say = (decision) => (decision?.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""))).join("\n");
async function turn(agent, text) {
  const messages = [{ id: "m-" + Math.random(), role: "user", content: [{ type: "text", text }] }];
  const decision = await rawPreStep({ agent, signal: undefined, messages }, async () => ({ kind: "enter", messages }));
  return say(decision);
}

// 组件还没加载（插件页里被关/被移除）→ 即使 config 没问题，也不跑重排
const a0 = mkAgent("rerank-s0");
await turn(a0, "热身一句");
const gotOff = await turn(a0, "那个东西叫什么来着");
ok("组件没加载：不注入、不调模型", !gotOff.includes("语义候选·重排") && llmPrompts.length === 0 && embedCalls === 0, "llm=" + llmPrompts.length + " emb=" + embedCalls);

// 插件页的独立组件：加载 → 激活主插件 pre-step 里的重排块
const comp = await import(new URL("../semantic-rerank-component.js", import.meta.url).href);
let compErr = ""; try { comp.apply(ctx); } catch (err) { compErr = err?.message || String(err); }
ok("组件 apply 不抛异常", !compErr, compErr);
ok("组件加载后语义重排激活", mod.isSemanticRerankComponentActive?.() === true);

const a1 = mkAgent("rerank-s1");
const warm = await turn(a1, "热身一句");
ok("首轮 cardsOnly：不注入、不调嵌入、不调模型", !warm.includes("语义候选·重排") && embedCalls === 0 && llmPrompts.length === 0, "emb=" + embedCalls + " llm=" + llmPrompts.length);
const got = await turn(a1, "那个东西叫什么来着");
ok("新用户消息：注入【记忆·语义候选·重排】", got.includes("【记忆·语义候选·重排】"), got.slice(-300));
ok("块里有正文与 hash、写明只是候选", got.includes("不能吃辣") && got.includes("#u0000000") && got.includes("只是候选") && got.includes("不是字面命中"));
ok("判官→扩写→重排：这轮调三次模型", llmPrompts.length === 3, "llm=" + llmPrompts.length);
ok("第一判官、第二扩写（含原话）、第三重排（带候选和画像）", llmPrompts[0].includes("该不该找") && llmPrompts[0].includes("那个东西叫什么来着") && llmPrompts[1].includes("扩写助手") && llmPrompts[1].includes("那个东西叫什么来着") && llmPrompts[2].includes("重排员") && llmPrompts[2].includes("【候选】") && llmPrompts[2].includes("[1] 标题：饮食") && llmPrompts[2].includes("【用户画像·供参考】") && llmPrompts[2].includes("不吃辣、不抽烟"), llmPrompts[2].slice(0, 160));

const before = llmPrompts.length;
const got2 = await turn(a1, "今天天气挺好的呀");
ok("重排选 0：这轮不带重排块", !got2.includes("语义候选·重排"));
ok("选 0 那轮仍调了三次模型", llmPrompts.length === before + 3, "llm=" + llmPrompts.length);

const beforeS = llmPrompts.length; const eS = embedCalls;
const gotShort = await turn(a1, "重启好了");
ok("短句闸：重启好了（4 实字）不跑、不调模型、不嵌", !gotShort.includes("语义候选·重排") && llmPrompts.length === beforeS && embedCalls === eS, "llm=" + llmPrompts.length + " emb=" + embedCalls);

const beforeJ = llmPrompts.length; const eJ = embedCalls;
const gotJ = await turn(a1, "帮我把这个文件压缩一下");
ok("判官说不用：只调判官一次、不嵌、不带块", !gotJ.includes("语义候选·重排") && llmPrompts.length === beforeJ + 1 && embedCalls === eJ && llmPrompts[beforeJ].includes("该不该找"), "llm=" + llmPrompts.length + " emb=" + embedCalls);

// 关掉开关 → 新会话不调、不注入
const cfgPath = path.join(TMP, "config.json"); const c = JSON.parse(fs.readFileSync(cfgPath, "utf8")); c.semanticRerank.enabled = false; fs.writeFileSync(cfgPath, J(c), "utf8");
const before2 = llmPrompts.length; const e2 = embedCalls;
const a2 = mkAgent("rerank-s2");
await turn(a2, "热身一句");
const got3 = await turn(a2, "那个东西叫什么来着");
ok("关掉开关：不注入、不调模型、不嵌", !got3.includes("语义候选·重排") && llmPrompts.length === before2 && embedCalls === e2, "llm=" + llmPrompts.length);


// 2027-01-02：组件在插件页「包含的组件」里的显示名/说明——宿主按 <specifier>/locale/{zh,en}.json 读
{
  const zh = JSON.parse(fs.readFileSync(new URL("../semantic-rerank/locale/zh.json", import.meta.url), "utf8"));
  const en = JSON.parse(fs.readFileSync(new URL("../semantic-rerank/locale/en.json", import.meta.url), "utf8"));
  const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  ok("组件 locale：zh 有中文 title/description", zh.meta && zh.meta.title === "语义候选重排" && typeof zh.meta.description === "string" && zh.meta.description.length > 6, JSON.stringify(zh.meta));
  ok("组件 locale：en 有英文 title/description", en.meta && en.meta.title === "Semantic Rerank" && typeof en.meta.description === "string" && en.meta.description.length > 10, JSON.stringify(en.meta));
  ok("package.json：exports/files 都含 ./semantic-rerank/locale/*.json", pkg.exports["./semantic-rerank/locale/*.json"] === "./semantic-rerank/locale/*.json" && pkg.files.includes("semantic-rerank/locale/*.json"), String(pkg.exports["./semantic-rerank/locale/*.json"]));
}

if (fails.length) { console.error("✗ semantic-rerank-inject：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ semantic-rerank-inject：" + pass + " 项全部通过");
process.exit(0);
