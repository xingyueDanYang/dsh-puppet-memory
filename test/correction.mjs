// 2026-11-26：改口/纠正——同属性换值要标出来
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-corr-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchRecords, formatRecordRow } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
const top = (q) => (searchRecords(q, 5) || [])[0] || {};
try {
  writeMemory({ layer: "note", text: "体重记录一", records: [{ sub: "汤团", attr: "体重", state: "八斤半" }] });
  ok("首条是记录", top("汤团").state === "八斤半", JSON.stringify(top("汤团")).slice(0, 80));
  ok("首条不带改口", !top("汤团").corrected);
  writeMemory({ layer: "note", text: "体重记录二", records: [{ sub: "汤团", attr: "体重", state: "九斤二" }] });
  const r2 = top("汤团");
  ok("换值保留先前", r2.prev === "八斤半", JSON.stringify(r2).slice(0, 100));
  ok("普通换值不标改口", !r2.corrected, JSON.stringify(r2).slice(0, 100));
  ok("格式化显示「后改；先前」", formatRecordRow(r2).includes("后改；先前：八斤半"), formatRecordRow(r2));
  writeMemory({ layer: "note", text: "改口", records: [{ sub: "汤团", attr: "体重", state: "不是九斤二，是九斤四" }] });
  const r3 = top("汤团");
  ok("改口句式被识别", r3.corrected === true, JSON.stringify(r3).slice(0, 100));
  ok("格式化显示「改口」", formatRecordRow(r3).includes("改口"), formatRecordRow(r3));
  writeMemory({ layer: "note", text: "显式改口", records: [{ sub: "霜霜", attr: "生日", state: "5月2日", corrected: true }] });
  ok("显式 corrected 生效", top("霜霜").corrected === true);
  ok("无先前也标〔改口〕", formatRecordRow(top("霜霜")).includes("改口"), formatRecordRow(top("霜霜")));
} catch (e) { fails.push("异常：" + (e && e.message)); }
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }