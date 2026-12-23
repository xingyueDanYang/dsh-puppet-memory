// tools/build-dialogue.mjs — 0.73.4：从日记 + 原始会话一次性回填 deep/dialogue/YYYY-MM-DD.jsonl。
// 只读 host 会话原文/归档；一份对话原文只写 memory/deep/dialogue（可标注、可重建）。
// 用法：node tools/build-dialogue.mjs --apply    （不加 --apply 只统计、不写文件）
// 对齐：先用日记 seqTo 命中 raw turn/start 段；没 seq 的 October 行用规范化文字顺序对齐；
//       仍对不上的（QQ 等无 raw 的旧会话）保留日记全文/短字段，并在 textSource 里标清楚。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { beijingDayOf, makeDialogueRecord } from "../lib/dialogue.js";

const MEM = process.env.DSH_MEMORY_DIR || path.join(os.homedir(), ".dsh", "memory");
const DIARY_DIR = path.join(MEM, "behavior", "diary");
const ARCH = path.join(MEM, "assets", "raw-sessions");
const HOST = process.env.DSH_HOME ? path.join(process.env.DSH_HOME, "sessions") : path.join(os.homedir(), ".dsh", "sessions");
const OUT = path.join(MEM, "deep", "dialogue");
const apply = process.argv.includes("--apply");

function readDiaryRows() {
  const rows = [];
  for (const f of fs.readdirSync(DIARY_DIR).filter((x) => /^\d{4}-\d{2}\.jsonl$/.test(x))) {
    for (const l of fs.readFileSync(path.join(DIARY_DIR, f), "utf8").split(/\r?\n/)) {
      if (!l.trim()) continue;
      const o = JSON.parse(l);
      if (o.kind === "turn") rows.push(o);
    }
  }
  return rows;
}

let hostFiles = new Map();
try {
  for (const slug of fs.readdirSync(HOST)) {
    const p = path.join(HOST, slug);
    let dirs = [];
    try { dirs = fs.readdirSync(p); } catch { continue; }
    for (const dn of dirs) {
      const f = path.join(p, dn, "session.v4.jsonl.zstd");
      if (fs.existsSync(f)) hostFiles.set(dn, f);
    }
  }
} catch {}
let archFiles = new Map();
try { for (const f of fs.readdirSync(ARCH)) archFiles.set(f, path.join(ARCH, f)); } catch {}

function findRaw(sid) {
  const s = String(sid || "");
  const bare = s.replace(/^session[-_]/, "");
  for (const key of [s, "session-" + bare, bare]) if (hostFiles.has(key)) return hostFiles.get(key);
  for (const key of [bare + ".jsonl.zstd", s + ".jsonl.zstd"]) if (archFiles.has(key)) return archFiles.get(key);
  return "";
}

function decodeFrames(file) {
  const buf = fs.readFileSync(file);
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  let offs = [], at = 0;
  while ((at = buf.indexOf(magic, at)) >= 0) { offs.push(at); at += 4; }
  let carry = "", ev = [];
  for (let i = 0; i < offs.length; i++) {
    try {
      const out = zlib.zstdDecompressSync(buf.subarray(offs[i], i + 1 < offs.length ? offs[i + 1] : buf.length)).toString("utf8");
      const s = carry + out, L = s.split("\n"); carry = L.pop();
      for (const l of L) if (l.trim()) ev.push(JSON.parse(l));
    } catch {}
  }
  return ev;
}

function mt(m) {
  const c = m?.content;
  if (!Array.isArray(c)) return "";
  return c.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").trim();
}
function norm(z) { return String(z || "").replace(/\s+/g, " ").trim(); }

function segsOf(ev) {
  const segs = [];
  let cur = null;
  for (const x of ev) {
    if (x.type === "turn/start") { cur = { s: Number(x.seq) || 0, e: Infinity, user: "", at: [] }; segs.push(cur); continue; }
    if (!cur) continue;
    if (x.type === "user/message" && x.data?.source?.kind === "user") { const t = mt(x.data); if (t) cur.user = t; }
    else if (x.type === "assistant/message") { const t = mt(x.data?.message ?? x.data); if (t) cur.at.push(t); }
  }
  for (let i = 0; i < segs.length; i++) if (i + 1 < segs.length) segs[i].e = segs[i + 1].s;
  return segs;
}

const rows = readDiaryRows();
const byS = new Map();
for (const d of rows) { if (!byS.has(d.session)) byS.set(d.session, []); byS.get(d.session).push(d); }
for (const a of byS.values()) a.sort((x, y) => String(x.ts).localeCompare(String(y.ts)));

