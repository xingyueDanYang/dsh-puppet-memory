// hooks.js — 钩子注册表（0.60 / 2026-12-06）
//
// 问题（范围文档 tmp-read/hook-scope.md）：钩子种类越来越多，写入和取出却各走各的路——
// 旧 N 编号按天重编、隔天取不回；hooks.json 不可重建；新种类要加新工具。
// 所以这里只做一件事：**一套统一读写 + 一套永久编号**，种类由注册表描述，主干不随种类改。
//
// 数据：
//   deep/hooks.jsonl  唯一事实源，append-only（hook 行 / hook-void 行），永不重写历史
//   deep/hooks-index.json  派生索引（byRef/byHash/byId/counters/builtAt），可随时重建
//   deep/hooks.json   legacy 只读（旧 N/R/U/D/S/P 编号），启动时导入索引，不再写入
//
// 折叠规则：按 id 取最新（supersedes 链），被 hook-void 指向的视为作废。

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { layoutNameOf, toPhysicalPath } from "./layout.js";

const H = (s) => crypto.createHash("sha1").update(String(s)).digest("hex");

// 0.60 可写种类。以后加种类只在这里加一行（其余位置不动）。
export const HOOK_KINDS = {
  link: { writable: true, desc: "两个锚点之间的一条边（A → B）", required: ["a", "b"] },
  file: { writable: true, desc: "一次改动/产出涉及的文件", required: ["a", "refs"] },
  procedure: { writable: true, desc: "一条做过的步骤序列（工具名 + 锚点）", required: ["a", "steps"] },
};

const MAX_TEXT = 160;
const MAX_WHY = 200;

function readJsonl(file) {
  try {
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function appendJsonl(file, row) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + "\n", "utf8");
}

const clip = (s, n) => {
  const t = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n) + "…" : t;
};

