// 0.69.0：经验卡（experience）——用现有 memory_write/memory_read 存取，不添新工具。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-experience-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 1600, mode: "first-step" }, backup: { enabled: false } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, locateMemory, buildRecallInjection } = mod;
import { buildPaths } from "../lib/layout.js";
const expFile = path.join(TMP, "deep", "experiences.jsonl");
const rows = () => (fs.existsSync(expFile) ? fs.readFileSync(expFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };
const v2paths = buildPaths(TMP, "v2");
ok("v2 布局也有 experiences 路径", v2paths.experiences === path.join(TMP, "facts", "experiences.jsonl"));

// 必填与格式闸门
ok("缺 situation/judgment 不写", writeMemory({ layer: "experience", situation: "只有情境" }).includes("需要 situation"), "missing fields");
ok("缺字段时文件仍空", rows().length === 0);
ok("situation 太长拒写", writeMemory({ layer: "experience", situation: "啊".repeat(81), judgment: "做" }).includes("太长"));
ok("triggers 超过 6 个拒写", writeMemory({ layer: "experience", situation: "情境", judgment: "判断", triggers: ["a","b","c","d","e","f","g"] }).includes("最多 6 个"));
ok("非法 maturity 拒写", writeMemory({ layer: "experience", situation: "情境", judgment: "判断", maturity: "certain" }).includes("maturity 只能是"));
ok("不存在的 supersedes 拒写", writeMemory({ layer: "experience", situation: "情境", judgment: "判断", supersedes: ["deadbeefdeadbeef"] }).includes("找不到经验卡"));

const w1 = writeMemory({
  layer: "experience",
  situation: "决定要不要新增工具或入口之前",
  judgment: "先找现有工具能不能做，能复用就不新增工具",
  basis: "2026-12-18 木偶记忆经验层：沿用 memory_write/memory_read 扩一层，结果 0 新工具",
  boundary: "现有工具确实缺这项能力时不适用",
  triggers: ["要不要加新工具", "能不能复用旧入口"],
  state: "done",
  proof: "丹阳 2026-12-18 说：好的，你做吧",
  tags: ["记忆"],
  maturity: "candidate",
});
ok("写入经验卡成功", w1.includes("已写入经验卡（候选）") && w1.includes("〔做过〕"), w1.slice(0, 120));
let r = rows();
ok("落盘到 deep/experiences.jsonl", r.length === 1 && r[0].kind === "experience");
const hash1 = String(r[0]?.hash || "");
ok("hash 是 16 位十六进制", /^[0-9a-f]{16}$/.test(hash1), hash1);
ok("四个字段落盘", r[0].situation === "决定要不要新增工具或入口之前" && r[0].judgment.includes("能复用就不新增工具") && r[0].basis.includes("0 新工具") && r[0].boundary.includes("不适用"));
ok("triggers 是数组", Array.isArray(r[0].triggers) && r[0].triggers.length === 2);
ok("text 包含结构化判断", r[0].text.includes("经验（候选）") && r[0].text.includes("情境：") && r[0].text.includes("判断：") && r[0].text.includes("依据：") && r[0].text.includes("边界："));
ok("state/proof 保留", r[0].state === "done" && r[0].proof.includes("丹阳"));
const statsText = String(mod.buildStats() || "");
ok("status 报经验卡数量", statsText.includes("经验卡：1 张（已验证 0 / 候选 1）"), statsText.match(/.*经验卡.*/)?.[0] || "");
const loc1 = String(locateMemory({ hash: hash1.slice(0, 8) }) || "");
ok("locate 按 hash 能取回经验卡", loc1.includes(hash1) && loc1.includes("情境：") && loc1.includes("判断："), loc1.slice(0, 200));

// 检索：层、all、kind、触发词、状态
let s = String(searchMemory("复用旧入口", "experience", 20));
ok("experience 层按 trigger 搜到", s.includes(hash1), s.slice(0, 200));
s = String(searchMemory("能不能复用旧入口", "all", 20));
ok("all 也能找到经验卡", s.includes(hash1));
s = String(searchMemory("新工具", { layer: "experience", kind: "experience", limit: 10 }));
ok("kind=experience 能过滤", s.includes(hash1));
s = String(searchMemory("新工具", { layer: "experience", status: "done" }));
ok("state=done 能筛到", s.includes(hash1));
ok("错误层名提示里有 experience", String(searchMemory("新工具", "experience-nope", 5)).includes("experience"));
const autoRec = String(buildRecallInjection({ recall: { enabled: true, minStrong: 2, maxLines: 4 } }, "这次要不要加新工具，能不能复用旧入口？") || "");
ok("trigger 命中顺手取回并给判断", autoRec.includes("[experience]") && autoRec.includes("能复用就不新增工具") && autoRec.includes(hash1), autoRec.slice(0, 300));

// 幂等
const wdup = writeMemory({ layer: "experience", situation: "决定要不要新增工具或入口之前", judgment: "先找现有工具能不能做，能复用就不新增工具", basis: "2026-12-18 木偶记忆经验层：沿用 memory_write/memory_read 扩一层，结果 0 新工具", boundary: "现有工具确实缺这项能力时不适用", triggers: ["要不要加新工具", "能不能复用旧入口"], state: "done" });
ok("同内容不重复写", wdup.includes("已有同内容经验卡") && rows().length === 1, wdup.slice(0, 80));
ok("候选经验被检索标出来源", String(searchMemory("新工具", "experience", 5)).includes("经验（候选）"));

// 按 hash 原地改：只传 maturity 应保留其余字段
const wup = writeMemory({ layer: "experience", hash: hash1.slice(0, 8), maturity: "confirmed" });
ok("按 hash 更新成功", wup.includes("已更新经验卡（已验证）") && rows().length === 1, wup.slice(0, 120));
ok("更新只改 maturity，字段仍在", rows()[0].maturity === "confirmed" && rows()[0].judgment.includes("能复用就不新增工具") && rows()[0].triggers.length === 2);
ok("更新后检索标已验证", String(searchMemory("新工具", "experience", 5)).includes("经验（已验证）"));

// 新证据取代旧卡：旧卡标已结束，默认检索看不到，includeEnded 能回查
const w2 = writeMemory({
  layer: "experience", situation: "决定要不要新增工具或入口之前", judgment: "先查已有经验卡与 memory_read 是否够用；不够才新增工具",
  basis: "2026-12-18 更新：沿用现有入口成功；新证据指向旧卡", boundary: "现有工具确实缺这项能力时不适用",
  triggers: ["要不要加新工具", "能不能复用旧入口"], maturity: "confirmed", state: "done", supersedes: [hash1],
});
ok("写入取代卡成功", w2.includes("已写入经验卡（已验证）"), w2.slice(0, 100));
ok("经验文件现在两张", rows().length === 2);
const h2 = String(rows()[1]?.hash || "");
let sd = String(searchMemory("新工具", "experience", 20));
ok("默认检索只给新生效卡", sd.includes(h2) && !sd.includes(hash1), sd.slice(0, 250));
let se = String(searchMemory("新工具", { layer: "experience", includeEnded: true, limit: 20 }));
ok("includeEnded 能回查旧卡并标已结束", se.includes(hash1) && se.includes("已结束"), se.slice(0, 250));

if (fails.length) { console.log(`失败 ${fails.length} 项：\n- ` + fails.join("\n- ")); process.exitCode = 1; } else { console.log(`通过 ${pass} 项，失败 0 项\n全部通过`); }
