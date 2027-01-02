// 关系主词提示：触发源只来自 personCard 人物主档，只认主名/别名（不再看 tags 子条或 meaning 全文）
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-relcue-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
const rows = [
  { keyword: "克劳德（Claude）", meaning: "百合 CP 那位", tags: ["称呼", "身份"], hash: "r1", personCard: true, aliases: ["克劳德大佬"] },
  { keyword: "雪风", meaning: "称呼与别名", tags: ["称呼", "身份"], aliases: "雪风,雪风大人,猫娘", hash: "r2", personCard: true, noCue: true },
  { keyword: "带标签的子条", meaning: "雪风大人", tags: ["称呼", "身份"], hash: "r6" },
  { keyword: "大肥鱼（二创角色）", meaning: "说明", aliases: ["大肥鱼"], hash: "r7", personCard: true },
  { keyword: "豆包（Seed）", meaning: "测试", aliases: ["Seed"], hash: "r8", personCard: true },
  { keyword: "记忆插件", meaning: "插件本身", tags: ["插件", "工作"], hash: "r3" },
  { keyword: "小黑盒评论区回复规矩", meaning: "口径", tags: ["工作"], hash: "r4" },
  { keyword: "已废的人名", meaning: "不参与", tags: ["称呼"], hash: "r5", voided: { reason: "test" } },
];
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.writeFileSync(path.join(TMP, "behavior", "diary", "2026-12-19.jsonl"), JSON.stringify({ kind: "turn", ts: "2026-12-19T00:00:00.000Z", user: "上次聊到克劳德，说他是个好同事", assistant: "嗯", hash: "d-prev" }) + "\n", "utf8");

const { buildRelationCue, buildRelationCueWithCooldown, commitPendingSideEffects } = await import(new URL("../index.js", import.meta.url).href);

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(`${n}${x ? `（${x}）` : ""}`));

const a = buildRelationCue("我和克劳德聊了会");
ok("人名命中", a.includes("克劳德"), a);
ok("人物提到触发带红线以上：简单介绍", a.includes("简单介绍：百合 CP 那位"), a);
ok("最近提到取的是上一次日记里的那条，不是刚发的这句", a.split("\n").filter((x) => x.startsWith("最近提到：")).length === 1 && a.includes("最近提到：") && a.includes("上次聊到克劳德") && !a.includes("最近提到：我和克劳德聊了会"), a);
const b = buildRelationCue("雪风大人在吗");
ok("noCue 的雪风不触发", b === "", b);
const aliasHit = buildRelationCue("克劳德大佬在吗");
ok("别名算代称，且报的是命中的词", aliasHit.includes("克劳德大佬"), aliasHit);
const c = buildRelationCue("记忆插件又出问题了");
ok("非人物主档（哪怕带身份标签）不触发", c === "" && buildRelationCue("带标签的子条") === "", c);
const d = buildRelationCue("小黑盒那个帖子");
ok("话题主词不触发", d === "", d);
const e = buildRelationCue("今天天气不错");
ok("没提人就不提示", e === "", e);
const f = buildRelationCue("克劳德 雪风 猫娘 雪风大人");
const fHead = f.split("\n")[0];
ok("最多三个词，且 noCue 的雪风不触发（看触发词行）", (fHead.match(/、/g) || []).length <= 2 && !fHead.includes("雪风"), f);
ok("描述性括注「二创角色」不当触发词", buildRelationCue("这是一个二创角色") === "", buildRelationCue("这是一个二创角色"));
ok("主名 大肥鱼 仍触发", buildRelationCue("大肥鱼").includes("大肥鱼"));
ok("英文别名大小写不敏感", buildRelationCue("seed今天在吗").includes("Seed"), buildRelationCue("seed今天在吗"));
ok("别名不做子串误触发：Seedance 不触发", buildRelationCue("Seedance 2.0 来了") === "", buildRelationCue("Seedance 2.0 来了"));

// 2026-12-20：人物触发冷却（默认 6h，同一人冷却内不再提示；别的人不受影响）
const T0 = Date.UTC(2026, 11, 20, 0, 0, 0);
let cc1 = buildRelationCueWithCooldown("克劳德来了", {}, T0);
commitPendingSideEffects();
ok("冷却测试：第一次触发有提示", cc1.includes("克劳德"), cc1);
let cc2 = buildRelationCueWithCooldown("克劳德又来了", {}, T0 + 3600 * 1000);
ok("冷却测试：6 小时内同一个人不再提示", cc2 === "", cc2);
let cc3 = buildRelationCueWithCooldown("大肥鱼来了", {}, T0 + 3600 * 1000);
ok("冷却测试：别的人照常提示", cc3.includes("大肥鱼"), cc3);
commitPendingSideEffects();
let cc4 = buildRelationCueWithCooldown("克劳德又来了", {}, T0 + 6 * 3600 * 1000 + 1);
ok("冷却测试：6 小时后同一个人可再次提示", cc4.includes("克劳德"), cc4);
commitPendingSideEffects();
let cc5 = buildRelationCueWithCooldown("克劳德", { relationCue: { cooldownHours: 0 } }, T0 + 6 * 3600 * 1000 + 2);
ok("冷却测试：cooldownHours=0 关闭冷却", cc5.includes("克劳德"), cc5);

if (fails.length) {
  console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
  for (const x of fails) console.log("  ✗ " + x);
  process.exit(1);
}
console.log(`通过 ${pass} 项，失败 0 项`);
console.log("全部通过");
