// layout.js — 目录分层（0.61 第一步 / 2026-12-06）
//
// 六层（丹阳 2026-12-06 定）：core 核心 / work 临时 / hooks 钩子 / facts 事实 / files 文件 / raw 原文。
// 第一步只做**收口**：把所有写死的 memory 子路径收进 buildPaths()，v1 输出与旧版逐字节一致，
// v2 的表先建好但不启用（config.layout 缺省 "v1"）。
//
// 纪律：
//   · 物理目录可以变，**逻辑词表不变**——数据行里存的 file/ledger 一律仍写 v1 逻辑路径（rel/behavior/...），
//     读的时候用 toPhysical() 映射回当前布局。不这样做，12 处路径比较会在 v2 下静默退化。
//   · 布局只在进程启动时读一次；切换布局 = 改 config.layout 后重启。

import path from "node:path";
import fs from "node:fs";

export const LAYOUTS = ["v1", "v2"];

// v1：现状原样（这一步不许改任何一条）
const V1 = {
  behavior: ["behavior"],
  persona: ["behavior", "persona.md"],
  core: ["behavior", "core.md"],
  coreState: ["behavior", "core-state.md"],
  coreRules: ["behavior", "core-rules.md"],
  stateDir: ["state"],
  relations: ["behavior", "relations.jsonl"],
  events: ["behavior", "events.jsonl"],
  wiki: ["behavior", "wiki.jsonl"],
  wikiDir: ["behavior", "wiki"],
  user: ["behavior", "user.jsonl"],
  memo: ["behavior", "memo.jsonl"],
  archive: ["behavior", "archive"],
  notes: ["behavior", "notes.jsonl"],
  sources: ["behavior", "sources.jsonl"],
  cold: ["behavior", "cold"],
  worklogDir: ["behavior", "worklog"],
  diaryDir: ["behavior", "diary"],
  dialogueDir: ["deep", "dialogue"],
  deep: ["deep"],
  sayings: ["deep", "sayings.jsonl"],
  experiences: ["deep", "experiences.jsonl"],
  opening: ["deep", "opening-table.jsonl"],
  openingLunarMap: ["deep", "opening-lunar-map.json"],
  treeDir: ["deep", "tree"],
  guide: ["deep", "guide.jsonl"],
  hooks: ["deep", "hooks.jsonl"],
  hooksIndex: ["deep", "hooks-index.json"],
  compactionLog: ["deep", "compaction-log.jsonl"],
  agreementLog: ["deep", "agreement-log.jsonl"],
  factCandidates: ["deep", "fact-candidates.jsonl"],
  records: ["deep", "records.jsonl"],
  lexicon: ["deep", "lexicon.jsonl"],
  recordSubjects: ["deep", "record-subjects.jsonl"],
  array: ["array"],
  arrayIndex: ["array", "index.jsonl"],
  arrayIndexDir: ["array", "index"],
  sessionsIndex: ["array", "sessions.jsonl"],
  assets: ["assets"],
  social: ["social"],
  rawSessions: ["assets", "raw-sessions"],
  rawIndex: ["assets", "raw-sessions", "index.jsonl"],
};

