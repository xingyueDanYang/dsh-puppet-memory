// 2026-12-25 OAM 借鉴：字段加权 / 对话来源门控 / 三档 recall level。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-oam-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ version: 1, enabled: true, backup: { enabled: false }, brief: { enabled: false }, search: { engine: "scan" }, recall: { enabled: true, minStrong: 2, maxLines: 3, showWeak: false, level: "normal" } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, recallView, updateRecall, buildRecallInjection } = mod;
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? `（${extra}）` : "")));

try {
  // 1) OAM fts_rank_weights：同一个词，在 keyword(标题)里命中要比只在正文里靠前
  writeMemory({ layer: "relation", keyword: "雾港灯塔规则", meaning: "海边雾天行船要遵守的通行规则。" });
  writeMemory({ layer: "relation", keyword: "海边杂记", meaning: "杂记里也提到雾港灯塔规则这一条。" });
  const fw = String(searchMemory("雾港灯塔规则", { layers: ["all"], limit: 10 }));
  const iTitle = fw.indexOf("雾港灯塔规则");
  const iBody = fw.indexOf("海边杂记");
  ok("标题命中排在有同词的正文条目前面", iTitle >= 0 && iBody >= 0 && iTitle < iBody, fw.slice(0, 260));

  // 2) 来源门控：只命中助手那侧的对话，在全层 search 里默认不算数
  const H1 = "d1d1d1d1d1d1d1d1"; const H2 = "d2d2d2d2d2d2d2d2";
  const dlg = [
    { kind: "dialogue", id: "D-OAM-1", hash: H1, ts: "2026-12-25T10:00:00.000Z", user: "今天天气一般", assistant: "我们把这叫星舰鸡排计划", seqFrom: 1, seqTo: 2, where: "s#1-2" },
    { kind: "dialogue", id: "D-OAM-2", hash: H2, ts: "2026-12-25T10:01:00.000Z", user: "我在研究海豚电波", assistant: "好的", seqFrom: 3, seqTo: 4, where: "s#3-4" },
  ];
  fs.writeFileSync(path.join(TMP, "deep", "dialogue", "2026-12-25.jsonl"), dlg.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
  const gated = String(searchMemory("星舰鸡排计划", { layers: ["all"], limit: 10 }));
  ok("只命中助手侧 → 全层 search 不列出该对话", !gated.includes(H1) && gated.includes("没有找到"), gated.slice(0, 240));
  ok("并注明来源门控挡了几条", gated.includes("来源门控"), gated.slice(0, 240));
  const userHit = String(searchMemory("海豚电波", { layers: ["all"], limit: 10 }));
  ok("user 侧也命中 → 对话仍能列出", userHit.includes(H2) || userHit.includes("海豚电波"), userHit.slice(0, 240));
  const direct = String(searchMemory("星舰鸡排计划", { layers: ["dialogue"], limit: 10 }));
  ok("显式 layer=dialogue 直查不过门（还能搜到）", direct.includes(H1) || direct.includes("星舰鸡排计划"), direct.slice(0, 240));
  // 有非对话层的事实命中作证 → 放行
  writeMemory({ layer: "note", text: "星舰鸡排计划是船上的暗号。" });
  const witnessed = String(searchMemory("星舰鸡排计划", { layers: ["all"], limit: 10 }));
  ok("有事实作证 → 对话放行", witnessed.includes(H1) || witnessed.includes("星舰鸡排计划"), witnessed.slice(0, 400));

  // 3) 三档 recall level：fast 收紧（maxLines-1），deep 放宽（minStrong-1, maxLines+2）
  for (const k of ["暗号甲", "暗号乙", "暗号丙", "暗号丁"]) writeMemory({ layer: "relation", keyword: k, meaning: `这是一条只在测试里用的${k}。` });
  const q = "暗号甲 暗号乙 暗号丙 暗号丁 帮我想想";
  const fastText = String(buildRecallInjection({ recall: { enabled: true, minStrong: 2, maxLines: 3, showWeak: false, level: "fast" } }, q));
  const deepText = String(buildRecallInjection({ recall: { enabled: true, minStrong: 2, maxLines: 3, showWeak: false, level: "deep" } }, q));
  ok("fast 收紧后少一条（暗号丁 不进）", !fastText.includes("暗号丁"), fastText.slice(0, 400));
  ok("deep 放宽后多条（暗号丁 进了）", deepText.includes("暗号丁"), deepText.slice(0, 400));
  updateRecall({ level: "deep" });
  ok("updateRecall level 生效", recallView().level === "deep", JSON.stringify(recallView()).slice(0, 200));
  updateRecall({ level: "fast" });
  ok("切回 fast 也能存", recallView().level === "fast");
  updateRecall({ level: "normal" });
} catch (err) {
  fails.push("异常：" + (err?.stack || err));
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}
if (fails.length) { console.log(`✗ oam-lessons：${pass} 过，${fails.length} 失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✓ oam-lessons：${pass} 项全部通过`);