let out = []; const stat = { rawBySeq: 0, rawByText: 0, diaryFull: 0, diaryShort: 0, noRawSessions: 0 };
for (const [sid, drows] of byS) {
  const raw = findRaw(sid);
  let segs = [];
  if (raw) { const ev = decodeFrames(raw); segs = segsOf(ev); }
  else stat.noRawSessions += drows.length;
  const used = new Set();
  const emit = (d, j) => {
    const sg = segs[j];
    const assistant = sg.at.join("\n\n").trim();
    const user = String(sg.user || "");
    if (!assistant && !user) return false;
    used.add(j);
    out.push({ d, user, assistant, textSource: "raw-session" });
    return true;
  };
  for (let i = 0; i < drows.length; i++) {
    const d = drows[i];
    if (d.seqFrom === undefined && d.seqTo === undefined) continue;
    let idx = segs.findIndex((sg) => d.seqTo >= sg.s && d.seqTo < sg.e);
    if (idx < 0) idx = segs.findIndex((sg) => d.seqFrom >= sg.s && d.seqFrom < sg.e);
    if (idx >= 0 && !used.has(idx)) { if (emit(d, idx)) stat.rawBySeq += 1; }
  }
  for (let i = 0; i < drows.length; i++) {
    const d = drows[i];
    if (d.seqFrom !== undefined || d.seqTo !== undefined) continue;
    const du = norm(d.user).replace(/…$/, "");
    const da = norm(d.assistantFull || d.assistant || "");
    let got = false;
    for (let j = 0; j < segs.length; j++) {
      if (used.has(j)) continue;
      const sg = segs[j];
      const uok = !du || norm(sg.user) === norm(d.user) || norm(sg.user).startsWith(du);
      const aok = !da || norm(sg.at.join(" ")) === da || norm(sg.at[sg.at.length - 1] || "").startsWith(da.replace(/…$/, ""));
      if (!uok || !aok) continue;
      if (emit(d, j)) { stat.rawByText += 1; got = true; break; }
    }
    if (got) continue;
  }
  let ci = 0; // walk diary order to consume unmatched rows (already emitted by raw map -> skip via a set)
  const made = new Set();
  // (we don't have per-row set of out; fallback assign remaining in second pass below)
  const emittedIdx = new Set();
  for (const x of out) if (x.d && x.d.session === sid) emittedIdx.add(x.d);
  for (let i = 0; i < drows.length; i++) {
    const d = drows[i];
    if (emittedIdx.has(d)) continue;
    const hasFull = d.userFull || d.assistantFull;
    out.push({ d, user: String(d.userFull ?? d.user ?? ""), assistant: String(d.assistantFull ?? d.assistant ?? ""), textSource: hasFull ? "diary-full" : "diary-short" });
    if (hasFull) stat.diaryFull += 1; else stat.diaryShort += 1;
  }
}

out.sort((a, b) => String(a.d.ts).localeCompare(String(b.d.ts)) || String(a.d.hash).localeCompare(String(b.d.hash)));
let day = "";
let round = 0;
const byDay = new Map();
for (const x of out) {
  const dd = beijingDayOf(x.d.ts);
  if (dd !== day) { day = dd; round = 0; }
  round += 1;
  const rec = makeDialogueRecord({
    ts: x.d.ts, day: dd, round,
    session: x.d.session, seqFrom: x.d.seqFrom, seqTo: x.d.seqTo, where: x.d.where,
    sourceHash: x.d.hash, user: x.user, assistant: x.assistant, tools: x.d.tools, cwd: x.d.cwd,
    textSource: x.textSource,
  });
  if (!byDay.has(dd)) byDay.set(dd, []);
  byDay.get(dd).push(rec);
}

let totalChars = 0;
for (const recs of byDay.values()) for (const r of recs) totalChars += r.user.length + r.assistant.length;
console.log(JSON.stringify({
  turns: rows.length, records: out.length, days: byDay.size,
  stat, noRawSessions: stat.noRawSessions,
  firstDay: [...byDay.keys()].sort()[0], lastDay: [...byDay.keys()].sort().at(-1),
  totalChars, apply,
}, null, 1));

if (apply) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [dd, recs] of byDay) fs.writeFileSync(path.join(OUT, dd + ".jsonl"), recs.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  console.log("wrote", byDay.size, "files ->", OUT);
}
