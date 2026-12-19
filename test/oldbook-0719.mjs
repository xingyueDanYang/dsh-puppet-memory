// 0.71.8：旧书——一部分已屏蔽的记忆暂存3个月；到期未找回自动删除；找回清标记
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-oldbook-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const now = Date.now();
const old = new Date(now - 1000).toISOString();
const soon = new Date(now + 90 * 86400000).toISOString();
const rows = [
  { kind: "relation", ts: new Date().toISOString(), keyword: "活着的条目", meaning: "正常内容", hash: "live000000000001" },
  { kind: "relation", ts: new Date().toISOString(), keyword: "过期的旧书", meaning: "过期内容", hash: "exp0000000000001", voided: { at: old, reason: "无主" }, oldBook: true, oldBookAt: old, oldBookUntil: old },
  { kind: "relation", ts: new Date().toISOString(), keyword: "在馆旧书", meaning: "旧书里的内容", hash: "book000000000001", voided: { at: old, reason: "无主" }, oldBook: true, oldBookAt: old, oldBookUntil: soon },
  { kind: "relation", ts: new Date().toISOString(), keyword: "普通屏蔽", meaning: "普通屏蔽内容", hash: "void000000000001", voided: { at: old, reason: "普通原因" } },
 ];
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
try {
  ok("到期清理删掉过期旧书活条目保留", mod.sweepOldBook(now) === 1 && !fs.readFileSync(path.join(TMP, "behavior", "relations.jsonl"), "utf8").includes("exp0000000000001"));
  const book = mod.browseItems("oldbook");
  ok("旧书 tab 显示未到期旧书", book.total === 1 && book.items[0].title === "在馆旧书" && book.items[0].oldBook === true, JSON.stringify(book.items.map((x) => x.title)));
  ok("已屏蔽不含旧书且计数分开", mod.browseItems("voided").total === 1 && book.voidedTotal === 1, JSON.stringify({ voided: mod.browseItems("voided").total, vt: book.voidedTotal }));
  const restored = mod.browseRestore("relations", "book000000000001");
  ok("旧书可找回", restored.ok === true, JSON.stringify(restored));
  ok("找回后旧书为空、回到活的关系", mod.browseItems("oldbook").total === 0 && (mod.browseItems("all").counts.relations || 0) === 2, JSON.stringify({ book: mod.browseItems("oldbook").total, allc: mod.browseItems("all").counts }));
  const after = JSON.parse(fs.readFileSync(path.join(TMP, "behavior", "relations.jsonl"), "utf8").trim().split("\n").find((l) => l.includes("book000000000001")));
  ok("找回清掉 oldBook 标记", after.oldBookUntil === undefined && after.oldBookAt === undefined && after.voided === undefined);
  ok("到期 sweep 不会再删已找回的", mod.sweepOldBook(now + 400 * 86400000) === 0);
  fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), JSON.stringify({ kind: "note", ts: new Date().toISOString(), text: "未来某次屏蔽的笔记", hash: "note0000000000001" }) + "\n", "utf8");
  const bv = mod.browseVoid("notes", "note0000000000001", "测试新屏蔽");
  const bb = mod.browseItems("oldbook");
  ok("以后每次屏蔽自动进旧书，带 3 个月到期", bv.ok === true && bb.total === 1 && Boolean(bb.items[0].oldBookUntil) && Date.parse(bb.items[0].oldBookUntil) - Date.now() > 80 * 86400000, JSON.stringify(bb.items[0]));
  ok("新屏蔽不出现在旧的已屏蔽列表", !mod.browseItems("voided").items.some((x) => x.title.includes("未来某次屏蔽")));
  const cs = fs.readFileSync(new URL("../client.js", import.meta.url), "utf8");
  ok("tab 改名：人物/联系，并加旧书，已屏蔽按钮可撤", /\[.people.[^\n]*人物/.test(cs) && /\[.wiki.[^\n]*联系/.test(cs) && /oldbook/.test(cs));
} catch (err) { fails.push("异常：" + (err?.stack || err)); }
fs.rmSync(TMP, { recursive: true, force: true });
if (fails.length) { console.log(`✗ oldbook-0719: ${pass} 通过，${fails.length} 失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✓ oldbook-0719: ${pass} 项全过`);