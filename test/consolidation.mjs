// 2026-12-11：空闲整理（零模型）——只处理新内容、去重合并、统计范围、摘要只亮一次
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-consolidate-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.mkdirSync(path.join(TMP, "state"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, writeGuard: { dedupe: false }, idleConsolidate: { enabled: true, dedupeThreshold: 0.9, maxPerRun: 50 } }), "utf8");

const noteFile = path.join(TMP, "behavior", "notes.jsonl");
const rows = [
  { kind: "note", ts: "2026-12-09T10:00:00.000Z", text: "同一件事：明天交房租", hash: "aaaaaaaaaaaaaaaa" },
  { kind: "note", ts: "2026-12-09T11:00:00.000Z", text: "完全无关的一条", hash: "bbbbbbbbbbbbbbbb" },
  { kind: "note", ts: "2026-12-11T10:00:00.000Z", text: "同一件事：明天交房租", hash: "cccccccccccccccc" },
];
fs.writeFileSync(noteFile, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "state", "consolidation.json"), JSON.stringify({ lastTsByLayer: { note: "2026-12-10T00:00:00.000Z", memo: "2026-12-10T00:00:00.000Z" } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { runIdleConsolidation, readConsolidationState, takeConsolidationSummary } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));
const readNotes = () => fs.readFileSync(noteFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const r1 = runIdleConsolidation({ force: true });
ok("跑起来", r1.ok === true, JSON.stringify(r1));
ok("只扫 1 条新内容", r1.stats?.scanned === 1, String(r1.stats?.scanned));
ok("合并 1 条", r1.stats?.merged?.length === 1, JSON.stringify(r1.stats?.merged));
ok("note 层统计", r1.stats?.layers?.note?.new === 1 && r1.stats?.layers?.note?.merged === 1, JSON.stringify(r1.stats?.layers));
ok("范围 from/to 都有", Boolean(r1.stats?.fromTs) && Boolean(r1.stats?.toTs), JSON.stringify([r1.stats?.fromTs, r1.stats?.toTs]));

const after = readNotes();
ok("重复条目被并掉（只剩 2 条）", after.length === 2, String(after.length));
ok("保留的是旧条", after.some((r) => r.hash === "aaaaaaaaaaaaaaaa"));
ok("旧条记了合并次数", after.find((r) => r.hash === "aaaaaaaaaaaaaaaa")?.mergedCount === 1, JSON.stringify(after.find((r) => r.hash === "aaaaaaaaaaaaaaaa")?.mergedCount));
ok("无关条目没动", after.find((r) => r.hash === "bbbbbbbbbbbbbbbb")?.text === "完全无关的一条");
const archDir = path.join(TMP, "behavior", "archive");
ok("合并有归档", fs.existsSync(archDir) && fs.readdirSync(archDir).some((f) => f.includes("consolidated")), fs.existsSync(archDir) ? fs.readdirSync(archDir).join(",") : "无");

const st = readConsolidationState();
ok("水位推进到新条时间", String(st.lastTsByLayer?.note || "").includes("2026-12-11T10:00:00"), String(st.lastTsByLayer?.note));
ok("每层各有水位", Boolean(st.lastTsByLayer?.note) && st.lastTsByLayer?.memo !== undefined, JSON.stringify(st.lastTsByLayer));
ok("写了摘要", Boolean(st.pendingSummary), String(st.pendingSummary));
const sum = takeConsolidationSummary();
ok("摘要只亮一次（第一次有）", Boolean(sum), sum);
ok("摘要只亮一次（第二次空）", takeConsolidationSummary() === "");

const r2 = runIdleConsolidation({ force: true });
ok("再跑没有新内容", r2.skipped === "no-new", JSON.stringify(r2));

if (fails.length) {
  console.log("通过 " + pass + " 项，失败 " + fails.length + " 项");
  for (const x of fails) console.log("  ✗ " + x);
  process.exit(1);
}
console.log("通过 " + pass + " 项，失败 0 项");
console.log("全部通过");
