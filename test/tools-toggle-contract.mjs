// v0.63.0：第二个组件（dsh-puppet-memory/toggle）的注册契约。
// 起因：把 tools_toggle 从核心组件拆成独立组件后，test/ 里没有任何测试执行新导出的 apply，
// 等于这块没有保护（小狐狸 2026-12-09 审出来的）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-toggle-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.DSH_HOME = TMP;

const mod = await import(new URL("../tools-toggle.js", import.meta.url).href);
const { apply, registerToolsToggle, name } = mod;

let pass = 0;
const fails = [];
function ok(标题, 条件, 细节) {
  if (条件) {
    pass += 1;
    console.log("  ✓ " + 标题);
  } else {
    fails.push(标题 + (细节 ? "：" + 细节 : ""));
    console.log("  ✗ " + 标题 + (细节 ? "：" + 细节 : ""));
  }
}

console.log("[工具开关组件契约]");

ok("apply 就是 registerToolsToggle", apply === registerToolsToggle);
ok("模块名不改（tools-toggle）", name === "tools-toggle", String(name));

// 1) 正常挂载：恰好注册一个工具，且字段齐全
const tools = [];
const logged = [];
const ctx = {
  logger: { info: (m) => logged.push(["info", m]), error: (m) => logged.push(["error", m]) },
  tools: { register: (def) => tools.push(def) },
};
apply(ctx);

ok("恰好注册 1 个工具", tools.length === 1, "实际 " + tools.length);
const def = tools[0] || {};
ok("工具名是 tools_toggle", def.name === "tools_toggle", String(def.name));
ok("有 description", typeof def.description === "string" && def.description.length > 20);
ok("parameters 带 mode 且必填", def.parameters?.properties?.mode && (def.parameters?.required || []).includes("mode"));
ok(
  "mode 枚举齐全",
  JSON.stringify(def.parameters?.properties?.mode?.enum || []) ===
    JSON.stringify(["basic", "chat", "work", "memory-tail", "catalog", "open", "status"]),
  JSON.stringify(def.parameters?.properties?.mode?.enum),
);
ok("有 output.schema（宿主会拒收没有的）", !!def.output?.schema);
ok("有 output.render", typeof def.output?.render === "function");
ok("有 execute", typeof def.execute === "function");
ok("挂载成功时记了 info 日志", logged.some(([lv]) => lv === "info"));

// 2) 挂载失败：不能静默——要记 error 日志、并且把异常原样抛出去
const 坏ctx = {
  logger: { info() {}, error: (m) => logged.push(["error", m]) },
  tools: {
    register() {
      throw new Error("宿主拒收");
    },
  },
};
let 抛出 = null;
try {
  apply(坏ctx);
} catch (error) {
  抛出 = error;
}
ok("注册失败会抛出去（不吞异常）", !!抛出 && /宿主拒收/.test(String(抛出.message)));
ok(
  "注册失败会记 error 日志",
  logged.some(([lv, m]) => lv === "error" && String(m).includes("注册失败")),
  JSON.stringify(logged.filter(([lv]) => lv === "error")),
);

// 3) basic：只挡「不用」组，常用工具留下；catalog 按前缀归组
const 定义 = [
  { name: "bili_search" },
  { name: "video_index" },
  { name: "audio_analyze" },
  { name: "memory_write" },
  { name: "memory_read" },
  { name: "memory_forget" },
  { name: "memory_social" },
  { name: "memory_learn" },
  { name: "memory_lorebook" },
  { name: "tools_toggle" },
];
const 遮罩 = [];
const 本组工具 = [];
const ctx2 = {
  logger: { info() {}, error() {} },
  tools: { register: (d) => 本组工具.push(d), getAll: () => 定义 },
};
apply(ctx2);
const 开关2 = 本组工具[0];
const exec = { agent: { id: "t1", ctx: { tools: { restrict: (o) => { 遮罩.push(o.deny); return () => {}; } } } } };
const r1 = await 开关2.execute({ mode: "basic" }, exec);
ok("basic 返回 ok", r1.ok === true, JSON.stringify(r1));
ok("basic 只挡不用组", 遮罩[0].includes("bili_search") && 遮罩[0].includes("video_index") && 遮罩[0].includes("audio_analyze"), JSON.stringify(遮罩[0]));
ok("basic 不挡常用", !遮罩[0].includes("memory_write") && !遮罩[0].includes("tools_toggle"), JSON.stringify(遮罩[0]));
const r2 = await 开关2.execute({ mode: "catalog" }, exec);
ok("catalog 按组列出", String(r2.message).includes("bili_") && String(r2.message).includes("个"), String(r2.message).slice(0, 200));
ok("catalog 不逐个铺开", !String(r2.message).includes("bili_search："), String(r2.message).slice(0, 200));

