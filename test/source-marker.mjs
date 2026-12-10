import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-src-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, backup: { enabled: false } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, sourceOrSelf } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
const rows = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const NOTES = path.join(TMP, "behavior", "notes.jsonl");
const MEMO = path.join(TMP, "behavior", "memo.jsonl");
const REL = path.join(TMP, "behavior", "relations.jsonl");
const SAY = path.join(TMP, "deep", "sayings.jsonl");

ok("空串→无出处", sourceOrSelf("") === "无出处（自述）");
ok("空白→无出处", sourceOrSelf("   ") === "无出处（自述）");
ok("有出处原样保留", sourceOrSelf("2026-12-10 丹阳") === "2026-12-10 丹阳");

writeMemory({ layer: "note", text: "测试笔记没有出处" });
ok("笔记无出处被标", rows(NOTES).pop()?.source === "无出处（自述）", JSON.stringify(rows(NOTES).pop()?.source));
writeMemory({ layer: "note", text: "测试笔记有出处", source: "2026-12-10 测试" });
ok("笔记有出处保留", rows(NOTES).pop()?.source === "2026-12-10 测试");
writeMemory({ layer: "memo", text: "测试便签没有出处" });
ok("便签无出处被标", rows(MEMO).pop()?.source === "无出处（自述）");
writeMemory({ layer: "relation", keyword: "测试关系", meaning: "测试关系内容" });
ok("关系无出处被标", rows(REL).pop()?.source === "无出处（自述）");
writeMemory({ layer: "saying", keyword: "测试常言", meaning: "测试常言意思" });
ok("常言无出处被标", rows(SAY).pop()?.source === "无出处（自述）");

console.log((fails.length ? "✗ " : "✓ ") + `source-marker: ${pass} 通过，${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
if (fails.length) process.exit(1);
