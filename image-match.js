// image-match.js — 2026-12-29 图片比对（入站图 → 记忆里的图片资产）
// 链路：sha256 同文件 → 同宽高筛候选 → dHash 画面指纹确认 → 带出关联笔记 / 出处。
// dHash 由 tools/image-match.py（Pillow）算；没装/跑不了就这轮不出块，不报错给用户看。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { imageAttachmentsOfLastUser, attachmentObjectPath } from "./lib/vision-trigger.js";

export const IMAGE_MATCH_DEFAULTS = {
  enabled: false,
  maxImages: 2,
  maxHamming: 6,
  maxNotes: 2,
  maxNoteChars: 200,
  maxBlockChars: 1000,
  timeoutMs: 8000,
  python: "",
};

const HASH_SCRIPT = fileURLToPath(new URL("./tools/image-match.py", import.meta.url));
const hashCache = new Map(); // path -> {mtimeMs,size,...result}

const normSha = (v) => String(v || "").replace(/^sha256:/i, "").toLowerCase();
const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
const plainNote = (n) => String((n && (n.note || n.meaning || n.text || n.content || n.brief)) || "").replace(/\s+/g, " ").trim();

export function hammingHex(a, b) {
  try { return (BigInt("0x" + String(a)) ^ BigInt("0x" + String(b))).toString(2).split("1").length - 1; }
  catch { return 64; }
}

function readJsonl(file) {
  try { return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); }
  catch { return []; }
}

// 读 assets/index.json + 带图笔记 + 出处，拼出「资产 → 说明/出处」。全部只读。
export function buildImageCatalog(memDir) {
  let idx = null;
  try { idx = JSON.parse(fs.readFileSync(path.join(memDir, "assets", "index.json"), "utf8")); } catch {}
  const assets = new Map();
  const imgIndex = (idx && idx.images) || {};
  for (const name of Object.keys(imgIndex)) {
    const m = imgIndex[name] || {};
    assets.set(name, { name, sha256: normSha(m.sha256), bytes: m.bytes, path: path.join(memDir, "assets", name), notes: [], sources: [] });
  }
  // 2026-12-29 19:xx 修正：带图说明不只在 notes 里——relations / sayings / experiences 也有 images[]。
  // 例：「大肥鱼两代形象（V4/V4-pro）」这条在 deep/sayings.jsonl，旧目录漏了它。
  for (const rel of ["behavior/notes.jsonl", "behavior/relations.jsonl", "deep/sayings.jsonl", "deep/experiences.jsonl"]) {
    for (const n of readJsonl(path.join(memDir, ...rel.split("/")))) {
      if (!n || !Array.isArray(n.images) || !n.images.length) continue;
      const text = plainNote(n);
      if (!text) continue;
      const seen = new Set();
      for (const im of n.images) {
        const name = String((im && (im.name || String(im.ref || "").replace(/^assets\//, ""))) || "");
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const a = assets.get(name);
        if (a) a.notes.push({ hash: String(n.hash || ""), text });
      }
    }
  }
  for (const s of readJsonl(path.join(memDir, "behavior", "sources.jsonl"))) {
    if (!s || !s.asset) continue;
    const a = assets.get(String(s.asset).replace(/^assets\//, ""));
    if (a) a.sources.push(s);
  }
  const bySha = new Map();
  for (const a of assets.values()) if (a.sha256 && !bySha.has(a.sha256)) bySha.set(a.sha256, a);
  return { assets, bySha, count: assets.size };
}

function pythonCandidates(explicit) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
  const list = [];
  if (explicit) list.push(String(explicit));
  if (process.env.DSH_PYTHON) list.push(process.env.DSH_PYTHON);
  if (process.platform === "win32") list.push(path.join(home, "dsh-runtimes", "dsh-primary-runtime", "dependencies", "python", "python.exe"));
  else list.push("python3");
  list.push("python");
  return [...new Set(list)];
}

function runPy(exe, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(exe, [HASH_SCRIPT], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }); }
    catch (err) { reject(err); return; }
    let out = "", err = "";
    const timer = setTimeout(() => { try { child.kill(); } catch {} reject(new Error("image-match.py 超时")); }, Math.max(1000, Number(timeoutMs) || 8000));
    child.stdout.setEncoding("utf8"); child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { if (err.length < 3000) err += d; });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code) => { clearTimeout(timer); if (code !== 0) reject(new Error("image-match.py 退出 " + code + " " + err.slice(0, 160))); else resolve(out); });
    try { child.stdin.end(payload); } catch {}
  });
}

