#!/usr/bin/env node
// 2026-12-29: 图片标签库 CLI（读 memory/assets/image-tags.jsonl）。
// 用法：node tools/image-tags.mjs summary | list [--l1 <一级>] [--l2 <二级>] [--json] | validate
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
const MEM = process.env.DSH_MEMORY_DIR || path.join(HOME, "memory");
const INDEX_PATH = path.join(MEM, "assets", "index.json");
const TAGS_PATH = path.join(MEM, "assets", "image-tags.jsonl");
export const LEVEL1 = ["雪风", "大肥鱼", "鲸鱼娘", "AI娘", "Harness拟人", "非角色"];
export const LEVEL2 = ["形象基准/三视图", "立绘/皮肤", "同人参考", "表情包/梗图", "截图/出处", "海报/版式参考", "合集/合照", "其他"];
const AUDIO_EXT = /^(ogg|mp3|m4a|wav|flac)$/i;

function readIndex() { try { return JSON.parse(fs.readFileSync(INDEX_PATH, "utf8")); } catch { return { images: {} }; } }
function readTags() { try { return fs.readFileSync(TAGS_PATH, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }
function isImage(name, meta) { if (meta && String(meta.type || "") === "audio") return false; return !AUDIO_EXT.test(String(name).split(".").pop() || ""); }

const cmd = String(process.argv[2] || "summary").toLowerCase();
const args = process.argv.slice(3);
const flag = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : ""; };
const has = (k) => args.includes(k);
const idx = readIndex(); const images = Object.keys(idx.images || {});
const imgNames = images.filter((n) => isImage(n, idx.images[n]));
const tags = readTags();

if (cmd === "summary") {
  const c1 = {}, c2 = {}; for (const t of tags) { c1[t.level1] = (c1[t.level1] || 0) + 1; c2[t.level2] = (c2[t.level2] || 0) + 1; }
  const labeled = new Set(tags.map((t) => t.name));
  console.log("图片标签：" + tags.length + " 条（资产里图片 " + imgNames.length + " 张，已标 " + imgNames.filter((n) => labeled.has(n)).length + " 张；未标 " + imgNames.filter((n) => !labeled.has(n)).length + "）");
  console.log("一级：" + LEVEL1.map((x) => x + " " + (c1[x] || 0)).join(" ｜ "));
  console.log("二级：" + LEVEL2.map((x) => x + " " + (c2[x] || 0)).join(" ｜ "));
  const other = tags.filter((t) => !LEVEL1.includes(t.level1) || !LEVEL2.includes(t.level2));
  if (other.length) console.log("⚠ 有 " + other.length + " 条不在词表里：" + other.map((t) => t.name).slice(0, 5).join("、"));
  if (has("--json")) console.log(JSON.stringify({ total: tags.length, images: imgNames.length, level1: c1, level2: c2 }, null, 2));
} else if (cmd === "list") {
  const l1 = flag("--l1") || flag("--level1"), l2 = flag("--l2") || flag("--level2");
  let rows = tags.slice(); if (l1) rows = rows.filter((t) => t.level1 === l1); if (l2) rows = rows.filter((t) => t.level2 === l2);
  if (has("--json")) console.log(JSON.stringify(rows, null, 2));
  else { if (!rows.length) console.log("（没有匹配的图片）"); for (const t of rows) console.log(t.name + "\t" + t.level1 + " / " + t.level2); }
} else if (cmd === "validate") {
  const problems = []; const seen = new Set();
  for (const t of tags) {
    if (!t || !t.name) { problems.push("有空行/缺 name"); continue; }
    if (seen.has(t.name)) problems.push("重复：" + t.name); seen.add(t.name);
    if (!idx.images[t.name]) problems.push("资产里没有：" + t.name);
    else if (t.sha256 && idx.images[t.name].sha256 && t.sha256 !== idx.images[t.name].sha256) problems.push("sha 对不上：" + t.name);
    if (!LEVEL1.includes(t.level1)) problems.push("一级不在词表：" + t.name + " → " + t.level1);
    if (!LEVEL2.includes(t.level2)) problems.push("二级不在词表：" + t.name + " → " + t.level2);
  }
  for (const n of imgNames) if (!seen.has(n)) problems.push("图片未标：" + n);
  if (problems.length) { console.error("✗ 图片标签校验：" + problems.length + " 个问题"); for (const p of problems.slice(0, 20)) console.error("   - " + p); process.exit(1); }
  console.log("✓ 图片标签校验：" + tags.length + " 条全部合法，覆盖资产内 " + imgNames.length + " 张图片（2 个音频不计）");
} else { console.log("用法：node tools/image-tags.mjs summary|list [--l1 雪风] [--l2 立绘/皮肤]|validate"); process.exitCode = 1; }
