// v0.37（B-84）：事件触发取记忆——命中关键词就附几条要点；不命中就一个字都不加
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-recall-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
const write = (rel, lines) => fs.writeFileSync(path.join(TMP, rel), lines.join("\n") + "\n", "utf8");
const J = (o) => JSON.stringify(o);
const now = new Date().toISOString();

// 2026-11-22：recall 默认已关；这个用例测的是「开了之后」的行为，所以配置里显式打开
write("config.json", [J({ enabled: true, recall: { enabled: true }, inject: { maxChars: 3000, mode: "first-step" }, backup: { enabled: false } })]);
write("behavior/persona.md", ["# 人设", "- 称呼：雪风"]);
write("behavior/relations.jsonl", [
  J({ kind: "relation", ts: now, keyword: "守夜人", meaning: "这是原文，不该被摘要顶掉。", brief: "守夜的短摘要：七条加最终条例", aliases: ["守夜人别名"], hash: "r0000001" }),
  J({ kind: "relation", ts: now, keyword: "钢盆", meaning: "不锈钢盆是饭碗的梗", hash: "r0000002" }),
  J({ kind: "relation", ts: now, keyword: "青鸟（小说设定）", meaning: "关键词带括号说明也要能命中", hash: "r0000003" }),
  // v0.59：听来的材料要当场标出来（state=heard）
  J({ kind: "relation", ts: now, keyword: "听说 核对", meaning: "这条是听说的，没核对过", state: "heard", hash: "r0000004" }),
]);
write("behavior/user.jsonl", [J({ kind: "user", ts: now, keyword: "白米饭", text: "用户知道我爱吃白米饭", hash: "u0000001" })]);
write("behavior/notes.jsonl", [J({ kind: "note", ts: now, text: "本地出图方案用 ComfyUI", hash: "n0000001", tags: ["出图"] })]);

const mod = await import(new URL("../index.js", import.meta.url).href);
const { buildRecallInjection, buildInjectionText, loadConfig } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  const cfg = loadConfig();

  // ---- 命中 relations keyword ----
  const r1 = buildRecallInjection(cfg, "你还记得守夜人的最终条例吗");
  ok("relation 关键词命中 → 出块", r1.includes("【记忆·顺手取回】") && r1.includes("【记忆·顺手取回】"), r1.slice(0, 80));
  // v1.0 标题卡：默认只给标题/标签/id，正文不进块
  ok("块里带标题卡（不带正文）", r1.includes("守夜人") && r1.includes("#r0000001"), r1);
  ok("块里带 hash 便于回查", r1.includes("#r0000001"));
  ok("块里说明要细节去 search", r1.includes("memory_read"));
  ok("显式 brief 优先于 meaning 第一句", r1.includes("守夜的短摘要：七条加最终条例") && !r1.includes("这是原文，不该被摘要顶掉"), r1);
  ok("非触发别名不硬塞进顺手取回（别名只作触发/显示）", !r1.includes("守夜人别名"), r1);

  // ---- 命中 user keyword ----
  const r2 = buildRecallInjection(cfg, "今天吃白米饭");
  ok("user 关键词命中", r2.includes("白米饭"), r2);

  // ---- 2026-12-11 丹阳：整个笔记文件不进顺手取回（笔记要看全文，半截提示反而添乱） ----
  const r3 = buildRecallInjection(cfg, "帮我看看出图");
  ok("notes 不进取回", !r3.includes("ComfyUI"), r3);

  // ---- 关键词带括号说明：拆词干也要能命中 ----
  const r4 = buildRecallInjection(cfg, "青鸟那本小说的设定呢");
  ok("带括号的关键词能命中（标题取词干）", r4.includes("青鸟"), r4);

  // ---- 不命中：一个字都不加 ----
  ok("完全无关 → 空串", buildRecallInjection(cfg, "今天天气不错") === "");
  ok("单字不触发（避免噪音）", buildRecallInjection(cfg, "守") === "");
  ok("空输入 → 空串", buildRecallInjection(cfg, "") === "");
  ok("只有标点 → 空串", buildRecallInjection(cfg, "。，！") === "");

  // ---- 上限：最多 3 条、≤300 字 ----
  const many = buildRecallInjection(cfg, "守夜人 钢盆 白米饭 出图");
  const bullets = (many.match(/^· /gm) || []).length;
  ok("最多 3 条", bullets <= 3 && bullets >= 1, `实际 ${bullets}`);
  ok("整块 ≤300 字（正文部分）", many.replace(/<\/?puppet_recall>|以下是[^\n]*\n/g, "").length <= 300);

  // ---- 开关 ----
  const off = buildRecallInjection({ ...cfg, recall: { enabled: false } }, "你还记得守夜人吗");
  ok("recall.enabled=false 时什么都不加", off === "");

  // ---- v0.59（2026-12-05）：全空 + 像是在问过去 → 明说没翻到，别硬编 ----
  const emptyPast = buildRecallInjection(cfg, "你还记得上次说的那个日期吗");
  ok("全空 + 问过去：给出「没翻到」", emptyPast.includes("没翻到"), emptyPast.slice(0, 30));
  // v0.59：state=heard 的条目要标「听说，未核对」
  const heard = buildRecallInjection(cfg, "听说 核对");
  ok("听说的条目要标出来", heard.includes("（听说，未核对）"), heard.slice(0, 90));
  const plainStmt = buildRecallInjection(cfg, "键盘有点脏");
  ok("全空 + 普通陈述：仍不加任何东西", plainStmt === "", plainStmt.slice(0, 30));

  // ---- 未命中时整段注入与「关掉 recall」逐字节一致 ----
  const baseline = buildInjectionText({ ...cfg, recall: { enabled: false }, handoff: { injectOpen: false } }, 0);
  const withRecallNoHit = buildInjectionText(cfg, 0);
  ok("recall 不命中时注入与关掉时一致", baseline === withRecallNoHit, `${baseline.length} vs ${withRecallNoHit.length}`);
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

if (fails.length) {
  console.log(`❌ inject-recall：${pass} 过，${fails.length} 失败`);
  for (const f of fails) console.log(`   - ${f}`);
  process.exit(1);
}
console.log(`✅ inject-recall：${pass} 项全过`);
