// 2026-12-05：记录册分层（self/third）与语气（fact/hypothetical/negated）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-layer-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const J = (o) => JSON.stringify(o);
const now = new Date().toISOString();
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), [
  J({ kind: "relation", ts: now, keyword: "高姐", meaning: "熟人", hash: "r1" }),
  J({ kind: "relation", ts: now, keyword: "丹阳", meaning: "用户自己", hash: "r2" }),
  // 关系层里的非人名（工作约定）：不许当记录册主词
  J({ kind: "relation", ts: now, keyword: "重启", meaning: "2026-10-23 定的重启流程", hash: "r3" }),
].join("\n") + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { inferRecordLayer, detectModality, matchRecordHits, autoRecordFromTurn, addRecord } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

try {
  ok("主词是用户 → self", inferRecordLayer("丹阳") === "self", inferRecordLayer("丹阳"));
  ok("主词是别人 → third", inferRecordLayer("高姐") === "third", inferRecordLayer("高姐"));
  ok("显式 layer 优先", inferRecordLayer("高姐", "self") === "self");

  ok("假设句 → hypothetical", detectModality("如果我们搬家就把书房改了") === "hypothetical", detectModality("如果我们搬家就把书房改了"));
  ok("否定句 → negated", detectModality("我没说过要辞职") === "negated", detectModality("我没说过要辞职"));
  ok("陈述句 → fact", detectModality("高姐说她爱吃话梅") === "fact");

  // 写入：假设句不许进记录册
  autoRecordFromTurn({ user: "如果高姐搬家，她就住城东", assistant: "", session: "s1", where: "t1" });
  autoRecordFromTurn({ user: "高姐说她住在城西", assistant: "", session: "s1", where: "t2" });
  const rows = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  ok("假设句没写进记录册", !rows.some((r) => String(r.state || "").includes("城东")), JSON.stringify(rows.map((r) => r.state)));
  ok("陈述句写进去了", rows.some((r) => String(r.state || "").includes("城西")));
  ok("写入自动带 layer=third", rows.every((r) => r.layer === "third"), JSON.stringify(rows.map((r) => r.layer)));
  ok("写入自动带 modality=fact", rows.every((r) => r.modality === "fact"), JSON.stringify(rows.map((r) => r.modality)));

  // 检索：问「我」时第三方降级
  const m1 = matchRecordHits("我自己爱吃啥");
  ok("问自己时第三方不进正文", m1.every((h) => h.attrHit === false), JSON.stringify(m1.map((h) => h.attrHit)));
  // 自动抽取的是候选：问别人也不进正文（降级）
  const m2 = matchRecordHits("高姐住哪");
  ok("自动抽取条目永远降级", m2.every((h) => h.attrHit === false), JSON.stringify(m2.map((h) => h.attrHit)));

  // 手写/确认过的条目（亲历）才进正文
  addRecord("高姐｜住处｜城北", { certainty: "亲历" });
  const m3 = matchRecordHits("高姐住哪");
  ok("确认过的条目照常命中", m3.some((h) => h.attrHit === true), JSON.stringify(m3.map((h) => [h.row.state, h.attrHit])));

  // 2026-12-05：两道新闸门
  autoRecordFromTurn({ user: "重启之前先把借钱的事办了", assistant: "", session: "s1", where: "t9" });
  const rows2 = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  ok("非人名（重启）不当主词", !rows2.some((r) => r.sub === "重启"), JSON.stringify(rows2.map((r) => r.sub)));

  autoRecordFromTurn({ user: "高姐最爱吃白米饭**加个蛋", assistant: "", session: "s1", where: "t10" });
  const rows3 = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  ok("值里不留 Markdown 残片", !rows3.some((r) => /\*\*|```|\]\(/.test(String(r.state || ""))), JSON.stringify(rows3.map((r) => r.state)));

  // 2026-12-05：放宽到「同句邻句」——邻句里没有别人时，允许借
  autoRecordFromTurn({ user: "高姐今天来了，房子在城西", assistant: "", session: "s1", where: "t11" });
  const rows4 = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  ok("邻句没有别人时可以借", rows4.some((r) => r.sub === "高姐" && r.attr === "住处" && String(r.state).includes("城西")), JSON.stringify(rows4.filter((r) => r.sub === "高姐").map((r) => r.attr + ":" + r.state)));

  // 2026-12-05：一个主词可以同时有多个副词（一轮最多 4 条）
  // 注意：自动抽取只认已知主词（dueEntities），所以用关系层里的高姐
  autoRecordFromTurn({ user: "高姐住在城北，高姐最爱吃酸菜鱼", assistant: "", session: "s1", where: "t12" });
  const rows5 = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const attrs = [...new Set(rows5.filter((r) => r.sub === "高姐").map((r) => r.attr))];
  ok("同一主词抽到多个副词", attrs.length >= 2, JSON.stringify(attrs));

  // 2026-12-05：来源分类
  ok("自动抽取的来源是 inferred", rows5.filter((r) => r.source === "自动抽取").every((r) => r.source_kind === "inferred"), JSON.stringify(rows5.filter((r) => r.source === "自动抽取").map((r) => r.source_kind)));
  addRecord("高姐｜住处｜城东", {});
  const rows6 = fs.readFileSync(path.join(TMP, "deep", "records.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const manual = rows6.filter((r) => r.state === "城东").slice(-1)[0] || {};
  ok("手写默认 user_said", manual.source_kind === "user_said", String(manual.source_kind));
  const rendered = mod.formatRecordRow(manual);
  ok("渲染不带〔推断〕", !rendered.includes("〔推断〕"), rendered.slice(0, 60));
  const inferredRow = rows6.find((r) => r.source_kind === "inferred");
  ok("推断的条目渲染带〔推断〕", mod.formatRecordRow(inferredRow).includes("〔推断〕"), mod.formatRecordRow(inferredRow).slice(0, 60));
} catch (e) { fails.push("异常：" + (e && e.message)); }
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
console.log("全部通过");