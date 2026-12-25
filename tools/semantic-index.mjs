#!/usr/bin/env node
// 语义召回 CLI（2026-12-21）：建索引 / 查状态 / 试一句 / 开关。
// 用法：node tools/semantic-index.mjs build|status|query <话>|on|off
// 只在 config.semanticRecall.enabled=true 时，主插件 pre-step 才会动态加载 semantic-recall.js。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SEMANTIC_DEFAULTS, semanticIndexPath, buildSemanticIndex, loadSemanticIndex, rankSemanticDocs, embedText } from "../semantic-recall.js";

const DSH_DIR = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
const MEM_DIR = process.env.DSH_MEMORY_DIR || path.join(DSH_DIR, "memory");
const CONFIG_PATH = path.join(MEM_DIR, "config.json");

function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")); } catch { return {}; } }
function srCfg(cfg = readConfig()) { return { ...SEMANTIC_DEFAULTS, ...((cfg && cfg.semanticRecall) || {}) }; }
function saveConfig(cfg) {
  try { fs.copyFileSync(CONFIG_PATH, CONFIG_PATH + ".bak-semantic-" + Date.now()); } catch {}
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}

async function main() {
  const cmd = String(process.argv[2] || "status").toLowerCase();
  const cfg = readConfig(); const c = srCfg(cfg);
  if (cmd === "build") {
    const r = await buildSemanticIndex({ memDir: MEM_DIR, endpoint: c.endpoint, log: (m) => process.stderr.write("\r" + m) });
    process.stderr.write("\n");
    console.log(JSON.stringify({ ok: true, index: semanticIndexPath(MEM_DIR), ...r }, null, 2));
    return;
  }
  if (cmd === "on" || cmd === "off") {
    if (cmd === "on" && !fs.existsSync(semanticIndexPath(MEM_DIR))) {
      console.log("还没建索引：先启动本地 bge embedding 服务，再 node tools/semantic-index.mjs build");
      process.exitCode = 1; return;
    }
    cfg.semanticRecall = { ...(cfg.semanticRecall || {}), enabled: cmd === "on" };
    saveConfig(cfg);
    console.log(JSON.stringify({ ok: true, enabled: cmd === "on", config: CONFIG_PATH }));
    return;
  }
  if (cmd === "query") {
    const q = process.argv.slice(3).join(" ").trim();
    if (!q) { console.log("用法：node tools/semantic-index.mjs query <话>"); process.exitCode = 1; return; }
    const rows = loadSemanticIndex(MEM_DIR);
    if (!rows.length) { console.log("索引为空或不存在：" + semanticIndexPath(MEM_DIR)); process.exitCode = 1; return; }
    const qv = await embedText(q, { endpoint: c.endpoint, timeoutMs: c.timeoutMs });
    const th = Number.isFinite(Number(c.threshold)) && Number(c.threshold) > 0 ? Number(c.threshold) : SEMANTIC_DEFAULTS.threshold;
    const viaName = { title: "标题段", body: "正文段", full: "整段" };
    for (const [i, h] of rankSemanticDocs(rows, qv, 5, { threshold: th }).entries()) console.log(`${i + 1}. ${h.score.toFixed(3)}${h.via ? `（${viaName[h.via] || h.via}）` : ""} [${h.layer}] #${String(h.id).slice(0, 8)} ${String(h.text || "").replace(/\s+/g, " ").slice(0, 100)}`);
    return;
  }
  // status（默认）
  const file = semanticIndexPath(MEM_DIR);
  let st = null; try { st = fs.statSync(file); } catch {}
  const rows = st ? loadSemanticIndex(MEM_DIR) : [];
  const counts = {}; for (const r of rows) counts[r.layer] = (counts[r.layer] || 0) + 1;
  console.log(JSON.stringify({ enabled: c.enabled === true, threshold: c.threshold, endpoint: c.endpoint, index: file, indexExists: Boolean(st), indexBytes: st ? st.size : 0, indexMtime: st ? st.mtime.toISOString() : null, count: rows.length, counts, dim: rows[0] && rows[0].vec ? rows[0].vec.length : 0, indexVersion: rows[0] ? (rows[0].v || 1) : null, titleSegments: rows.filter((r) => Array.isArray(r.titleVec) && r.titleVec.length).length, bodySegments: rows.filter((r) => Array.isArray(r.bodyVec) && r.bodyVec.length).length }, null, 2));
}

main().catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exitCode = 1; });
