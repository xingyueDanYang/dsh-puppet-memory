import test from "node:test";
import assert from "node:assert/strict";
import { stripCardSources, countCardSources } from "../lib/cards.js";

test("圆括号出处被剥掉，正文保留", () => {
  const t = "【对外】发出的东西记日志〔出处：丹阳 2026-12-09〕\n【范围】只改被要求的那一处";
  assert.equal(stripCardSources(t), "【对外】发出的东西记日志\n【范围】只改被要求的那一处");
});

test("行尾 ｜来源：… 整段剥掉", () => {
  const t = "时间口径一律北京时间 ｜来源：丹阳 2026-11-20";
  assert.equal(stripCardSources(t), "时间口径一律北京时间");
});

test("出处不计入字数，正文照计", () => {
  const t = "规则一〔出处：会话 A〕";
  assert.equal(stripCardSources(t).length, 3);
  assert.equal(countCardSources(t), "〔出处：会话 A〕".length);
});

test("没有出处的文本原样返回", () => {
  const t = "【称呼】我叫雪风大人\n【用户】丹阳";
  assert.equal(stripCardSources(t), t);
});

test("连续空行压成一行空行", () => {
  const t = "A〔出处：x〕\n\n\nB";
  assert.equal(stripCardSources(t), "A\n\nB");
});

test("空输入不炸", () => {
  assert.equal(stripCardSources(""), "");
  assert.equal(stripCardSources(null), "");
  assert.equal(countCardSources(undefined), 0);
});
