// 2026-12-23：用户情绪值（反向情绪）——词表打分 / 加减 / 每小时回落 / 睡醒向 0 挪 3 / 注入节奏
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { moodTick, newMoodState, scoreMoodText, markMoodInjected, renderMoodLine, loadMoodLexicon, towardZero } from "../lib/mood.js";

let pass = 0; const fails = [];
const ok = (n, c, x = "") => { if (c) pass += 1; else fails.push(n + (x ? "（" + x + "）" : "")); };

// ---- 词表打分 ----
ok("词表 307 词", loadMoodLexicon().length === 307, String(loadMoodLexicon().length));
const s1 = scoreMoodText("今天好累");
ok("轻度负向：累 -1", s1.polarity === -1 && s1.strength === 1 && s1.matched.includes("累"), JSON.stringify(s1));
const s2 = scoreMoodText("累死了");
ok("重度负向：累死了 强度2", s2.polarity === -1 && s2.strength === 2, JSON.stringify(s2));
ok("反例：积累不算累", scoreMoodText("积累素材").polarity === 0);
ok("疑问句不计：你累不累", scoreMoodText("你累不累").polarity === 0);
ok("正向：开心 +1", scoreMoodText("我很开心").polarity === 1);
ok("否定：不开心 为负", scoreMoodText("我不开心").polarity === -1);
ok("别人：他烦死了 不计", scoreMoodText("他烦死了").polarity === 0);
ok("中性：还行吧 不计分", scoreMoodText("还行吧").polarity === 0);
ok("否定：不累了 记 0", scoreMoodText("我不累了").polarity === 0);
ok("太好了 强度2", scoreMoodText("太好了").strength === 2);
ok("没词的空串 0", scoreMoodText("上班开会写代码").polarity === 0);
ok("向上取零", towardZero(-5, 3) === -2 && towardZero(2, 3) === 0 && towardZero(8, 3) === 5);

// ---- 时间：每小时回落 / 睡醒 ----
const T0 = Date.parse("2026-12-23T12:00:00.000Z");
let r1 = moodTick(newMoodState(T0), "累死了", T0);
ok("新消息强度2 → -2", r1.state.value === -2 && r1.delta === -2, JSON.stringify(r1.state));
ok("首条非0 → 到点给模型看", r1.due === true);
let st = markMoodInjected(r1.state, T0);
ok("注入后 lastInjectAt/lastInjectTurn 记上", st.lastInjectAt === T0 && st.lastInjectTurn === 1);
let r2 = moodTick(st, "今天有点累", T0 + 10 * 60000);
ok("单次轻度只记不动", r2.delta === 0 && r2.state.value === -2 && r2.state.streak === 1, JSON.stringify(r2.state));
ok("不到 30 分钟不再注入", r2.due === false);
let r3 = moodTick(r2.state, "还是有点累", T0 + 20 * 60000);
ok("连续第二条轻度 → -1", r3.delta === -1 && r3.state.value === -3, JSON.stringify(r3));
let r4 = moodTick(r3.state, "还行", T0 + 30 * 60000);
ok("中性消息清掉连续计数", r4.state.streak === 0);
ok("30 分钟到点 → 再给模型看", r4.due === true);
let r4i = markMoodInjected(r4.state, T0 + 30 * 60000);
let r5 = moodTick(r4i, "周日在家歇着", T0 + 90 * 60000);
ok("过 1 小时 → 往 0 回 1 格", Math.abs(r5.decayed) === 1 && r5.state.value === -2, JSON.stringify(r5));
// 睡醒：跳过每小时衰减，向 0 挪 3 格
let sleepy = { ...newMoodState(T0), value: -8 };
let r6 = moodTick(sleepy, "醒了", T0 + 7 * 3600000);
ok("≥6h 算睡醒：-8 → -5", r6.wake === true && Math.abs(r6.shifted) === 3 && r6.state.value === -5 && r6.decayed === 0, JSON.stringify(r6));
let r7 = moodTick({ ...newMoodState(T0), value: 2 }, "醒了", T0 + 6 * 3600000);
ok("睡醒 |值|≤3 → 归 0", r7.wake === true && r7.state.value === 0);
let r8 = moodTick({ ...newMoodState(T0), value: -8 }, "五小时后", T0 + 5 * 3600000);
ok("5 小时不算睡醒（仍是每小时回落）", r8.wake === false && Math.abs(r8.decayed) === 5 && r8.state.value === -3, JSON.stringify(r8));
let r9 = moodTick({ ...newMoodState(T0), value: -10 }, "累死了", T0);
ok("下限 -10 封死", r9.state.value === -10);
let r10 = moodTick({ ...newMoodState(T0), value: 10 }, "太好了", T0);
ok("上限 +10 封死", r10.state.value === 10);
ok("情绪 0 不给模型看", renderMoodLine({ value: 0 }) === "");
ok("情绪行标「推测」且带值", /【用户情绪·推测】-5\/10/.test(renderMoodLine({ value: -5 })));

// ---- 18 轮：每 10 轮也是一种到点 ----
let st10 = markMoodInjected({ ...newMoodState(T0), value: -4, turns: 0, lastInjectAt: T0, lastInjectTurn: 0 }, T0);
let dueAt = -1;
for (let i = 1; i <= 12; i += 1) {
  const rr = moodTick(st10, "好的", T0 + i * 1000);
  st10 = rr.state;
  if (rr.due) { dueAt = i; break; }
}
ok("10 轮后按轮次到点（还没到30分钟）", dueAt === 10, String(dueAt));

console.log(fails.length ? "❌ user-mood：" + pass + " 过，" + fails.length + " 失败\n   - " + fails.join("\n   - ") : "✅ user-mood：" + pass + " 项全过");
if (fails.length) process.exit(1);
