#!/usr/bin/env node
// 长期来源语义召回 CLI（2026-12-28）：建索引 / 查状态 / 试一句 / 开关。
// 用法：node tools/source-index.mjs build|status|query <话>|on|off
// 只在 config.semanticSource.enabled=true 时主插件才动态 import source-recall.js。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SOURCE_DEFAULTS, sourceIndexPaths, buildSourceIndex, loadSourceIndex, sourceRecallForQuery } from "../source-recall.js";

const DSH_DIR = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
const MEM_DIR = process.env.DSH_MEMORY_DIR || path.join(DSH_DIR, "memory");
const CONFIG_PATH = path.join(MEM_DIR, "config.json");

function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")); } catch { return {}; } }
function srcCfg(cfg = readConfig()) { return { ...SOURCE_DEFAULTS, ...((cfg && cfg.semanticSource) || {}) }; }
function saveConfig(cfg) {
  try { fs.copyFileSync(CONFIG_PATH, CONFIG_PATH + ".bak-semanticSource-" + Date.now()); } catch {}
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + "\n", "utf8");
}

async function main() {
  const cmd = String(process.argv[2] || "status").toLowerCase();
  const cfg = readConfig(); const c = srcCfg(cfg);
  if (cmd === "build") {
    const r = await buildSourceIndex({ memDir: MEM_DIR, cfg: c, log: (m) => process.stderr.write("\r" + m) });
    process.stderr.write("\n");
    console.log(JSON.stringify({ ok: true, ...r }, null, 2));
    return;
  }
  if (cmd === "on" || cmd === "off") {
    if (cmd === "on") {
      const idx = loadSourceIndex(MEM_DIR);
      if (!idx) { console.log("还没建索引：先启动本地 bge embedding 服务，再 node tools/source-index.mjs build"); process.exitCode = 1; return; }
    }
    cfg.semanticSource = { ...(cfg.semanticSource || {}), enabled: cmd === "on" };
    saveConfig(cfg);
    console.log(JSON.stringify({ ok: true, enabled: cmd === "on", config: CONFIG_PATH }));
    return;
  }
  if (cmd === "query") {
    const q = process.argv.slice(3).join(" ").trim();
    if (!q) { console.log("用法：node tools/source-index.mjs query <话>"); process.exitCode = 1; return; }
    const r = await sourceRecallForQuery({ memDir: MEM_DIR, text: q, cfg: { ...c, enabled: true } });
    if (r && r.block) console.log(r.block);
    else console.log(r && r.note ? r.note : "（没有结果）");
    return;
  }
  const paths = sourceIndexPaths(MEM_DIR);
  const idx = loadSourceIndex(MEM_DIR);
  let bytes = 0;
  try { for (const f of [paths.docs, paths.meta, paths.vec]) bytes += fs.statSync(f).size; } catch {}
  console.log(JSON.stringify({
    enabled: c.enabled === true,
    endpoint: c.endpoint,
    topK: c.topK,
    index: paths,
    exists: Boolean(idx),
    indexBytes: bytes,
    builtAt: idx ? idx.meta.builtAt : null,
    docs: idx ? idx.meta.docs : 0,
    counts: idx ? idx.meta.counts : null,
    dim: idx ? idx.meta.dim : 0,
    model: idx ? idx.meta.model : "",
  }, null, 2));
}

main().catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exitCode = 1; });