// v2：六层落点（表先建好，缺省不启用）
const V2 = {
  behavior: ["core"],
  persona: ["core", "persona.md"],
  core: ["core", "core.md"],
  coreState: ["core", "core-state.md"],
  coreRules: ["core", "core-rules.md"],
  stateDir: ["temp", "runtime"],
  relations: ["facts", "relations.jsonl"],
  events: ["facts", "events.jsonl"],
  wiki: ["facts", "wiki.jsonl"],
  wikiDir: ["facts", "wiki"],
  user: ["facts", "user.jsonl"],
  memo: ["hooks", "memo.jsonl"],
  archive: ["temp", "archive"],
  notes: ["core", "notes.jsonl"],
  sources: ["hooks", "sources.jsonl"],
  cold: ["facts", "cold"],
  worklogDir: ["temp", "worklog"],
  diaryDir: ["core", "diary"],
  dialogueDir: ["facts", "dialogue"],
  deep: ["facts"],
  sayings: ["facts", "sayings.jsonl"],
  experiences: ["facts", "experiences.jsonl"],
  opening: ["hooks", "opening-table.jsonl"],
  openingLunarMap: ["hooks", "opening-lunar-map.json"],
  treeDir: ["facts", "tree"],
  guide: ["hooks", "guide.jsonl"],
  hooks: ["hooks", "hooks.jsonl"],
  hooksIndex: ["hooks", "hooks-index.json"],
  compactionLog: ["temp", "compaction-log.jsonl"],
  agreementLog: ["hooks", "agreement-log.jsonl"],
  factCandidates: ["temp", "fact-candidates.jsonl"],
  records: ["facts", "records.jsonl"],
  lexicon: ["facts", "lexicon.jsonl"],
  recordSubjects: ["facts", "record-subjects.jsonl"],
  array: ["hooks", "array"],
  arrayIndex: ["hooks", "array", "index.jsonl"],
  arrayIndexDir: ["hooks", "array", "index"],
  sessionsIndex: ["hooks", "array", "sessions.jsonl"],
  assets: ["files"],
  social: ["facts", "social"],
  rawSessions: ["raw"],
  rawIndex: ["raw", "index.jsonl"],
};

export function buildPaths(memDir, layout = "v1") {
  const table = layout === "v2" ? V2 : V1;
  const out = {};
  for (const [key, parts] of Object.entries(table)) out[key] = path.join(memDir, ...parts);
  return out;
}

// 逻辑路径（v1 形状）——存数据、做比较、给人看都用它
export function toLogicalPath(file, memDir, layout = "v1") {
  const abs = String(file || "");
  const rel = path.relative(memDir, abs).replace(/\\/g, "/");
  if (layout !== "v2") return rel;
  const v1 = buildPaths(memDir, "v1");
  const v2 = buildPaths(memDir, "v2");
  // 找到该绝对路径对应的键，再翻成 v1 形状。
  // 2026-12-06：**最长前缀优先**——assets/raw-sessions 同时匹配 assets 和 rawSessions，
  // 按对象顺序取会落到 files/ 下（实测就是这么错的：原文被并进文件层）。
  for (const key of Object.keys(v2).sort((a, b) => v2[b].length - v2[a].length)) {
    if (abs === v2[key]) {
      return path.relative(memDir, v1[key]).replace(/\\/g, "/");
    }
    if (abs.startsWith(v2[key] + path.sep)) {
      const tail = path.relative(v2[key], abs).replace(/\\/g, "/");
      return path.relative(memDir, v1[key]).replace(/\\/g, "/") + "/" + tail;
    }
  }
  return rel;
}

// 逻辑路径 → 当前布局下的绝对路径（读旧数据/旧指针时用）
export function toPhysicalPath(logical, memDir, layout = "v1") {
  // 2026-12-07：逻辑串里带 .. 会跳出记忆目录（外部审查指出）。
  // 这里只做「去掉 .. 与空段」的净化，不改变任何合法路径的行为。
  const s = String(logical || "").replace(/\\/g, "/").split("/").filter((x) => x && x !== "." && x !== "..").join("/");
  if (layout !== "v2") return path.join(memDir, s);
  const v1 = buildPaths(memDir, "v1");
  const v2 = buildPaths(memDir, "v2");
  for (const key of Object.keys(v1).sort((a, b) => v1[b].length - v1[a].length)) {
    const lrel = path.relative(memDir, v1[key]).replace(/\\/g, "/");
    if (s === lrel) return v2[key];
    if (s.startsWith(lrel + "/")) return path.join(v2[key], s.slice(lrel.length + 1));
  }
  return path.join(memDir, s);
}

// 读 config.layout（缺省 v1）。只读这一项，不解析整份配置，避免循环依赖。
export function layoutNameOf(memDir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(memDir, "config.json"), "utf8"));
    const v = String((j && j.layout) || "v1").trim();
    return LAYOUTS.includes(v) ? v : "v1";
  } catch {
    return "v1";
  }
}
