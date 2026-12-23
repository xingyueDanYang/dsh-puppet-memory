// 2026-11-28：取词器「原文匹配」——只比中文 4 字窗，已被引用的原文不再参与
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-cue-raw-"));
const diary = path.join(TMP, "behavior", "diary");
fs.mkdirSync(diary, { recursive: true });
const j = (rows) => rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
const long = "我们今天讨论一下要不要给记忆插件上 SQLite 索引，先测一下扫描耗时再说";
fs.writeFileSync(path.join(diary, "2026-11.jsonl"), j([
  { kind: "turn", ts: "2026-11-20T10:00:00+08:00", hash: "h1aaaaaaaa", user: long, assistant: "先跑一次 scan 对比，别急着上。" },
  { kind: "turn", ts: "2026-11-21T10:00:00+08:00", hash: "h2aaaaaaaa", user: "今天中午吃什么", assistant: "白米饭。" },
  { kind: "auto-summary", ts: "2026-11-22T10:00:00+08:00", hash: "s1aaaaaaaa", coveredHashes: ["h1aaaaaaaa"], text: "摘要" },
  { kind: "turn", ts: "2026-11-25T10:00:00+08:00", hash: "h3aaaaaaaa", user: long, assistant: "这次 scan 只花了 5ms。" },
  { kind: "turn", ts: "2026-11-26T10:00:00+08:00", hash: "h4aaaaaaaa", user: "https://www.bilibili.com/video/BV1xx411c7mD?spm_id_from=333", assistant: "看了。" },
]));
const mod = await import(new URL("../lib/cueprompt.js", import.meta.url).href);
const { zhOnly, zhGrams, zhContain, createCuePrompter } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
try {
  ok("只留中文", zhOnly("abc BV1xx 你好 123 世界") === "你好世界", zhOnly("abc BV1xx 你好 123 世界"));
  ok("4 字窗", [...zhGrams("一二三四五")].join(",") === "一二三四,二三四五", [...zhGrams("一二三四五")].join(","));
  ok("包含度", Math.abs(zhContain(zhGrams("一二三四五"), zhGrams("一二三四五六七")) - 1) < 1e-9);
  const p = createCuePrompter({ memDir: TMP });
  const r1 = p.pickCandidates({ userText: "上次说要给记忆插件上 SQLite 索引，先测扫描耗时", limit: 7 });
  const raw1 = (r1.candidates || []).filter((c) => c.kind === "raw");
  ok("命中重复原文", raw1.length === 1 && raw1[0].hash === "h3aaaaaaaa", JSON.stringify(raw1.map((c) => c.hash)));
  ok("已引用的 h1 被屏蔽", !(r1.candidates || []).some((c) => c.hash === "h1aaaaaaaa"));
  const r2 = p.pickCandidates({ userText: "https://www.bilibili.com/video/BV1yy411c7mE?spm_id_from=333", limit: 7 });
  ok("纯链接不参与原文匹配", !(r2.candidates || []).some((c) => c.kind === "raw"));
  const r3 = p.pickCandidates({ userText: "上次说要给记忆插件上 SQLite 索引，先测扫描耗时", limit: 7, rawRecall: false });
  ok("可整体关闭原文匹配", !(r3.candidates || []).some((c) => c.kind === "raw"));
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }