// 2026-12-24：OCR 字进「当轮触发文本」——真跑 apply + pre-step，确认常言 / 书签能靠图里的字命中。
// Windows-only（走真 Windows.Media.Ocr）；读的是 test/fixtures/vision-hook-text.png（大睡觉理论 小睡 中睡 大睡）。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") { console.log("vision-hook-text：非 Windows，跳过"); process.exit(0); }
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, "fixtures", "vision-hook-text.png");
if (!fs.existsSync(FIXTURE)) { console.error("缺 fixtures/vision-hook-text.png"); process.exit(1); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-vision-hook-"));
process.env.MEMORY_TOOLSET = "full";
process.env.DSH_MEMORY_DIR = TMP;
process.env.DSH_HOME = path.join(TMP, ".dsh");
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const baseCfg = { enabled: true, backup: { enabled: false }, inject: { maxChars: 2000, mode: "first-step" }, visionTrigger: { enabled: true, describe: false } };
fs.writeFileSync(path.join(TMP, "config.json"), J(baseCfg), "utf8");
fs.writeFileSync(path.join(TMP, "deep", "sayings.jsonl"), J({ kind: "saying", keyword: "大睡觉理论", meaning: "一张梗图里的词：小睡、中睡、大睡。", hash: "s111111111111111" }) + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "deep", "lorebook.jsonl"), J({ id: "l111111111111111", name: "大睡觉理论", keywords: ["大睡觉理论"], content: "大睡觉理论书签内容：睡觉不是绩效。", enabled: true }) + "\n", "utf8");
const buf = fs.readFileSync(FIXTURE);
const HEX = crypto.createHash("sha256").update(buf).digest("hex");
const imgPath = path.join(process.env.DSH_HOME, "attachments", "v1", "objects", HEX.slice(0, 2), HEX);
fs.mkdirSync(path.dirname(imgPath), { recursive: true });
fs.writeFileSync(imgPath, buf);

const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

const handlers = new Map(); const tools = [];
const ctx = { handlers, toolList: tools, on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; }, tools: { register: (d) => tools.push(d) }, effect(fn) { try { fn(); } catch {} }, inject() {}, agentDefaultModel: { currentSelection: () => ({ provider: "fake", model: "fake-model" }) }, get() { return null; } };
let applyErr = ""; try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply() 不抛异常", !applyErr, applyErr);
const rawPreStep = handlers.get("agent/pre-step")?.[0];
ok("pre-step 注册上了", typeof rawPreStep === "function");

const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
const say = (decision) => (decision?.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""))).join("\n");
async function turn(agent, content) {
  const messages = [{ id: "m-" + Math.random().toString(36).slice(2), role: "user", source: { kind: "user" }, content }];
  const decision = await rawPreStep({ agent, signal: undefined, messages }, async () => ({ kind: "enter", messages }));
  return say(decision);
}
const imgBlock = { type: "image", attachment: { attachmentId: `sha256:${HEX}`, mediaType: "image/png", width: 900, height: 220, bytes: buf.length, name: "vision-hook-text.png" } };
const imageContent = [imgBlock, { type: "text", text: "看看这张图" }];

const a1 = mkAgent("vision-hook-s1");
const warm = await turn(a1, [{ type: "text", text: "热身一句" }]);
ok("热身轮不触发常言书签", !warm.includes("【记忆·常言】") && !warm.includes("大睡觉理论书签内容"), warm.slice(0, 120));
const got = await turn(a1, imageContent);
ok("图里的 OCR 字命中常言（【记忆·常言】）", got.includes("【记忆·常言】") && got.includes("大睡觉理论"), got.slice(-500));
ok("图里的 OCR 字命中书签/世界书", got.includes("大睡觉理论书签内容"), got.slice(-500));

// 同图、关掉 visionTrigger → 不再靠 OCR 触发（证明命中的是图里的字，不是“看看这张图”）
const offCfg = JSON.parse(fs.readFileSync(path.join(TMP, "config.json"), "utf8"));
offCfg.visionTrigger = { ...offCfg.visionTrigger, enabled: false };
fs.writeFileSync(path.join(TMP, "config.json"), J(offCfg), "utf8");
const a2 = mkAgent("vision-hook-s2");
await turn(a2, [{ type: "text", text: "热身一句" }]);
const gotOff = await turn(a2, imageContent);
ok("关掉 visionTrigger 后同一张图不再触发常言", !gotOff.includes("【记忆·常言】"), gotOff.slice(-200));

if (fails.length) { console.error("✗ vision-hook-text：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ vision-hook-text：" + pass + " 项全部通过");
process.exit(0);
