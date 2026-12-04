// 2026-12-04：空闲回想——寒暄 + 本轮没有回忆命中时，补一条「旧片段/近期约定」。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-mem-idle-"));
process.env.DSH_MEMORY_DIR = TMP;

const mod = await import(new URL("../index.js", import.meta.url).href);
const { buildIdleRecallInjection, addOpeningRow } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); }

const CFG = { recall: { idle: { enabled: true, maxChars: 220 } } };

// ① 本轮已经有回忆 → 不触发
ok("已有回忆时让位", buildIdleRecallInjection(CFG, { userText: "下班了", recallText: "【记忆】…" }) === "");

// ② 长句（有信息）→ 不触发
ok("长句不触发", buildIdleRecallInjection(CFG, { userText: "我今天下午把那个插件的内存泄漏问题查了一遍，发现是缓冲区没释放", recallText: "" }) === "");

// ③ 默认关
ok("默认关", buildIdleRecallInjection({ recall: { idle: { enabled: false } } }, { userText: "下班了", recallText: "" }) === "");

// ④ 寒暄 + 无回忆 + 有近期约定 → 触发并带上约定
addOpeningRow({ inDays: 2, label: "测试约定：请人吃饭", note: "" });
const out = buildIdleRecallInjection(CFG, { userText: "下班了 T_T", recallText: "" });
ok("寒暄触发", out.includes("【回想】"), out.slice(0, 60));
ok("带近期约定", out.includes("测试约定"), out.replace(/\n/g, " | ").slice(0, 120));

// ⑤ 字数上限生效
ok("不超上限", out.length <= 400, String(out.length));

if (fails.length) { console.log(`❌ idle-recall：${fails.length} 项失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✅ idle-recall：${pass} 项全过`);