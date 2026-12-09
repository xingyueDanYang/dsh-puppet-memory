// v0.62.1：第二个组件（dsh-puppet-memory/toggle）的注册契约。
// 起因：把 tools_toggle 从核心组件拆成独立组件后，test/ 里没有任何测试执行新导出的 apply，
// 等于这块没有保护（小狐狸 2026-12-09 审出来的）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-toggle-"));
process.env.DSH_MEMORY_DIR = TMP;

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
    JSON.stringify(["chat", "work", "catalog", "open", "status"]),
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

fs.rmSync(TMP, { recursive: true, force: true });

if (fails.length) {
  console.log("\n❌ 失败 " + fails.length + " 项：");
  for (const f of fails) console.log("  - " + f);
  process.exit(1);
}
console.log("\n✅ 全部通过（" + pass + " 项）");
