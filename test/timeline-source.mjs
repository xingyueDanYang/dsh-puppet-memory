// 2026-12-23：timeline 来源回填——URL 从原文抽、图片从看过的图片 projection 按 seq 对；断点/幂等
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-tlsrc-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const VIEW = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-view-"));
fs.writeFileSync(path.join(TMP, "config.json"), J({ enabled: true, backup: { enabled: false } }));

const dlg = [
  { kind: "dialogue", id: "D1", ts: "2026-12-20T01:00:00.000Z", session: "session-s1", seqFrom: 1, seqTo: 10, where: "s1#1-10", sourceHash: "h1", user: "看这个 https://example.com/abc，然后说。", assistant: "看过了。" },
  { kind: "dialogue", id: "D2", ts: "2026-12-20T02:00:00.000Z", session: "session-s1", seqFrom: 11, seqTo: 20, where: "s1#11-20", sourceHash: "h2", user: "普通聊天", assistant: "嗯。" },
  { kind: "dialogue", id: "D3", ts: "2026-12-20T03:00:00.000Z", session: "session-s1", seqFrom: 21, seqTo: 30, where: "s1#21-30", sourceHash: "h3", user: "看这张", assistant: "看到了。" },
  { kind: "dialogue", id: "D4", ts: "2026-12-20T04:00:00.000Z", session: "session-s1", seqFrom: 31, seqTo: 40, where: "s1#31-40", sourceHash: "h4", user: "已记过 https://already.example/x", assistant: "嗯。" },
];
fs.writeFileSync(path.join(TMP, "deep/dialogue/2026-12-20.jsonl"), dlg.map(J).join("\n") + "\n");
const proj = { version: 7, record: { rows: { view176b31a0ViewedImages: { ver: 1, seq: 1, val: { entries: [{ id: "25:0", kind: "attachment", time: Date.parse("2026-12-20T03:00:00.000Z"), seq: 25, index: 0, attachment: { attachmentId: "sha256:abc123", mediaType: "image/png", bytes: 1, width: 1, height: 1, name: "x.png" } }] } } } } };
fs.writeFileSync(path.join(VIEW, "s1.json"), J(proj));

const e = (id, h, where, over = {}) => ({ schemaVersion: 1, id, tsFrom: "2026-12-20T00:00:00.000Z", tsTo: "2026-12-20T05:00:00.000Z", rounds: [{ session: "session-s1", seqFrom: 1, seqTo: 10, where, hash: h }], treeRefs: [], source: { by: ["user", "assistant"], authenticity: "未知", attachments: [] }, content: { type: "工作" }, labels: ["工作"], purpose: { defaultInject: true, refs: [] }, review: "pending", status: "closed", title: id, keywords: [], createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z", ...over });
const entries = [
  e("E1", "h1", "s1#1-10"),
  e("E2", "h2", "s1#11-20", { rounds: [{ session: "session-s1", seqFrom: 11, seqTo: 20, where: "s1#11-20", hash: "h2" }] }),
  e("E3", "h3", "s1#21-30", { rounds: [{ session: "session-s1", seqFrom: 21, seqTo: 30, where: "s1#21-30", hash: "h3" }] }),
  e("E4", "h4", "s1#31-40", { source: { by: ["user", "assistant", "url"], authenticity: "未知", attachments: [{ type: "url", value: "https://already.example/x" }] }, rounds: [{ session: "session-s1", seqFrom: 31, seqTo: 40, where: "s1#31-40", hash: "h4" }] }),
];
fs.writeFileSync(path.join(TMP, "deep/timeline.jsonl"), entries.map(J).join("\n") + "\n");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { runIdleTimelineSourceBackfill, extractSourceUrls } = mod;
let pass = 0; const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));
const read = () => fs.readFileSync(path.join(TMP, "deep/timeline.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
const beforeTs = read()[0].updatedAt;

try {
  ok("URL 尾部标点被切掉", JSON.stringify(extractSourceUrls("看 https://example.com/abc，然后说。")) === JSON.stringify(["https://example.com/abc"]));
  const r1 = runIdleTimelineSourceBackfill({ max: 2, viewedDir: VIEW });
  ok("第一轮只扫 max 条", r1.stats.scanned === 2 && r1.nextCursor === 2, JSON.stringify(r1));
  let a = read();
  ok("E1 抽到 URL 附件", a[0].source.attachments.some((x) => x.type === "url" && x.value === "https://example.com/abc"), JSON.stringify(a[0].source.attachments));
  ok("E1 的 by 加了 url", a[0].source.by.includes("url"));
  ok("E1 updatedAt 更新", a[0].updatedAt !== beforeTs);
  ok("E2 无补充没变", a[1].source.attachments.length === 0 && a[1].updatedAt === beforeTs);
  const st = JSON.parse(fs.readFileSync(path.join(TMP, "state/timeline-source.json"), "utf8"));
  ok("cursor 存到 state", st.cursor === 2, String(st.cursor));
  const r2 = runIdleTimelineSourceBackfill({ max: 2, viewedDir: VIEW });
  ok("第二轮接着扫到 4", r2.stats.scanned === 2 && r2.nextCursor === 4 && r2.done === true, JSON.stringify(r2));
  a = read();
  ok("E3 从看过的图片按 seq 拿到 image 附件", a[2].source.attachments.some((x) => x.type === "image" && x.value === "sha256:abc123"), JSON.stringify(a[2].source.attachments));
  ok("E3 仅图片不把 by 记为 url", !a[2].source.by.includes("url"), JSON.stringify(a[2].source.by));
  ok("E4 原有 URL 不重复", a[3].source.attachments.length === 1);
  const r3 = runIdleTimelineSourceBackfill({ max: 10, viewedDir: VIEW });
  ok("做完后不再重扫（幂等）", r3.skipped === "done", JSON.stringify(r3));
  ok("重扫后附件数没增加", read()[0].source.attachments.length === 1);
  ok("authenticity 没被改", read()[0].source.authenticity === "未知");
} finally { fs.rmSync(TMP, { recursive: true, force: true }); fs.rmSync(VIEW, { recursive: true, force: true }); }
if (fails.length) { console.log(`❌ timeline-source：${pass} 过，${fails.length} 失败`); for (const f of fails) console.log("   - " + f); process.exit(1); }
console.log(`✅ timeline-source：${pass} 项全过`);
