// v0.37.1：工具注册契约——每个工具都必须声明 output（schema + render），否则真实宿主会拒收
// 这个测试是补 A-86 的：memory_rules 曾因漏 `output` 在 0.37.0 里注册失败，文档写了、工具却没有。
import fs from "node:fs";

// 测试要覆盖完整工具集：长尾默认是排队的，这里显式要全量。
process.env.MEMORY_TOOLSET = "full";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-tools-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 1200 }, backup: { enabled: false } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);

const tools = [];
const rejected = [];
const ctx = {
  on() {
    return () => {};
  },
  tools: {
    // 照真实宿主的校验来：没有 output { schema, render } 就拒收
    register(def) {
      if (!def || typeof def !== "object") {
        rejected.push({ name: "(空定义)", why: "不是对象" });
        return;
      }
      const hasOutput = def.output && def.output.schema && typeof def.output.render === "function";
      if (!hasOutput) {
        rejected.push({ name: def.name || "(无名)", why: 'must declare output { schema, render, presentationMeta? }' });
        return;
      }
      if (!def.name || !def.description) {
        rejected.push({ name: def.name || "(无名)", why: "缺 name 或 description" });
        return;
      }
      if (!def.parameters || def.parameters.type !== "object") {
        rejected.push({ name: def.name, why: "缺 parameters schema" });
        return;
      }
      tools.push(def);
    },
  },
  effect(fn) {
    try {
      fn();
    } catch {
      /* ignore */
    }
  },
  get: () => null,
  inject() {
    /* 不模拟 webServer */
  },
};

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  let applyErr = "";
  try {
    mod.apply(ctx);
  } catch (err) {
    applyErr = err?.message || String(err);
  }

  ok("apply 不抛异常", applyErr === "", applyErr);
  ok("没有被宿主契约拒收的工具", rejected.length === 0, rejected.map((r) => `${r.name}: ${r.why}`).join("；"));
  // 2026-11-22 QQ 通道拆除 -7；2026-11-24 工具合并 5 个（void→forget、cue→guide、identity→person、visibility→group、source→image）
  // 2026-12-04 加 memory_text（+1）
  // 2026-12-06 加 memory_hook（+1）
  // 2026-12-08 加 memory_todo（+1）→ 27
  // 2026-12-12 四个社交工具合并成 memory_social（people/person/group/circle，-3）→ 24
  // 2026-12-14 移除 people 名片（并入关系层），memory_social 现在只有 person/group/circle
  // 2026-12-12 三个运维工具合并成 memory_admin（stats/control/text，-2）→ 22
  // 2026-12-12 四个读取工具合并成 memory_read（search/locate/pickup/recall，-3）→ 19
  // 26 是经验预算不是宿主硬限（宿主对工具数没有上限），超了记在这里，不悄悄改。
  // 2026-12-09 工具开关 tools_toggle 是同一包的第二个组件（dsh-puppet-memory/toggle），
  // 由该组件自己注册，核心组件不注册 → 核心仍是 19；总工具数（两组件都开）20。
  ok("注册数量 = 18（memory_learn 2026-12-23 撤下）", tools.length === 18, `实际 ${tools.length}`);

  const names = tools.map((t) => t.name);
  for (const want of ["memory_rules", "memory_grants", "memory_opening", "memory_read", "memory_write", "memory_handoff", "memory_backup", "memory_admin", "memory_social"]) {
    ok(`注册了 ${want}`, names.includes(want));
  }
  for (const gone of ["memory_people", "memory_person", "memory_group", "memory_circle", "memory_stats", "memory_control", "memory_text", "memory_search", "memory_locate", "memory_pickup", "memory_recall"]) {
    ok(`旧工具 ${gone} 已从工具表删除`, !names.includes(gone));
  }

  const adminTool = tools.find((t) => t.name === "memory_admin");
  ok(
    "memory_admin 的 action 是三个旧工具的并集",
    JSON.stringify(adminTool?.parameters?.properties?.action?.enum) === JSON.stringify(["status", "doctor", "enable", "disable", "summary", "summarize", "inject", "recall", "text"]),
    JSON.stringify(adminTool?.parameters?.properties?.action?.enum),
  );
  for (const p of ["scope", "enabled", "mode", "minStrong", "maxLines", "showWeak", "profile", "text", "times", "sep", "session", "range", "role"]) {
    ok(`memory_admin 有参数 ${p}`, !!adminTool?.parameters?.properties?.[p]);
  }
  const adminStatus = await adminTool.execute({});
  ok("memory_admin 默认走 status", typeof adminStatus === "string" && adminStatus.includes("behavior/"), String(adminStatus).slice(0, 60));
  const adminText = await adminTool.execute({ action: "text" });
  ok("memory_admin action=text 走字数统计", String(adminText).includes("还没有可统计的回合"), String(adminText).slice(0, 60));
  const adminUnknown = await adminTool.execute({ action: "nope" });
  ok("memory_admin 未知 action 有回执", String(adminUnknown).startsWith("未知 action："), String(adminUnknown));
  ok("没有重复工具名", new Set(names).size === names.length);

  // 2026-12-21：为语义召回留空间——memory_write 的 17 个全会话零调用字段从 schema 删掉（实现/数据仍保留）
  const writeTool = tools.find((t) => t.name === "memory_write");
  const writePrunedFields = ["invalidFrom","changeKind","links","tools","cold","important","until","supersedes","cue","images","imageNames","audios","audioNames","transcripts","interactions","records","knowledge"];
  ok("memory_write 的零用分支已从 schema 删掉", writePrunedFields.every((k) => !(k in (writeTool?.parameters?.properties || {}))));
  ok("memory_write 常用字段还在", ["layer","text","hash","conflict","worklog","keyword","meaning","brief","source","quote","note","sourceKind","tags","aliases","state","proof","situation","judgment","basis","boundary","visual","triggers","maturity"].every((k) => !!(writeTool?.parameters?.properties?.[k])));
  ok("memory_write schema 瘦到 3000 字以内", JSON.stringify(writeTool?.parameters || {}).length < 3000, String(JSON.stringify(writeTool?.parameters || {}).length));

  // 关键：memory_rules 的参数能查规则册
  const socialTool = tools.find((t) => t.name === "memory_social");
  ok("memory_social 的 kind 是三选一", JSON.stringify(socialTool?.parameters?.properties?.kind?.enum) === JSON.stringify(["person", "group", "circle"]));
  for (const kindName of ["person", "group", "circle"]) {
    ok(`memory_social 支持 kind=${kindName}`, !!socialTool?.parameters?.properties?.kind?.enum?.includes(kindName));
  }
  const rulesTool = tools.find((t) => t.name === "memory_rules");
  ok("memory_rules 有 action 枚举", !!rulesTool && Array.isArray(rulesTool.parameters.properties.action.enum));
  ok("memory_rules 有 output.schema", !!rulesTool?.output?.schema);

  // 0.66.0：四个读取工具收成 memory_read；2026-12-21 夜把零调用的 pickup 和未用参数从 schema 删掉（实现留着）
  const readTool = tools.find((t) => t.name === "memory_read");
  ok("memory_read 的 mode 是三选一（pickup 从 schema 撤下）", JSON.stringify(readTool?.parameters?.properties?.mode?.enum) === JSON.stringify(["search", "locate", "recall"]), JSON.stringify(readTool?.parameters?.properties?.mode?.enum));
  ok("memory_read 的 mode 必填", JSON.stringify(readTool?.parameters?.required) === JSON.stringify(["mode"]), JSON.stringify(readTool?.parameters?.required));
  for (const p of ["query", "layer", "layers", "since", "until", "limit", "includeVoided"]) {
    ok(`memory_read 有 search 参数 ${p}`, !!readTool?.parameters?.properties?.[p]);
  }
  for (const p of ["hash", "keyword", "context", "page"]) {
    ok(`memory_read 有 locate 参数 ${p}`, !!readTool?.parameters?.properties?.[p]);
  }
  const readPruned = ["asOf","status","kind","tag","minScore","includeEnded","includeSoft","scope","personId","groupId","ref","before","after","days","maxChars"];
  ok("memory_read 的 15 个零用参数已从 schema 删掉", readPruned.every((k) => !(k in (readTool?.parameters?.properties || {}))));
  for (const p of ["session", "seqFrom", "seqTo"]) {
    ok(`memory_read 有 recall 参数 ${p}`, !!readTool?.parameters?.properties?.[p]);
  }
  const readUnknown = await readTool.execute({ mode: "nope" });
  ok("memory_read 未知 mode 有回执", String(readUnknown).startsWith("未知 mode："), String(readUnknown));
  const readLocate = await readTool.execute({ mode: "locate" });
  ok("memory_read mode=locate 无参数时给回执", String(readLocate).includes("需要 hash 或 keyword"), String(readLocate).slice(0, 60));
  const readPickup = await readTool.execute({ mode: "pickup" });
  ok("旧 pickup 实现没删（只是不在 schema 里，老调用仍能读回）", String(readPickup).includes("【读回记忆】"), String(readPickup).slice(0, 40));

  // 每个工具的 output.render 都真的能渲染一次（拿空值试，不许抛）
  let renderThrown = "";
  for (const t of tools) {
    try {
      t.output.render({}, null);
    } catch (err) {
      renderThrown = `${t.name}: ${err?.message || err}`;
      break;
    }
  }
  ok("所有 output.render 用空值也不抛", renderThrown === "", renderThrown);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

if (fails.length) {
  console.log(`❌ tool-contract：${pass} 过，${fails.length} 失败`);
  for (const f of fails) console.log(`   - ${f}`);
  process.exit(1);
}
console.log(`✅ tool-contract：${pass} 项全过`);
