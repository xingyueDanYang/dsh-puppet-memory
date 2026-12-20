// tools/merge-dialogue-attempts.mjs — 0.73.4：错误重试压成同一逻辑轮。
// 原始会话里 turn/end=error 的用户消息（无雪风正文）不另立一轮；
// 把它们挂到后面那条成功 dialogue 记录的 attempts 上，user 合成整轮。
// 只改 ~/.dsh/memory/deep/dialogue/*.jsonl；原始会话只读。
// 用法：node tools/merge-dialogue-attempts.mjs [--apply]
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import zlib from "node:zlib";

const MEM = process.env.DSH_MEMORY_DIR || path.join(os.homedir(), ".dsh", "memory");
const OUT = path.join(MEM, "deep", "dialogue");
const HOST = process.env.DSH_HOME ? path.join(process.env.DSH_HOME, "sessions") : path.join(os.homedir(), ".dsh", "sessions");
const ARCH = path.join(MEM, "assets", "raw-sessions");
const apply = process.argv.includes("--apply");
const normSid = (s) => String(s || "").replace(/^session[-_]/, "");

function decodeFrames(file) {
  const buf = fs.readFileSync(file);
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);
  const offs = []; let at = 0;
  while ((at = buf.indexOf(magic, at)) >= 0) { offs.push(at); at += 4; }
  let ev = [], carry = "";
  for (let i = 0; i < offs.length; i++) {
    try {
      const out = zlib.zstdDecompressSync(buf.subarray(offs[i], i + 1 < offs.length ? offs[i + 1] : buf.length)).toString("utf8");
      const s = carry + out, L = s.split("\n"); carry = L.pop();
      for (const l of L) if (l.trim()) ev.push(JSON.parse(l));
    } catch {}
  }
  return ev;
}
function allSessionFiles() {
  const files = [];
  if (fs.existsSync(HOST)) {
    for (const top of fs.readdirSync(HOST, { withFileTypes: true })) {
      if (!top.isDirectory()) continue;
      const tdir = path.join(HOST, top.name);
      for (const sub of fs.readdirSync(tdir, { withFileTypes: true })) {
        if (!sub.isDirectory()) continue;
        const f = path.join(tdir, sub.name, "session.v4.jsonl.zstd");
        if (fs.existsSync(f) && bySid.has(normSid(sub.name))) files.push(f);
      }
    }
  }
  if (fs.existsSync(ARCH)) for (const dn of fs.readdirSync(ARCH)) {
    const f = path.join(ARCH, dn);
    if (dn.endsWith(".jsonl.zstd") && fs.existsSync(f) && bySid.has(normSid(dn.replace(/\.jsonl\.zstd$/, "")))) files.push(f);
  }
  return files;
}
const mt = (m) => { const c = m?.content; if (!Array.isArray(c)) return ""; return c.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").trim(); };
function errorLabel(err) {
  const s = String(err || "");
  if (/workbuddy/i.test(s)) { const m = s.match(/\b(401|502|503|429)\b/); return "workbuddy " + (m ? m[1] : "error"); }
  if (/context length/i.test(s)) return "context-length";
  return s.replace(/\s+/g, " ").slice(0, 80) || "error";
}
function turnsOf(ev) {
  let cur = null; const out = [];
  for (const x of ev) {
    if (x.type === "turn/start") { cur = { turn: x.data?.turn, seq: x.seq, end: 0, ts: "", user: [], assistant: "", reason: "", err: "" }; out.push(cur); continue; }
    if (!cur) continue;
    if (x.type === "user/message" && x.data?.source?.kind === "user") {
      const t = mt(x.data); if (t) cur.user.push(t);
      if (!cur.ts && x.time) cur.ts = new Date(Number(x.time)).toISOString();
    }
    if (x.type === "assistant/message") { const t = mt(x.data?.message ?? x.data); if (t) cur.assistant += (cur.assistant ? "\n\n" : "") + t; }
    if (x.type === "turn/end") { cur.end = x.seq; cur.reason = x.data?.reason?.kind || ""; cur.err = x.data?.reason?.error?.message || x.data?.reason?.error?.error?.message || ""; }
  }
  return out;
}

let rows = [];
for (const f of fs.readdirSync(OUT).filter((x) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(x)).sort()) {
  for (const l of fs.readFileSync(path.join(OUT, f), "utf8").split(/\r?\n/).filter(Boolean)) rows.push(JSON.parse(l));
}
const bySid = new Map();
for (const r of rows) { const k = normSid(r.session); if (!bySid.has(k)) bySid.set(k, []); bySid.get(k).push(r); }
for (const a of bySid.values()) a.sort((x, y) => (x.seqFrom || 0) - (y.seqFrom || 0));
let errors = 0, matched = 0, unmatched = [], targets = new Set(); const seenErr = new Set();
const add = new Map();
for (const f of allSessionFiles()) {
  const ev = decodeFrames(f);
  const sidRaw = (ev.find((x) => x.type === "session") || {}).id || path.basename(f).replace(/\.jsonl\.zstd$/, "");
  const list = bySid.get(normSid(sidRaw)) || [];
  const ts = turnsOf(ev);
  for (const t of ts) {
    if (t.reason !== "error") continue;
    const ek = normSid(sidRaw) + "|" + t.seq;
    if (seenErr.has(ek)) continue; seenErr.add(ek);
    errors += 1;
    const txt = t.user.join("\n\n").trim();
    const rec = list.find((r) => Number.isFinite(r.seqFrom) && Number.isFinite(r.seqTo) && r.seqFrom <= t.seq && t.seq <= r.seqTo);
    if (!rec || !txt) { unmatched.push({ sid: sidRaw.slice(0, 24), turn: t.turn, seq: t.seq, hasText: !!txt, hit: rec?.id || "" }); continue; }
    matched += 1;
    if (!add.has(rec.id)) add.set(rec.id, []);
    add.get(rec.id).push({ seq: t.seq, ts: t.ts || "", user: txt, error: errorLabel(t.err), ...(t.turn !== undefined ? { turn: t.turn } : {}) });
    targets.add(rec.id);
  }
}
for (const [id, attempts] of add) {
  const rec = rows.find((r) => r.id === id);
  if (!rec) continue;
  const orig = String(rec.user || "");
  if (rec.userOriginal === undefined) rec.userOriginal = orig;
  const successText = String(rec.userOriginal || orig);
  const old = Array.isArray(rec.attempts) ? rec.attempts.slice() : [];
  const seen = new Set(old.map((x) => x.seq));
  for (const a of attempts) if (!seen.has(a.seq)) old.push(a);
  old.sort((x, y) => (x.seq || 0) - (y.seq || 0));
  rec.attempts = old;
  const parts = [];
  for (const a of old) if (a.user && !parts.includes(a.user.trim())) parts.push(a.user.trim());
  if (successText && !parts.includes(successText.trim())) parts.push(successText.trim());
  rec.user = parts.join("\n\n");
}
console.log(JSON.stringify({ apply, errors, matched, targets: targets.size, targetIds: [...targets], unmatched: unmatched.slice(0, 30) }, null, 1));
if (apply && targets.size) {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  for (const f of fs.readdirSync(OUT).filter((x) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(x)).sort()) {
    const fp = path.join(OUT, f); let s = fs.readFileSync(fp, "utf8");
    const lines = s.split(/\r?\n/).filter(Boolean);
    let touched = false;
    const next = lines.map((l) => { const o = JSON.parse(l); const row = rows.find((r) => r.id === o.id); if (row && targets.has(o.id)) { touched = true; return JSON.stringify(row); } return l; });
    if (touched) { fs.copyFileSync(fp, fp + ".bak-attempts-" + stamp); fs.writeFileSync(fp, next.join("\n") + "\n", "utf8"); }
  }
  console.log("wrote dialogue files with attempts; backups *.bak-attempts-" + stamp);
}