// 4) 前缀命中的一律收起：使用记录不再把工具提升回常用组（子代理用过也不行）
const 使用记录 = path.join(TMP, "tools-toggle-usage.json");
fs.writeFileSync(
  使用记录,
  JSON.stringify({
    bili_search: { n: 1, last: Date.now() },
    video_index: { n: 1, last: Date.now() - 8 * 86400000 },
  }),
  "utf8",
);
const r3 = await 开关2.execute({ mode: "basic" }, exec);
const 最新遮罩 = 遮罩[遮罩.length - 1];
ok("用过一次的 bili_search 仍被挡", 最新遮罩.includes("bili_search"), JSON.stringify(最新遮罩));
ok("8 天没用的 video_index 也在不用组", 最新遮罩.includes("video_index"), JSON.stringify(最新遮罩));
ok("basic 消息说明不会自动回来", String(r3.message).includes("不会") && String(r3.message).includes("open"), String(r3.message));

// 5) 持久化：新会话 assemble 时按上次的 basic 自动恢复遮罩
const 钩子 = [];
const ctx3 = {
  logger: { info() {}, error() {} },
  tools: { register() {}, getAll: () => 定义 },
  on: (name, fn) => 钩子.push([name, fn]),
};
apply(ctx3);
const 持久钩子 = 钩子.find(([n]) => n === "system-prompt/assemble");
ok("注册了 system-prompt/assemble 钩子", !!持久钩子);
const deny3 = [];
const agent3 = { id: "t3", ctx: { tools: { restrict: (o) => { deny3.push(o.deny); return () => {}; } } } };
let nextRan = false;
const out3 = await 持久钩子[1]({}, { agent: agent3 }, async () => { nextRan = true; return { ok: 1 }; });
ok("持久恢复会套 basic 遮罩", deny3.length === 1 && deny3[0].includes("video_index"), JSON.stringify(deny3));
ok("近用过的 bili_search 仍挡", deny3[0] && deny3[0].includes("bili_search"), JSON.stringify(deny3));
ok("assemble 继续执行", nextRan && out3?.ok === 1);
const r4 = await 开关2.execute({ mode: "memory-tail" }, exec);
const deny4 = 遮罩[遮罩.length - 1];
ok("memory-tail 返回 ok", r4.ok === true && r4.mode === "memory-tail", JSON.stringify(r4));
ok("memory-tail 只挡低频记忆长尾，不挡核心", deny4.includes("memory_social") && deny4.includes("memory_lorebook") && !deny4.includes("memory_read") && !deny4.includes("memory_write") && !deny4.includes("tools_toggle"), JSON.stringify(deny4));
ok("memory-tail 说明可 open 放回", String(r4.message).includes("open") && String(r4.message).includes("memory_read"), String(r4.message).slice(0, 200));
const r5 = await 开关2.execute({ mode: "open", names: "memory_social" }, exec);
ok("open 后 memory_social 放回，memory_lorebook 仍挡", r5.ok === true && 遮罩[遮罩.length - 1].join(",") === "memory_lorebook", JSON.stringify(r5));
let st = null; try { st = JSON.parse(fs.readFileSync(path.join(TMP, "tools-toggle.json"), "utf8")); } catch {}
ok("open 后状态仍记 memory-tail（不是 chat）", st && st.mode === "memory-tail" && st.hidden === 1, JSON.stringify(st));

fs.rmSync(TMP, { recursive: true, force: true });

if (fails.length) {
  console.log("\n❌ 失败 " + fails.length + " 项：");
  for (const f of fails) console.log("  - " + f);
  process.exit(1);
}
console.log("\n✅ 全部通过（" + pass + " 项）");
