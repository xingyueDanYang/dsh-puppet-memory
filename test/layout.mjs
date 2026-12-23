// 2026-12-06（0.61 第一步）：路径收口——v1 与旧版逐字节一致，v2 表可用，逻辑路径双向可翻
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { buildPaths, toLogicalPath, toPhysicalPath, layoutNameOf, LAYOUTS } = await import(new URL("../lib/layout.js", import.meta.url).href);
const MEM = path.join(os.tmpdir(), "dsh-mem-layout");
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
const norm = (p) => p.replace(/\\/g, "/");

const v1 = buildPaths(MEM, "v1");
const v2 = buildPaths(MEM, "v2");

// ① v1 就是旧路径（抽样，挑容易写错的）
ok("v1 core", norm(v1.core) === norm(MEM) + "/behavior/core.md", norm(v1.core));
ok("v1 records", norm(v1.records) === norm(MEM) + "/deep/records.jsonl");
ok("v1 rawIndex", norm(v1.rawIndex) === norm(MEM) + "/assets/raw-sessions/index.jsonl");
ok("v1 stateDir", norm(v1.stateDir) === norm(MEM) + "/state");
ok("键数一致", Object.keys(v1).length === Object.keys(v2).length, String(Object.keys(v1).length));

// ② v2 按六层落点
ok("v2 core → core/", norm(v2.core).startsWith(norm(MEM) + "/core/"));
ok("v2 memo → hooks/", norm(v2.memo).startsWith(norm(MEM) + "/hooks/"));
ok("v2 records → facts/", norm(v2.records).startsWith(norm(MEM) + "/facts/"));
ok("v2 assets → files/", norm(v2.assets) === norm(MEM) + "/files");
ok("v2 原文独立", norm(v2.rawSessions) === norm(MEM) + "/raw");
ok("v2 worklog → work/", norm(v2.worklogDir).startsWith(norm(MEM) + "/temp/"));

// ③ 逻辑路径：v2 物理 → v1 形状
ok("v2 文件翻成逻辑", toLogicalPath(v2.records, MEM, "v2") === "deep/records.jsonl", toLogicalPath(v2.records, MEM, "v2"));
ok("v2 子文件翻成逻辑", toLogicalPath(path.join(v2.diaryDir, "2026-12.jsonl"), MEM, "v2") === "behavior/diary/2026-12.jsonl");
ok("v1 原样返回", toLogicalPath(v1.records, MEM, "v1") === "deep/records.jsonl");

// ④ 反向：逻辑 → 物理
ok("逻辑翻回 v2", toPhysicalPath("deep/records.jsonl", MEM, "v2") === v2.records);
ok("逻辑翻回 v1", toPhysicalPath("deep/records.jsonl", MEM, "v1") === v1.records);
ok("子路径翻回 v2", norm(toPhysicalPath("behavior/diary/2026-12.jsonl", MEM, "v2")) === norm(path.join(v2.diaryDir, "2026-12.jsonl")));
ok("往返一致", toLogicalPath(toPhysicalPath("behavior/core.md", MEM, "v2"), MEM, "v2") === "behavior/core.md");

// ⑥ 前缀冲突：assets/raw-sessions 必须落到 raw/（不能并进 files/），social 进 facts/social
ok("rawSessions 落 raw/", norm(v2.rawSessions) === norm(MEM) + "/raw", norm(v2.rawSessions));
ok("原文子文件翻到 raw/", norm(toPhysicalPath("assets/raw-sessions/index.jsonl", MEM, "v2")) === norm(MEM) + "/raw/index.jsonl");
ok("图片仍在 files/", norm(toPhysicalPath("assets/xx.jpg", MEM, "v2")) === norm(MEM) + "/files/xx.jpg");
ok("social 进 facts/", norm(v2.social) === norm(MEM) + "/facts/social", norm(v2.social));

// ⑤ config.layout：缺省 v1、写 v2 就读到、写错回 v1
fs.mkdirSync(MEM, { recursive: true });
ok("没有 config → v1", layoutNameOf(MEM) === "v1");
fs.writeFileSync(path.join(MEM, "config.json"), JSON.stringify({ layout: "v2" }), "utf8");
ok("config 写 v2 → v2", layoutNameOf(MEM) === "v2");
fs.writeFileSync(path.join(MEM, "config.json"), JSON.stringify({ layout: "v9" }), "utf8");
ok("写错布局 → 回落 v1", layoutNameOf(MEM) === "v1");
ok("合法取值只有 v1/v2", LAYOUTS.join(",") === "v1,v2");

if (fails.length) { console.log(`✗ ${fails.length} 项未过：\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`✓ 路径收口 ${pass} 项全过`);