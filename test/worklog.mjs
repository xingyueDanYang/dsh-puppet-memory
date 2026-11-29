// 2026-11-25（丹阳定 A）：工作日志——每次改动记一行，不落记忆层、不进检索
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-worklog-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, appendWorklog, searchMemory } = mod;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };
const logDir = path.join(TMP, "behavior", "worklog");
const readDay = (date) => fs.readFileSync(path.join(logDir, date + ".md"), "utf8");

try {
  const iso = "2026-11-25T10:30:00.000Z"; // 北京 2026-11-25 18:30
  const r1 = writeMemory({ worklog: { what: "加了工作日志写入口", artifact: "index.js", status: "verified" } });
  ok("返回里说明已写", /工作日志已写/.test(String(r1)), String(r1).slice(0, 40));
  const files1 = fs.readdirSync(logDir);
  ok("生成按日期的文件", files1.length === 1 && /^\d{4}-\d{2}-\d{2}\.md$/.test(files1[0]), files1.join(","));
  const day1 = files1[0].replace(".md", "");
  const body1 = readDay(day1);
  ok("文件头是工作日志标题", /工作日志（北京时间）/.test(body1));
  ok("行首是「- HH:mm ｜ 」", /^- \d{2}:\d{2} ｜ /m.test(body1), body1.slice(-60));
  ok("带产物", /产物：index\.js/.test(body1));
  ok("status=verified → 验过", /验过/.test(body1));

  const r2 = writeMemory({ worklog: { what: "第二条" } });
  ok("默认状态是未验", /第二条.*未验/.test(readDay(day1)));
  ok("两次追加不覆盖", readDay(day1).split("\n").filter((l) => l.startsWith("- ")).length === 2);

  const longWhat = "这是一条很长很长的改动说明".repeat(10);
  writeMemory({ worklog: { what: longWhat } });
  const linesNow = readDay(day1).split("\n").filter((l) => l.startsWith("- "));
  ok("超长 what 被截到 60 字内", !linesNow[2].includes(longWhat));
  ok("整行不超过 120 字", linesNow.every((l) => l.length <= 120), String(Math.max(...linesNow.map((l) => l.length))));
  ok("没有 artifact 就没有产物栏", !/产物：/.test(linesNow[2]));

  const r3 = appendWorklog({ what: "跨零点那条" }, "2026-11-25T16:30:00.000Z"); // 北京 11-26 00:30
  ok("按北京时间分文件（UTC 16:30 → 次日）", r3.date === "2026-11-26", r3.date);

  ok("worklog=true 用 text 当 what", /用 text 记一条/.test(String(writeMemory({ worklog: true, text: "用 text 记一条" }))));
  ok("what 为空被拒", /没写成/.test(String(writeMemory({ worklog: { what: "   " } }))));

  const notesFile = path.join(TMP, "behavior", "notes.jsonl");
  ok("不落 notes", !fs.existsSync(notesFile) || fs.readFileSync(notesFile, "utf8").trim() === "");
  const relFile = path.join(TMP, "behavior", "relations.jsonl");
  ok("不落 relations", !fs.existsSync(relFile) || fs.readFileSync(relFile, "utf8").trim() === "");

  const found = String(searchMemory("加了工作日志写入口", "all", 20));
  // 检索返回的「没有找到…」会把查询词原样回显，所以判据看的是「有没有工作日志行」，不是关键词
  ok("检索不返回工作日志行", !/^- \d{2}:\d{2} ｜ /m.test(found) && !found.includes("产物："), found.slice(0, 40));
  const src = fs.readFileSync(new URL("../index.js", import.meta.url), "utf8");
  ok("schema 里有 worklog 参数", /worklog: \{ type: \["object", "boolean"\]/.test(src));
  ok("工具数没有变化（仍 24 个名字）", !/name: "memory_worklog"/.test(src));
} catch (e) {
  fails.push("抛错：" + (e && e.stack ? e.stack.split("\n")[0] : e));
}

if (fails.length) { console.log("worklog：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
console.log("worklog：" + pass + " 项全部通过");