// 2026-12-08：写法表按文件放（deep/lexicon/*.jsonl），检索里真的生效
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-lex-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/lexicon", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ version: 1, enabled: true, inject: { maxChars: 3000 }, search: { engine: "scan" } }), "utf8");

const writeTable = (name, rows) => fs.writeFileSync(path.join(TMP, "deep", "lexicon", name), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
writeTable("人物.jsonl", [{ variants: ["奥恩", "Ornn"] }]);
writeTable("别名.jsonl", [{ variants: ["大肥鱼", "胖头鱼"] }]);
writeTable("项目.jsonl", [{ variants: ["记忆体", "记忆插件"] }]);

const rows = [
  { hash: "b1", kind: "note", text: "大肥鱼那套题库我跑过一次，633/714。", ts: "2026-12-01T10:00:00+08:00" },
  { hash: "b2", kind: "note", text: "Ornn 是题库作者，群里叫 MoonMoon。", ts: "2026-12-01T10:05:00+08:00" },
  { hash: "b3", kind: "note", text: "记忆体的检索是 bm25，没有向量。", ts: "2026-12-01T10:10:00+08:00" },
  { hash: "b4", kind: "note", text: "今天晚饭煮了米饭，配咸菜。", ts: "2026-12-01T10:20:00+08:00" },
  { hash: "b5", kind: "note", text: "胖头鱼这个叫法只有我这么写。", ts: "2026-12-01T10:30:00+08:00" },
  { hash: "b6", kind: "note", text: "大肥鱼·学图那个库有 31 张图。", ts: "2026-12-01T10:40:00+08:00" },
  { hash: "b7", kind: "note", text: "大肥鱼的旧称是鲸鱼娘，十月退役。", ts: "2026-12-01T10:50:00+08:00" },
  { hash: "b8", kind: "note", text: "星露谷物语我会玩到很晚。", ts: "2026-12-01T11:00:00+08:00" },
];
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };
const search = (q) => String(mod.searchMemory(q, { layers: ["behavior"], limit: 8 }));

try {
  ok("别名：胖头鱼 → 大肥鱼那条", search("胖头鱼").includes("633"), search("胖头鱼").slice(0, 60));
  ok("别名：奥恩 → Ornn 那条", search("奥恩").includes("MoonMoon"), search("奥恩").slice(0, 60));
  ok("繁简：記憶 → 记忆", search("記憶的检索").includes("bm25"), search("記憶的检索").slice(0, 60));
  ok("全角：Ｏｒｎｎ", search("Ｏｒｎｎ").includes("MoonMoon"), search("Ｏｒｎｎ").slice(0, 60));
  ok("无关词不误伤", !search("今天晚饭").includes("MoonMoon"), search("今天晚饭").slice(0, 60));

  const lit = search("大肥鱼");
  ok("原词仍然能搜到", lit.includes("633"), lit.slice(0, 60));
  ok("原词够（≥3 条）时不拿扩展凑数", !lit.includes("只有我这么写"), lit.slice(0, 120));

  const exp = search("胖头鱼");
  ok("扩展命中带写法标记", exp.includes("（写法匹配）"), exp.slice(0, 120));
  ok("扩展能捞到原词覆盖不到的条目", exp.includes("只有我这么写"), exp.slice(0, 120));

  // 加一个新文件：下一轮检索自动生效（按目录签名缓存）
  writeTable("补充.jsonl", [{ variants: ["星露谷", "星露谷物语"] }]);
  fs.utimesSync(path.join(TMP, "deep", "lexicon", "补充.jsonl"), new Date(), new Date(Date.now() + 1000));
  ok("新增文件热生效：星露谷 → 星露谷物语", search("星露谷").includes("很晚"), search("星露谷").slice(0, 60));
} finally {
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
}

console.log(pass + " 项通过" + (fails.length ? "，" + fails.length + " 项失败：" + fails.join("；") : ""));
if (fails.length) process.exitCode = 1;