export function createHookRegistry({ dir } = {}) {
  const root = dir || process.env.DSH_MEMORY_DIR || path.join(process.env.USERPROFILE || process.env.HOME || ".", ".dsh", "memory");
  const layout = layoutNameOf(root);
  const files = {
    rows: toPhysicalPath("deep/hooks.jsonl", root, layout),
    index: toPhysicalPath("deep/hooks-index.json", root, layout),
    legacy: toPhysicalPath("deep/hooks.json", root, layout),
  };

  const rows = () => readJsonl(files.rows);

  // 折叠：id → 最新版本；被 void 的标记出来
  function folded() {
    const all = rows();
    const voids = new Set();
    for (const r of all) if (r && r.kind === "hook-void" && r.target) voids.add(String(r.target));
    const byId = new Map();
    for (const r of all) {
      if (!r || r.kind !== "hook") continue;
      const id = String(r.id || "");
      if (!id) continue;
      const prev = byId.get(id);
      if (!prev || String(r.ts || "") >= String(prev.ts || "")) byId.set(id, r);
    }
    const out = [];
    for (const [id, r] of byId) out.push({ ...r, voided: voids.has(id) || r.voided === true });
    return out.sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
  }

  function legacyMap() {
    try {
      const j = JSON.parse(fs.readFileSync(files.legacy, "utf8")) || {};
      return { byRef: j.byRef || {}, byHash: j.byHash || {} };
    } catch {
      return { byRef: {}, byHash: {} };
    }
  }

  function buildIndex() {
    const live = folded();
    const byRef = {};
    const byHash = {};
    const byId = {};
    let max = 0;
    for (const r of live) {
      byId[r.id] = r;
      if (r.hash) byHash[String(r.hash).toLowerCase()] = r.id;
      const m = /^H(\d+)$/.exec(String(r.ref || ""));
      if (m) {
        byRef[r.ref] = r.id;
        max = Math.max(max, Number(m[1]));
      }
    }
    // legacy 只读导入：旧编号指向 hash，解析时回落老文件
    const legacy = legacyMap();
    for (const [ref, v] of Object.entries(legacy.byRef || {})) {
      if (!byRef[ref] && v && v.hash && !byHash[String(v.hash).toLowerCase()]) {
        byHash[String(v.hash).toLowerCase()] = "__legacy__";
      }
    }
    return { byRef, byHash, byId, counters: { H: max }, legacyKeys: Object.keys(legacy.byRef || {}).length, builtAt: new Date().toISOString(), rows: live.length };
  }

  let idx = null;
  let dirty = false;
  function index() {
    // 写完立刻置 dirty：不能信磁盘上那份索引（mtime 秒级精度会把刚写的行漏掉，
    // 结果就是下一条钩子又拿到同一个 H 号、void 找不到目标——2026-12-06 就是这么翻的）
    if (idx && !dirty) return idx;
    try {
      const cached = JSON.parse(fs.readFileSync(files.index, "utf8"));
      const mtime = fs.existsSync(files.rows) ? fs.statSync(files.rows).mtimeMs : 0;
      if (cached && cached.builtAt && new Date(cached.builtAt).getTime() >= mtime - 1000) {
        idx = cached;
        return idx;
      }
    } catch {}
    idx = buildIndex();
    dirty = false;
    try {
      fs.mkdirSync(path.dirname(files.index), { recursive: true });
      fs.writeFileSync(files.index, JSON.stringify(idx), "utf8");
    } catch {}
    return idx;
  }

  function nextRef() {
    // 直接从事实源数最大 H 号：索引有缓存/精度问题，编号错了比慢一点更糟
    let max = 0;
    for (const r of folded()) {
      const m = /^H(\d+)$/.exec(String(r.ref || ""));
      if (m) max = Math.max(max, Number(m[1]));
    }
    return "H" + (max + 1);
  }

  function write({ hkind, text, why, a, b, refs, steps, session, seqFrom, seqTo, where, src, certainty, tags, supersedes, hash } = {}) {
    const k = String(hkind || "").trim();
    const spec = HOOK_KINDS[k];
    if (!spec || !spec.writable) return { ok: false, error: `不认识的钩子种类：${k || "(空)"}（可写：${Object.keys(HOOK_KINDS).join("/")}）` };
    const body = clip(text, MAX_TEXT);
    if (!body) return { ok: false, error: "钩子要一句话说清是什么（text）" };
    const id = "h_" + H(`${k}|${body}|${Date.now()}|${Math.random()}`).slice(0, 16);
    const ref = nextRef();
    const row = {
      kind: "hook",
      hkind: k,
      id,
      ref,
      ts: new Date().toISOString(),
      text: body,
      ...(why ? { why: clip(why, MAX_WHY) } : {}),
      ...(a ? { a } : {}),
      ...(b ? { b } : {}),
      ...(Array.isArray(refs) && refs.length ? { refs } : {}),
      ...(Array.isArray(steps) && steps.length ? { steps } : {}),
      ...(session ? { session } : {}),
      ...(Number.isFinite(Number(seqFrom)) ? { seqFrom: Number(seqFrom) } : {}),
      ...(Number.isFinite(Number(seqTo)) ? { seqTo: Number(seqTo) } : {}),
      ...(where ? { where } : {}),
      src: String(src || "model"),
      certainty: String(certainty || "confirmed"),
      ...(Array.isArray(tags) && tags.length ? { tags } : {}),
      ...(supersedes ? { supersedes } : {}),
      ...(hash ? { hash: String(hash).toLowerCase() } : {}),
    };
    appendJsonl(files.rows, row);
    dirty = true; // 下次访问重建（增量也就几行）
    return { ok: true, row };
  }

  function voidHook({ id, ref, hash, reason, by = "user" } = {}) {
    const hit = find({ id, ref, hash });
    if (!hit) return { ok: false, error: "没找到这条钩子（给 id / ref / hash）" };
    const row = { kind: "hook-void", target: hit.id, ts: new Date().toISOString(), reason: clip(reason || "", 120), by: String(by || "user") };
    appendJsonl(files.rows, row);
    dirty = true;
    return { ok: true, target: hit.id, ref: hit.ref || "" };
  }

  function find({ id, ref, hash } = {}) {
    const live = folded();
    const key = String(id || "").trim();
    if (key) return live.find((r) => r.id === key || r.id.startsWith(key)) || null;
    const rf = String(ref || "").trim().toUpperCase();
    if (rf) {
      if (/^H\d+$/.test(rf)) return live.find((r) => String(r.ref || "").toUpperCase() === rf) || null;
      const target = index().byRef?.[rf];
      if (target && target !== "__legacy__") return live.find((r) => r.id === target) || null;
      // legacy 编号：返回一个只读壳，交给调用方回落老文件
      const lg = legacyMap();
      if (lg.byRef?.[rf]) return { legacy: true, ref: rf, hash: String(lg.byRef[rf].hash || ""), id: "", text: "" };
      return null;
    }
    const h = String(hash || "").trim().toLowerCase();
    if (h.length >= 8) return live.find((r) => String(r.hash || "").toLowerCase().startsWith(h)) || null;
    return null;
  }

  function list({ hkind, since, session, limit = 20, includeVoided = false } = {}) {
    const all = folded();
    const sinceMs = since ? Date.parse(String(since)) : NaN;
    return all
      .filter((r) => (includeVoided ? true : !r.voided))
      .filter((r) => (hkind ? r.hkind === String(hkind) : true))
      .filter((r) => (session ? r.session === String(session) : true))
      .filter((r) => (Number.isFinite(sinceMs) ? Date.parse(String(r.ts || "")) >= sinceMs : true))
      .slice(0, Math.max(1, Math.min(200, Number(limit) || 20)));
  }

  const kinds = () => Object.entries(HOOK_KINDS).map(([k, v]) => ({ kind: k, writable: v.writable, desc: v.desc, required: v.required }));

  function rebuild() {
    idx = buildIndex();
    dirty = false;
    try {
      fs.mkdirSync(path.dirname(files.index), { recursive: true });
      fs.writeFileSync(files.index, JSON.stringify(idx), "utf8");
    } catch {}
    return idx;
  }

  return { files, write, voidHook, find, list, kinds, index, rebuild, rows, folded };
}
