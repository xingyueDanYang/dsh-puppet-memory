// 2026-12-23：可选复核期（reviewAfterDays）——写入带 verifiedAt；到点读作待复核；默认检索/注入不带出，includeEnded 可回查；idle 扫描出清单，不删原文。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-review-"));
process.env.DSH_MEMORY_DIR = path.join(TMP, "memory");
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, "memory", d), { recursive: true });
fs.writeFileSync(path.join(TMP, "memory", "config.json"), JSON.stringify({ enabled: true, backup: { enabled: false }, inject: { maxChars: 3000, mode: "first-step" } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, ensureSearchIndex, relationInjectionLines, buildStats, buildInjectionText, buildRecallInjection, loadConfig, reviewDueInfoOf, collectReviewDue, scanReviewDue, takeReviewDueCue, readReviewDueState } = mod;
let pass = 0; const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

// ---- 纯函数：到点才是「待复核」，没到点不算，没字段的旧条目永远不过期 ----
const dueAtMs = Date.parse("2026-12-01T00:00:00.000Z");
const sample = { reviewAfterDays: 30, verifiedAt: "2026-11-01T00:00:00.000Z" };
ok("没到点 → null", reviewDueInfoOf(sample, dueAtMs - 1) === null);
ok("到点 → 待复核", reviewDueInfoOf(sample, dueAtMs)?.reason === "待复核");
ok("旧条目没字段 → null", reviewDueInfoOf({ text: "老数据" }, dueAtMs) === null);
ok("0 天不算复核期", reviewDueInfoOf({ reviewAfterDays: 0, verifiedAt: "2020-01-01" }, dueAtMs) === null);

// ---- 写入：reviewAfterDays 落 verifiedAt；非法值拒写 ----
const activeText = "复核期测试现行：茶壶里的水开了先把火关掉，别让蒸汽一直顶盖子。";
let wr = String(writeMemory({ layer: "note", text: activeText, reviewAfterDays: 30 }));
ok("带 reviewAfterDays 的笔记写入", wr.includes("已写入笔记"), wr.slice(0, 120));
let nrows = () => JSON.parse("[" + fs.readFileSync(path.join(process.env.DSH_MEMORY_DIR, "behavior", "notes.jsonl"), "utf8").trim().split(/\r?\n/).filter(Boolean).join(",") + "]");
let nr = nrows().find((r) => r.text === activeText);
ok("落盘 reviewAfterDays=30", nr?.reviewAfterDays === 30, JSON.stringify(nr));
ok("verifiedAt 是刚写的 ISO 时间", Math.abs(Date.parse(nr?.verifiedAt || "") - Date.now()) < 5000, String(nr?.verifiedAt));
const beforeBad = nrows().length;
let bad1 = String(writeMemory({ layer: "note", text: "复核期测试非法负值", reviewAfterDays: -1 }));
ok("负 reviewAfterDays 被拒", bad1.includes("reviewAfterDays 必须"), bad1.slice(0, 120));
let bad2 = String(writeMemory({ layer: "note", text: "复核期测试非法小数", reviewAfterDays: 1.5 }));
ok("小数 reviewAfterDays 被拒", bad2.includes("reviewAfterDays 必须"), bad2.slice(0, 120));
let bad3 = String(writeMemory({ layer: "note", text: "复核期测试布尔值", reviewAfterDays: true }));
ok("reviewAfterDays=true 被拒（以前会被 Number 成 1 天）", bad3.includes("reviewAfterDays 必须"), bad3.slice(0, 120));
let bad4 = String(writeMemory({ layer: "note", text: "复核期测试布尔假值", reviewAfterDays: false }));
ok("reviewAfterDays=false 被拒", bad4.includes("reviewAfterDays 必须"), bad4.slice(0, 120));
ok("非法写没落盘", nrows().length === beforeBad, String(nrows().length));

// ---- 更新：不带 reviewAfterDays 时旧复核字段不丢；带 reviewAfterDays 则续期 ----
const hash0 = nr.hash;
let wu = String(writeMemory({ layer: "note", hash: hash0, text: activeText + "（改）" }));
let nr2 = nrows().find((r) => r.hash === hash0);
ok("改笔记不带 reviewAfterDays", wu.includes("已修改笔记"), wu.slice(0, 120));
ok("旧 reviewAfterDays 保留", nr2?.reviewAfterDays === 30);
ok("内容改过：verifiedAt 记作这次写入（复核计时重置）", nr2?.verifiedAt !== nr.verifiedAt && Math.abs(Date.parse(nr2?.verifiedAt || "") - Date.now()) < 5000, String(nr2?.verifiedAt));
writeMemory({ layer: "note", hash: hash0, text: nr2.text });
const nr3 = nrows().find((r) => r.hash === hash0);
ok("同样内容再写不重置计时", nr3?.verifiedAt === nr2.verifiedAt, JSON.stringify({ a: nr2?.verifiedAt, b: nr3?.verifiedAt }));
writeMemory({ layer: "note", text: "复核期测试旧口径：菩提子要晒三个下午，不能放在阳台西头。", reviewAfterDays: 30 });
const dueText = "复核期测试旧口径：菩提子要晒三个下午，不能放在阳台西头。";
let nrDue = nrows().find((r) => r.text === dueText);
const oldIso = new Date(Date.now() - 40 * 86400000).toISOString();
let allNow = nrows(); for (const r of allNow) if (r.text === dueText) { r.verifiedAt = oldIso; r.reviewAfterDays = 30; }
fs.writeFileSync(path.join(process.env.DSH_MEMORY_DIR, "behavior", "notes.jsonl"), allNow.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
ok("到期名单有它", collectReviewDue().some((x) => x.hash === nrDue.hash && x.layer === "note"), JSON.stringify(collectReviewDue().slice(0, 2)));

// ---- 默认检索不带出；includeEnded 才看得到并标「待复核」 ----
ensureSearchIndex();
const def = String(searchMemory("复核期测试", "all", 10));
ok("默认检索有现行那条", def.includes("茶壶里的水开了"), def.slice(0, 200));
ok("默认检索不带出到期那条", !def.includes("菩提子要晒三个下午"), def.slice(0, 200));
const allHit = String(searchMemory("复核期测试", "all", 10, "", false, 0, true));
ok("includeEnded 能回查到期那条", allHit.includes("菩提子要晒三个下午"), allHit.slice(0, 220));
ok("回查标〔待复核…〕", allHit.includes("待复核到点"), allHit.slice(0, 220));

// ---- 注入排除（关系层走同一 endedInfoOf 滤网） ----
writeMemory({ layer: "relation", keyword: "复核期测试关系词", meaning: "旧的说法是杏花微雨", source: "test", reviewAfterDays: 30 });
let rrows = JSON.parse("[" + fs.readFileSync(path.join(process.env.DSH_MEMORY_DIR, "behavior", "relations.jsonl"), "utf8").trim().split(/\r?\n/).filter(Boolean).join(",") + "]");
for (const r of rrows) if (r.keyword === "复核期测试关系词") r.verifiedAt = oldIso;
fs.writeFileSync(path.join(process.env.DSH_MEMORY_DIR, "behavior", "relations.jsonl"), rrows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const inj = relationInjectionLines({ inject: { maxChars: 3000 } });
ok("注入不带出待复核关系", !inj.kept.join("；").includes("杏花微雨"), inj.kept.join("；").slice(0, 150));

// ---- idle 扫描写清单 + 下一轮只亮一次 cue ----
const sc = scanReviewDue();
ok("scan 扫到 ≥2 条待复核", sc.total >= 2, String(sc.total));
ok("清单落 state/review-due.json", fs.existsSync(path.join(process.env.DSH_MEMORY_DIR, "state", "review-due.json")));
ok("清单包含 note", sc.items.some((x) => x.layer === "note" && x.hash === nrDue.hash));
const cue = takeReviewDueCue();
ok("cue 讲故事·待复核", cue.includes("记忆·待复核") && cue.includes("续期"), cue.slice(0, 200));
ok("cue 提到 hash 前缀", cue.includes(String(nrDue.hash).slice(0, 8)), cue.slice(0, 200));
ok("cue 只亮一次", takeReviewDueCue() === "");
const st = readReviewDueState(); ok("cue 后 pending=false", st.pending === false);
scanReviewDue();
const vis = String(buildInjectionText(loadConfig(), 0));
ok("默认注入里也带【记忆·待复核】", vis.includes("【记忆·待复核】") && vis.includes("续期"), vis.slice(0, 200));
ok("注入一次后 pending=false", readReviewDueState().pending === false);
const stats = String(buildStats());
ok("状态里报待复核数", stats.includes("待复核 2"), stats.slice(0, 300));

// 清 0 reviewAfterDays（取消复核）也能验证：再写一个条目然后显式取消
writeMemory({ layer: "note", text: "复核期测试取消复核：山不转水转。", reviewAfterDays: 7 });
let cs = nrows().find((r) => r.text === "复核期测试取消复核：山不转水转。");
writeMemory({ layer: "note", hash: cs.hash, text: cs.text, reviewAfterDays: 0 });
let cs2 = nrows().find((r) => r.hash === cs.hash);
ok("reviewAfterDays=0 取消复核字段", cs2 && cs2.reviewAfterDays === undefined && cs2.verifiedAt === undefined, JSON.stringify(cs2 && { d: cs2.reviewAfterDays, v: cs2.verifiedAt }));

// ---- 0.75.0 审后：到期条目不能从别的注入旁路漏进来（语义候选 + 顺手取回） ----
const MU = process.env.DSH_MEMORY_DIR;
const sm = await import(new URL("../semantic-recall.js", import.meta.url).href);
const userFile = path.join(MU, "behavior", "user.jsonl");
writeMemory({ layer: "user", keyword: "复核期语义词", text: "锚点说的是鹭鸶桥只在雾天出现。", reviewAfterDays: 30 });
let urows = fs.readFileSync(userFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
let urow = urows.find((r) => r.keyword === "复核期语义词");
ok("语义候选平时包含未到期的 user", sm.semanticDocs(MU).some((d) => d.layer === "user" && d.id === urow.hash));
urow.verifiedAt = oldIso;
fs.writeFileSync(userFile, urows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
ok("语义候选不再带出到期待复核的 user", !sm.semanticDocs(MU).some((d) => d.layer === "user" && d.id === urow.hash));

const relFile = path.join(MU, "behavior", "relations.jsonl");
const RQ = "鹭鸶桥复核期";
writeMemory({ layer: "relation", keyword: RQ, meaning: "鹭鸶桥只在雾天出现。", reviewAfterDays: 30 });
const rr1 = buildRecallInjection({ recall: { enabled: true, minStrong: 1, maxLines: 6, showWeak: false } }, RQ);
ok("顺手取回平时会带出该关系", String(rr1).includes("鹭鸶桥"), String(rr1).slice(0, 200));
let rrows2 = fs.readFileSync(relFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const rrow2 = rrows2.find((r) => r.keyword === RQ);
rrow2.verifiedAt = oldIso;
fs.writeFileSync(relFile, rrows2.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const rr2 = String(buildRecallInjection({ recall: { enabled: true, minStrong: 1, maxLines: 6, showWeak: false } }, RQ));
ok("到期待复核后顺手取回不再带出它", !rr2.includes("鹭鸶桥"), rr2.slice(0, 200));

fs.rmSync(TMP, { recursive: true, force: true });
if (fails.length) { console.log("❌ review-date：" + pass + " 过，" + fails.length + " 失败"); for (const f of fails) console.log("   - " + f); process.exit(1); }
console.log("✅ review-date：" + pass + " 项通过");