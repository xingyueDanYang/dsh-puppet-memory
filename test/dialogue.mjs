// 0.73.4：对话原文文件（按天、按轮），检索读它而不是直接读原始会话 / 不再只读日记的400字短字段。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-dialogue-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, diary: { fullText: true, maxChars: 200000 }, backup: { enabled: false } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const dlg = await import(new URL("../lib/dialogue.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? "（" + e + "）" : "")); };

const A = "回答开头 " + "铺陈".repeat(500) + " 尾巴暗语-ALPHA-END";
const UK = "第一问：" + "细节".repeat(50) + " 用户尾巴-USER-END";
const dayRec = dlg.makeDialogueRecord({ ts: "2026-12-20T16:30:00.000Z", round: 1, session: "s", sourceHash: "abc", user: "u", assistant: "a" });
ok("北京时间日界：UTC 16:30 算次日", dayRec.day === "2026-12-21" && dayRec.id === "D-20261221-0001", JSON.stringify(dayRec));
ok("hash 稳定、与日记 sourceHash 分开", dayRec.hash.length === 16 && dayRec.hash !== dayRec.sourceHash && dayRec.kind === "dialogue");

const agent = { session: { header: { id: "session-test", cwd: "E:\\test" } } };
const mk = (u, a) => [{ type: "user/message", data: { source: { kind: "user" }, content: [{ type: "text", text: u }] } }, { type: "assistant/message", data: { message: { content: [{ type: "text", text: a }] } } }];
mod.writeTurnDiary(agent, mk(UK, A));
mod.writeTurnDiary(agent, mk("蓝色星原", "露米在第一章登场。"));
mod.writeTurnDiary(agent, mk("露米呢", "露米是一条龙。"));
const dir = path.join(TMP, "deep", "dialogue");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"));
ok("writeTurnDiary 自动落按天对话文件", files.length === 1, files.join(","));
let rows = fs.readFileSync(path.join(dir, files[0]), "utf8").trim().split("\n").map(JSON.parse);
ok("按天文件里一轮一行、round 递增、id 稳定", rows.length === 3 && rows[0].round === 1 && rows[2].round === 3 && rows[2].id === "D-" + rows[2].day.replace(/-/g, "") + "-0003", JSON.stringify(rows.map((r) => [r.id, r.round])));
ok("原文保留全文和换行，不被日记 400 字截断", rows[0].user === UK && rows[0].assistant === A && A.includes("尾巴暗语") && !rows[0].assistant.endsWith("…"), String(rows[0].assistant.length));
ok("记录带 sourceHash / textSource / seq-less 也能写", rows[0].sourceHash && rows[0].textSource === "live-events", JSON.stringify(rows[0].textSource));
let sd = String(mod.searchMemory("尾巴暗语", "dialogue", 5));
ok("memory_read layer=dialogue 能搜到 800 字之后才有的词", sd.includes("deep/dialogue/") && sd.includes("第一问") && !sd.includes("没有找到"), sd.slice(0, 200));
let sa = String(mod.searchMemory("尾巴暗语", "all", 5));
ok("默认 all 检索读到对话原文，旧 diary turn 不重复冒出", sa.includes("deep/dialogue/") && !sa.includes("behavior/diary"), sa.slice(0, 200));
let dr = String(mod.deepRecallRaw("尾巴暗语", 3));
ok("深度回想优先读对话文件（不是日记短字段）", dr.includes("命中") && dr.includes("尾巴暗语"), dr.slice(0, 120));
let dr2 = String(mod.deepRecallRaw("蓝色星原 露米", 3));
ok("深度回想仍可跨 3 轮同窗命中", dr2.includes("命中"), dr2.slice(0, 120));

// 标注：对话文件行可直接加字段，不改原始会话；检索仍能用
rows[0].note = "已标注：这条讲尾巴"; rows[0].tags = ["测试"];
fs.writeFileSync(path.join(dir, files[0]), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
let after = fs.readFileSync(path.join(dir, files[0]), "utf8").split("\n").filter(Boolean).map(JSON.parse);
ok("每轮独立可标注（行内加 note/tags 后仍是独立行）", after[0].note === "已标注：这条讲尾巴" && after[1].note === undefined && after[2].round === 3);

if (fails.length) { console.log("失败 " + fails.length + " 项：\n- " + fails.join("\n- ")); process.exitCode = 1; }
else console.log("通过 " + pass + " 项，失败 0 项\n全部通过");