// 真调用：找一个能跑通（且装了 Pillow）的 python，批量算 dims + dHash。
export async function hashImagePaths(paths, { timeoutMs = 8000, python = "" } = {}) {
  if (!paths || !paths.length) return [];
  const payload = JSON.stringify({ paths });
  let lastErr = null;
  for (const exe of pythonCandidates(python)) {
    try {
      const out = await runPy(exe, payload, timeoutMs);
      const j = JSON.parse(out);
      if (j && j.error) { lastErr = new Error(String(j.error)); continue; }
      if (j && Array.isArray(j.results)) return j.results;
      lastErr = new Error("image-match.py 返回格式不对");
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error("找不到能用的 python");
}

async function hashesWithCache(paths, cfg) {
  const todo = []; const statOf = new Map();
  for (const p of paths) {
    let st; try { st = fs.statSync(p); } catch { statOf.set(p, null); continue; }
    statOf.set(p, st);
    const hit = hashCache.get(p);
    if (!hit || hit.mtimeMs !== st.mtimeMs || hit.size !== st.size) todo.push(p);
  }
  if (todo.length) {
    const got = await hashImagePaths(todo, { timeoutMs: cfg.timeoutMs, python: cfg.python });
    for (const r of got) {
      const st = statOf.get(r.path);
      if (st) hashCache.set(r.path, { mtimeMs: st.mtimeMs, size: st.size, ...r });
    }
  }
  const out = new Map();
  for (const p of paths) { const h = hashCache.get(p); if (h) out.set(p, h); }
  return out;
}

function sourceLine(s) {
  const parts = [s.author, s.platform, s.title || s.id, s.date, s.url].filter(Boolean).map((x) => String(x).trim()).filter(Boolean);
  if (!parts.length && s.note) return "出处：" + clip(s.note, 80);
  return parts.length ? "出处：" + clip(parts.join(" · "), 180) : "";
}

export function formatImageMatchBlock(details, opts = {}) {
  const maxNoteChars = Number(opts.maxNoteChars) > 0 ? Number(opts.maxNoteChars) : IMAGE_MATCH_DEFAULTS.maxNoteChars;
  const maxNotes = Math.max(1, Number(opts.maxNotes) || IMAGE_MATCH_DEFAULTS.maxNotes);
  const lines = ["【记忆·图片比对】这轮有图。跟记忆里 " + (Number(opts.assetCount) || 0) + " 张图片资产比过（sha → 同宽高 → 画面指纹）："];
  let anyMatch = false;
  for (let i = 0; i < details.length; i += 1) {
    const d = details[i] || {};
    if (d.kind === "sha") {
      anyMatch = true;
      lines.push("- 第 " + (i + 1) + " 张：同一份文件（sha256 命中）→《" + d.asset.name + "》");
      lines.push(...assetLines(d.asset, maxNotes, maxNoteChars));
    } else if (d.kind === "dhash") {
      anyMatch = true;
      lines.push("- 第 " + (i + 1) + " 张：画面指纹相近（dHash 差 " + d.dist + "/64；同宽高 " + d.dims[0] + "×" + d.dims[1] + " 的 " + d.checked + " 张候选里最像）→《" + d.asset.name + "》。只是差不多像，不是哈希证明，先核对眼前的图。");
      lines.push(...assetLines(d.asset, maxNotes, maxNoteChars));
    } else if (d.kind === "none") {
      let tail = "sha 不在资产里；";
      if (d.dims) tail += "同宽高 " + d.dims[0] + "×" + d.dims[1] + " 的候选 " + d.checked + " 张";
      else tail += "没有可比的宽高";
      if (d.nearest) tail += "，最接近《" + d.nearest.name + "》差 " + d.nearest.dist + "/64，不算同一张";
      else if (d.checked === 0) tail += "，没有候选";
      lines.push("- 第 " + (i + 1) + " 张：没找到相同的（" + tail + "）。");
    } else if (d.kind === "unreadable") {
      lines.push("- 第 " + (i + 1) + " 张：图片读不出来，没比。");
    }
  }
  if (anyMatch) lines.push("（要核原文用 memory_read mode=locate hash=<说明后的 8 位>；没列出的图就是没比出相同。）");
  else lines.push("（没命中就当没见过这张图，别硬认；图片比对只查记忆里的图片资产。）");
  let out = lines.join("\n");
  const cap = Number(opts.maxBlockChars) > 0 ? Number(opts.maxBlockChars) : IMAGE_MATCH_DEFAULTS.maxBlockChars;
  if (out.length > cap) out = out.slice(0, cap) + "…";
  return out;
}

function assetLines(asset, maxNotes, maxNoteChars) {
  const out = [];
  const notes = (asset && asset.notes) || [];
  for (const n of notes.slice(0, maxNotes)) {
    out.push("  说明：" + clip(n.text, maxNoteChars) + (n.hash ? "（#" + String(n.hash).slice(0, 8) + "）" : ""));
  }
  if (!notes.length) out.push("  说明：（记忆里只有这张图，没有文字说明）");
  for (const s of ((asset && asset.sources) || []).slice(0, 1)) { const l = sourceLine(s); if (l) out.push("  " + l); }
  return out;
}

// 可注入 hashImpl（测试用）：paths → [{ok,path,width,height,dhash}]
export async function matchIncomingImages({ memDir, images = [], cfg = {}, hashImpl = null, onError = null } = {}) {
  const c = { ...IMAGE_MATCH_DEFAULTS, ...cfg };
  if (c.enabled !== true) return null;
  const refs = (Array.isArray(images) ? images : []).slice(0, Math.max(1, Number(c.maxImages) || 2));
  if (!refs.length) return null;
  const cat = buildImageCatalog(memDir);
  if (!cat.count) return { text: "", details: [], note: "记忆里还没有图片资产" };
  const details = new Array(refs.length);
  for (let i = 0; i < refs.length; i += 1) {
    const sha = normSha(refs[i].attachmentId || refs[i].sha256);
    const a = sha ? cat.bySha.get(sha) : null;
    details[i] = a ? { kind: "sha", asset: a } : { kind: "pending", sha, path: refs[i].path };
  }
  const pending = details.map((d, i) => (d.kind === "pending" ? i : -1)).filter((i) => i >= 0);
  if (pending.length) {
    const assetPaths = [...cat.assets.values()].map((a) => a.path);
    const paths = [...assetPaths, ...pending.map((i) => details[i].path).filter(Boolean)];
    let hp; // Map path -> hash row
    try {
      if (typeof hashImpl === "function") {
        const arr = await hashImpl(paths);
        hp = new Map(); for (const r of arr || []) hp.set(r.path, r);
      } else hp = await hashesWithCache(paths, c);
    } catch (err) {
      if (typeof onError === "function") { try { onError(err); } catch {} }
      return { text: "", details, note: "图片指纹没算成：" + String(err && err.message || err).slice(0, 120) };
    }
    const ah = new Map(); for (const a of cat.assets.values()) { const h = hp.get(a.path); if (h && h.ok) ah.set(a.name, h); }
    for (const i of pending) {
      const d = details[i];
      const h = d.path ? hp.get(d.path) : null;
      if (!h || !h.ok) { details[i] = { kind: "unreadable", sha: d.sha }; continue; }
      const w = Number(h.width), ht = Number(h.height);
      const candidates = [];
      for (const [name, x] of ah) { if (Number(x.width) === w && Number(x.height) === ht) candidates.push({ name, dhash: x.dhash }); }
      let best = null;
      for (const x of candidates) { const dist = hammingHex(h.dhash, x.dhash); if (!best || dist < best.dist) best = { name: x.name, dist }; }
      if (best && best.dist <= Number(c.maxHamming)) {
        details[i] = { kind: "dhash", asset: cat.assets.get(best.name), dist: best.dist, dims: [w, ht], checked: candidates.length };
      } else {
        details[i] = { kind: "none", sha: d.sha, dims: [w, ht], checked: candidates.length, nearest: best };
      }
    }
  }
  const text = formatImageMatchBlock(details, { assetCount: cat.count, maxNoteChars: c.maxNoteChars, maxNotes: c.maxNotes, maxBlockChars: c.maxBlockChars });
  const summary = details.map((d) => d.kind === "sha" ? "sha=" + d.asset.name : d.kind === "dhash" ? "dhash=" + d.asset.name + "(差" + d.dist + ")" : d.kind === "none" ? "没相同" + (d.nearest ? "(最近差" + d.nearest.dist + ")" : "") : d.kind).join("；");
  return { text, details, summary };
}

// pre-step 入口：拿最后一条真实用户消息里的图（最多 maxImages 张）→ 比对。
export async function buildImageMatchForTurn(messages, { memDir, cfg = {}, sessionId = "", hashImpl = null, onError = null } = {}) {
  const c = { ...IMAGE_MATCH_DEFAULTS, ...cfg };
  if (c.enabled !== true) return null;
  const refs = imageAttachmentsOfLastUser(messages);
  if (!refs.length) return null;
  const images = refs.slice(0, Math.max(1, Number(c.maxImages) || 2)).map((r) => {
    let p = ""; try { p = attachmentObjectPath(r.attachmentId); } catch {}
    return { attachmentId: r.attachmentId, sha256: normSha(r.attachmentId), path: p };
  }).filter((x) => x.sha256);
  if (!images.length) return null;
  return matchIncomingImages({ memDir, images, cfg: c, hashImpl, onError });
}
