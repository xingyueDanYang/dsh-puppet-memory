// 2026-12-21：日期检索的事件词——不再把「2025年」拆成 20/02/25 去撞日记里的 20:26 时间戳。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseDaySpans, eventGrams, hitGrams, buildDayBlock } from "../lib/dayspan.js";

let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

const q = "这不是不是你的问题，2025年，ai绘画还在抵制，今天已经拥抱了";
const g = eventGrams(q);
ok("年份不拆成 20/25 碎片", !g.includes("20") && !g.includes("25") && !g.includes("02") && !g.includes("5年") && !g.includes("年a"), JSON.stringify(g));
ok("整词 2025、ai 保留", g.includes("2025") && g.includes("ai"), JSON.stringify(g));
ok("实在的事件词还在（绘画/抵制/拥抱）", g.includes("绘画") && g.includes("抵制") && g.includes("拥抱"), JSON.stringify(g));
ok("已经 这种常见副词不算事件词", !g.includes("已经"));
const g2 = eventGrams("绘画，编程");
ok("标点两侧不拼词", g2.includes("绘画") && g2.includes("编程") && !g2.includes("画编"));
ok("字母词不区分大小写", hitGrams("今天聊了 GPT 模型", eventGrams("gpt")).includes("gpt"));
const longHan = "今天天气很好我们一起去公园玩儿然后吃饭聊天看电影到处走走看风景拍很多照片" + " 2025 gpt 6.3";
const longG = eventGrams(longHan);
ok("长中文句也挤不掉字母词", longG.includes("2025") && longG.includes("gpt") && longG.includes("6.3"), JSON.stringify(longG).slice(0,150));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-dayspan-"));
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
const writeDiary = (rows) => fs.writeFileSync(path.join(TMP, "behavior", "diary", "2026-12.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const paths = { diaryDir: path.join(TMP, "behavior", "diary"), relations: path.join(TMP, "norel.jsonl"), user: path.join(TMP, "nouser.jsonl") };
const now = Date.parse("2026-12-21T13:46:39Z"); // 北京时间 21:46
const d = parseDaySpans(q, now, 1);
ok("今天 → 12-21 一天", d.spans.length === 1, JSON.stringify(d.spans.length));

writeDiary([{ kind: "turn", ts: "2026-12-21T12:33:25.666Z", user: "多试几次", assistant: "刚才连着两次，都刚好超过 0.60 这条线： - 20:26，你发的 B 站链接 → 带出 BM25…已经记在 live-observations.md" }]);
let block = buildDayBlock({ spans: d.spans, stripped: d.stripped, paths, nowMs: now, maxLines: 3, maxChars: 300 });
ok("旧 20:26 日记不再被误捞", block === "", block.slice(0, 120));

writeDiary([{ kind: "turn", ts: "2026-12-21T12:33:25.666Z", user: "今天聊 AI 绘画和抵制", assistant: "聊了绘画与抵制。" }]);
block = buildDayBlock({ spans: d.spans, stripped: d.stripped, paths, nowMs: now, maxLines: 3, maxChars: 300 });
ok("真聊到绘画的当天日记还能捞到", Boolean(block && block.includes("绘画") && block.includes("今天聊 AI 绘画和抵制")), block.slice(0, 160));
ok("命中里不再出现裸数字", block && !/（命中：[^）]*\b20\b/.test(block), block.slice(0, 200));

if (fails.length) { console.error("✗ dayspan：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ dayspan：" + pass + " 项全部通过");
