// 2026-11-25：流程提醒类笔记绑定工具（方案 A：按会话可用工具触发）
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-notetools-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { buildToolNotesInjection, availableToolNames, clampToolsList, dedupeBlocks } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

const long = "长".repeat(300);
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), [
  { kind: "note", ts: "2026-11-24T10:00:00.000Z", text: "改面板时读接口先 curl GET 再交付", tools: ["run_code"], hash: "t1" },
  { kind: "note", ts: "2026-11-24T11:00:00.000Z", text: "发版脚本冷却期内要 --critical 并留痕", tools: ["dsh-gitbash"], hash: "t2" },
  { kind: "note", ts: "2026-11-24T12:00:00.000Z", text: "普通笔记没有绑定工具", hash: "t3" },
  { kind: "note", ts: "2026-11-24T13:00:00.000Z", text: "这条已经标废不该出现", tools: ["run_code"], voided: { at: "2026-11-24T14:00:00.000Z", reason: "x" }, hash: "t4" },
  { kind: "note", ts: "2026-11-24T14:00:00.000Z", text: long, tools: ["run_code"], hash: "t5" },
].map((r) => JSON.stringify(r)).join("\n") + "\n");
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), [
  { kind: "relation", ts: "2026-11-24T10:00:00.000Z", keyword: "发布", meaning: "发版前先跑预检", tools: ["edit"], hash: "r1" },
].map((r) => JSON.stringify(r)).join("\n") + "\n");

const cfg = { recall: { availableTools: [] } };

// ---- ① 命中可用工具 → 出现在注入文本 ----
const text1 = buildToolNotesInjection(cfg, ["run_code", "edit"]);
ok("① 命中 run_code 的流程提醒出现", text1.includes("读接口先 curl GET"), text1.slice(0, 60));
ok("① 标题是【流程提醒】", text1.startsWith("【流程提醒】"), text1.slice(0, 12));
ok("① 块尾有「不相关可以忽略」", text1.includes("不相关可以忽略"));

// ---- ② 工具不匹配 → 不出现 ----
const text2 = buildToolNotesInjection(cfg, ["edit"]);
ok("② 只有 edit 时不出现 run_code 那条", !text2.includes("读接口先 curl GET"), text2.slice(0, 60));
ok("② 只有 edit 时出现绑 edit 的关系条目", text2.includes("发版前先跑预检"));

// ---- ③ 无 tools 的条目不参与 ----
ok("③ 无 tools 的笔记不出现", !text1.includes("普通笔记没有绑定工具") && !text2.includes("普通笔记没有绑定工具"));

// ---- ④ 同会话第二次不再出现（复用 dedupeBlocks）----
const msg = { role: "assistant", content: text1 };
const first = dedupeBlocks("s-dup", [["note_tools", msg]]);
const second = dedupeBlocks("s-dup", [["note_tools", msg]]);
ok("④ 第一次注入有内容", first.length === 1 && String(first[0].content || first[0]).includes("读接口"), JSON.stringify(first.length));
ok("④ 同会话第二次被去重", second.length === 0, JSON.stringify(second.length));
const other = dedupeBlocks("s-other", [["note_tools", msg]]);
ok("④ 另一个会话不受影响", other.length === 1, JSON.stringify(other.length));

// ---- ⑤ 前缀匹配 ----
const text3 = buildToolNotesInjection(cfg, ["dsh-gitbash-shell"]);
ok("⑤ dsh-gitbash 前缀命中 dsh-gitbash-shell", text3.includes("冷却期内要 --critical"), text3.slice(0, 60));

// ---- ⑥ fallback 为空 → 不触发 ----
ok("⑥ 空工具清单不触发", buildToolNotesInjection(cfg, []) === "");
ok("⑥ 没有可匹配工具也不触发", buildToolNotesInjection(cfg, ["some_other_tool"]) === "");

// ---- ⑦ 标废条目跳过 ----
ok("⑦ 标废的流程提醒不出现", !text1.includes("已经标废不该出现"));

// ---- ⑧ 每条 ≤200 字 ----
const line = text1.split("\n").find((l) => l.startsWith("· 长")) || "";
ok("⑧ 每条截到 200 字", line.length <= 202, String(line.length));

// ---- ⑨ 工具清单来源：ctx.tools.getAll 优先，其次配置兜底 ----
const ctx = { tools: { getAll: () => [{ name: "run_code" }, { name: "Edit" }] } };
ok("⑨ 从 ctx.tools.getAll 拿到清单（小写归一）", JSON.stringify(availableToolNames(ctx, cfg)) === JSON.stringify(["run_code", "edit"]), JSON.stringify(availableToolNames(ctx, cfg)));
ok("⑨ 拿不到时用配置兜底", JSON.stringify(availableToolNames({}, { recall: { availableTools: ["bash"] } })) === JSON.stringify(["bash"]));
ok("⑨ 都没有时为空（不伪造）", availableToolNames({}, { recall: {} }).length === 0);
const agent = { id: "a1" };
const ctxAgent = { tools: { getAll: (scope) => (scope === agent ? [{ name: "Run_Code" }] : [{ name: "edit" }]) } };
ok("⑨ 有 agent 时按 agent 取", JSON.stringify(availableToolNames(ctxAgent, cfg, agent)) === JSON.stringify(["run_code"]));

// ---- ⑩ clampToolsList：去重 / 小写 / 上限 6 ----
ok("⑩ 去重并小写", JSON.stringify(clampToolsList(["Run_Code", "run_code", "Bash"])) === JSON.stringify(["run_code", "bash"]), JSON.stringify(clampToolsList(["Run_Code", "run_code", "Bash"])));
ok("⑩ 上限 6", clampToolsList(["a", "b", "c", "d", "e", "f", "g", "h"]).length === 6);

if (fails.length) {
  console.log("✗ note-tools：" + pass + " 通过，" + fails.length + " 失败");
  for (const f of fails) console.log("  - " + f);
  process.exit(1);
}
console.log("✓ note-tools：" + pass + " 项全部通过");
