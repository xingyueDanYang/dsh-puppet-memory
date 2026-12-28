// 2026-12-23：memory_read 的 timeline 标签预筛；2026-12-28 改为硬范围（范围内没有就如实说没有，不回退）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-tlf-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
fs.writeFileSync(path.join(TMP, "config.json"), J({ enabled: true, backup: { enabled: false } }));
const dlg = [
  { kind: "dialogue", id: "D1", day: "2026-12-20", round: 1, ts: "2026-12-20T01:00:00.000Z", session: "s1", sourceHash: "h1", hash: "d1", user: "做苹果派", assistant: "好，开工" },
  { kind: "dialogue", id: "D2", day: "2026-12-20", round: 2, ts: "2026-12-20T02:00:00.000Z", session: "s1", sourceHash: "h2", hash: "d2", user: "吃苹果派", assistant: "香" },
  { kind: "dialogue", id: "D3", day: "2026-12-20", round: 3, ts: "2026-12-20T03:00:00.000Z", session: "s1", sourceHash: "h3", hash: "d3", user: "苹果派的传说", assistant: "讲个故事" },
];
fs.writeFileSync(path.join(TMP, "deep/dialogue/2026-12-20.jsonl"), dlg.map(J).join("\n") + "\n");
fs.writeFileSync(path.join(TMP, "behavior/notes.jsonl"), [J({ kind: "note", ts: "2026-12-20T04:00:00.000Z", text: "苹果派笔记", hash: "n1" })].join("\n") + "\n");
const e = (id, h, where, content, labels) => ({ schemaVersion: 1, id, tsFrom: "2026-12-20T01:00:00.000Z", tsTo: "2026-12-20T01:00:00.000Z", rounds: [{ session: "s1", where, hash: h }], treeRefs: [], source: { by: ["user"], authenticity: "未知", attachments: [] }, content, labels, purpose: { defaultInject: true, refs: [] }, review: "pending", status: "closed", title: id, createdAt: "2026-12-20T01:00:00.000Z", updatedAt: "2026-12-20T01:00:00.000Z" });
fs.writeFileSync(path.join(TMP, "deep/timeline.jsonl"), [
  e("T1", "h1", "s1#1-2", { type: "工作", subtype: "正在干" }, ["工作"]),
  e("T2", "h2", "s1#2-3", { type: "日常", subtype: "吃饭" }, ["日常"]),
  e("T3", "h3", "s1#3-4", { type: "知识技术", subtype: "知识" }, ["知识", "技术"]),
].map(J).join("\n") + "\n");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { searchMemory, searchMemoryWithTimelineFilter, timelineFilterOf } = mod;
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass++; else fails.push(name + (extra ? "（" + extra + "）" : "")); };
const s = (q, o) => searchMemoryWithTimelineFilter(q, o);

 try {
  const plain = searchMemory("苹果派", { layers: ["dialogue"] });
  ok("不传标签筛＝原检索：三条对话都命中", plain.includes("做苹果派") && plain.includes("吃苹果派") && plain.includes("苹果派的传说"));
  const w = s("苹果派", { layers: ["dialogue"], contentType: "工作" });
  ok("contentType=工作 只回工作那条", w.includes("做苹果派") && !w.includes("吃苹果派") && !w.includes("苹果派的传说"), w.slice(0, 80));
  ok("预筛有回显", w.includes("标签筛：type=工作"));
  const d = s("苹果派", { layers: ["dialogue"], direction: "生活" });
  ok("direction=生活→日常", d.includes("吃苹果派") && !d.includes("做苹果派"));
  const d2 = s("苹果派", { layers: ["dialogue"], direction: "知识技术" });
  ok("direction=知识技术 别名扩成知识/技术", d2.includes("苹果派的传说") && !d2.includes("做苹果派"));
  const st = s("苹果派", { layers: ["dialogue"], subtype: "正在干" });
  ok("subtype=正在干 只回 T1", st.includes("做苹果派") && !st.includes("吃苹果派"));
  const all = s("苹果派", { layer: "all", contentType: "工作" });
  ok("layer=all+标签筛 只回已标签对话（笔记不混入）", all.includes("做苹果派") && !all.includes("苹果派笔记"));
  const fb = s("吃", { layers: ["dialogue"], contentType: "工作" });
  ok("标签筛 0 命中＝范围内没有，不回退混进圈外", fb.includes("范围内没有找到") && !fb.includes("吃苹果派") && !fb.includes("已回退普通检索"), fb.slice(0, 120));
  const none = s("苹果派", { layers: ["dialogue"], contentType: "学习" });
  ok("该类型 0 个标签轮次＝空范围，不装死也不回退", none.includes("没有带这些标签的轮次") && !none.includes("做苹果派"), none.slice(0, 120));
  ok("无 content/direction 返回 null", timelineFilterOf({}) === null);
  ok("坏 direction 有明确错误", String(timelineFilterOf({ direction: "banana" })?.error || "").includes("direction 不认识"));
  ok("坏的 contentType 有明确错误", String(timelineFilterOf({ contentType: "不存在" })?.error || "").includes("contentType 只能是"));
  ok("layer=user 配标签筛会报限定 dialogue", String(timelineFilterOf({ layer: "user", contentType: "工作" })?.error || "").includes("只作用于对话原文层"));
 } finally { fs.rmSync(TMP, { recursive: true, force: true }); }
if (fails.length) { console.log(`❌ timeline-filter-read：${pass} 过，${fails.length} 失败`); for (const f of fails) console.log("   - " + f); process.exit(1); }
console.log(`✅ timeline-filter-read：${pass} 项全过`);
