// 0.70.0 视觉触发小实验：OCR 文本先触发经验卡；无字图才走画面描述；再不行给候选清单。
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-vision-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.DSH_HOME = path.join(TMP, ".dsh");
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { maxChars: 1600, mode: "first-step" }, backup: { enabled: false } }), "utf8");
const HEX = "a".repeat(64);
const imgPath = path.join(TMP, ".dsh", "attachments", "v1", "objects", HEX.slice(0, 2), HEX);
fs.mkdirSync(path.dirname(imgPath), { recursive: true });
fs.writeFileSync(imgPath, "fake-png-bytes");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, buildVisionTriggerText, loadConfig } = mod;
const vt = await import(new URL("../lib/vision-trigger.js", import.meta.url).href);
const { lastUserText } = await import(new URL("../lib/state.js", import.meta.url).href);

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };
const msg = { id: "msg-image-1", role: "user", source: { kind: "user" }, content: [
  { type: "image", attachment: { attachmentId: `sha256:${HEX}`, mediaType: "image/png", width: 1, height: 1, bytes: 12, name: "x.png" } },
  { type: "text", text: "看下这张图" },
] };
ok("从用户消息取出图片引用", vt.imageAttachmentsOfLastUser([msg]).length === 1 && vt.imageAttachmentsOfLastUser([msg])[0].attachmentId === `sha256:${HEX}`);
ok("末尾追加的 runtime-context 不会让图片被漏掉", vt.imageAttachmentsOfLastUser([msg, { role: "user", source: { kind: "runtime-context" }, content: [{ type: "text", text: "【记忆·当前状态】..." }] }]).length === 1);
ok("没有图的普通消息不取", vt.imageAttachmentsOfLastUser([{ role: "user", content: [{ type: "text", text: "没图" }] }]).length === 0);
ok("OCR 汉字夹空格被抹平", vt.normalizeVisionQuery("翻 译 工 具 7b 模 型") === "翻译工具 7b 模型");
ok("有效字计数字母数字汉字", vt.meaningfulCharCount("翻 译 ！7b") === 4);
const emptyOnly = lastUserText([{ id: "u-old", role: "user", source: { kind: "user" }, content: [{ type: "text", text: "旧的文字" }] }, { id: "u-img", role: "user", source: { kind: "user" }, content: [{ type: "image", attachment: msg.content[0].attachment }] }]);
ok("纯图消息算新的用户发言（不回落上一条）", emptyOnly.key === "u-img" && emptyOnly.text === "", JSON.stringify(emptyOnly).slice(0, 100));

const exp = writeMemory({ layer: "experience", situation: "看到有人用本地小模型翻译一整本书时", judgment: "先看清是不是 Qwen 7B 本地模型代工，别只看标题下结论", basis: "截图里写着 7b Qwen、本地部署、翻译 harness", boundary: "和本地模型无关的翻译话题不适用", visual: "长截图中出现 Qwen 7b、一整本书、翻译 harness 字样", triggers: ["本地模型翻译"], state: "done", proof: "临时测试卡", maturity: "candidate" });
const hash = (exp.match(/hash ([0-9a-f]{16})/) || [])[1] || "";
ok("写出带 visual 的经验卡", Boolean(hash) && JSON.parse(fs.readFileSync(path.join(TMP, "deep", "experiences.jsonl"), "utf8").trim().split("\n")[0]).visual.includes("Qwen"));
ok("visual 进了检索", String(searchMemory("长截图 Qwen 7b 翻译 harness", { layer: "experience", limit: 5 })).includes(hash));

const llmCalls = [];
const fakeLlm = { stream: async function* (opts) { llmCalls.push(opts); yield { type: "text-delta", text: "一张聊天截图，" }; yield { type: "text-delta", text: "有人用 Qwen 7B 本地模型翻译一整本书" }; yield { type: "finish", reason: { kind: "stop" } }; } };
const dr = await mod.describeImageByModel({ provider: "p", model: "m" }, msg.content[0].attachment, { llm: fakeLlm, sessionId: "s1" });
ok("画面描述走当前模型路由并收 text-delta", dr.ok && dr.text.includes("Qwen 7B") && llmCalls[0]?.provider === "p" && llmCalls[0]?.messages?.[0]?.content?.[0]?.type === "image", JSON.stringify(dr).slice(0, 200));
const drBad = await mod.describeImageByModel({ provider: "p", model: "m" }, msg.content[0].attachment, { llm: { stream: async function* () { yield { type: "text-delta", text: "NO_IMAGE" }; yield { type: "finish", reason: { kind: "stop" } }; } } });
ok("模型说看不到图就不拿来检索", drBad.ok === false);
const baseCfg = loadConfig();
const ocrSample = "昨 天 让 它 做 一 本 书 的 翻 译 工 作 ， 发 现 它 下 载 了 一 个 7b 的 Qwen 然 后 本 地 部 署 翻 译 harness";
let descCalls = 0;
let out = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: ocrSample, language: "zh-Hans-CN" }), describe: async () => { descCalls += 1; return { ok: true, text: "不该被调用" }; } });
ok("OCR 文本自动命中经验卡", out.includes("【记忆·图触发（自动检索）】") && out.includes(hash), out.slice(0, 200));
ok("OCR 命中时不走画面描述", descCalls === 0, String(descCalls));

let outBad = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: "昨天的截图 12 18 仅日期数字的重合也算命中吗", language: "zh-Hans-CN" }), describe: async () => ({ ok: true, text: "一只橘猫趴在窗台上睡觉" }) });
ok("只有数字词重合不算命中", outBad.includes("【记忆·看图找经验】") && !outBad.includes("【记忆·图触发（自动检索）】"), outBad.slice(0, 160));
let out2 = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: "", language: "zh-Hans-CN" }), describe: async () => ({ ok: true, text: "一张聊天截图，有人说用 Qwen 7B 本地模型翻译了一整本书" }) });
ok("无字图用画面描述后命中", out2.includes("画面描述") && out2.includes(hash), out2.slice(0, 200));

let out3 = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: "", language: "zh-Hans-CN" }), describe: async () => ({ ok: true, text: "一只橘猫趴在窗台上睡觉" }) });
ok("无命中时给看图条件候选而不是硬注入", out3.includes("【记忆·看图找经验】") && out3.includes(hash) && out3.includes("Qwen 7b"), out3.slice(0, 200));
ok("无命中时提示先描述再 manual search", out3.includes("memory_read mode=search layer=experience"));

ok("没图不出块", (await buildVisionTriggerText([{ role: "user", content: [{ type: "text", text: "hello" }] }], { cfg: baseCfg })) === "");
ok("关闭开关不出块", (await buildVisionTriggerText([msg], { cfg: { ...baseCfg, visionTrigger: { ...baseCfg.visionTrigger, enabled: false } }, ocr: async () => ({ ok: true, text: ocrSample }) })) === "");
let out4 = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: "" }), llm: fakeLlm, modelSelection: { provider: "p", model: "m" } });
ok("真实描述分支接线：描述→experience 命中", out4.includes(hash) && out4.includes("画面描述"), out4.slice(0, 200));

// 2026-12-24：OCR 字 = 当轮触发文本（常言/书签/顺手取回等钩子共用）；只给 OCR 字，不给画面描述。
let seenHook = "";
let outHook = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: ocrSample, language: "zh-Hans-CN" }), onOcrText: (t) => { seenHook = t; } });
ok("OCR 字回调给 pre-step 当触发文本", seenHook.includes("Qwen") && outHook.includes("【记忆·图触发（自动检索）】"), seenHook.slice(0, 60));

let seenDescribeHook = "";
let outHookDesc = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "s1", ocr: async () => ({ ok: true, text: "", language: "zh-Hans-CN" }), describe: async () => ({ ok: true, text: "一张聊天截图，有人说用 Qwen 7B 本地模型翻译了一整本书" }), onOcrText: (t) => { seenDescribeHook = t; } });
ok("画面描述不当关键词触发文本（只给 OCR 字）", seenDescribeHook === "" && outHookDesc.includes("图触发"), seenDescribeHook.slice(0, 60));

const expFile = path.join(TMP, "deep", "experiences.jsonl");
const expBackup = fs.readFileSync(expFile, "utf8");
fs.writeFileSync(expFile, "");
let seenNoExp = "";
const outNoExp = await buildVisionTriggerText([msg], { cfg: baseCfg, sessionId: "noexp", ocr: async () => ({ ok: true, text: ocrSample, language: "zh-Hans-CN" }), onOcrText: (t) => { seenNoExp = t; }, describe: async () => { throw new Error("describe should not run when OCR has text"); } });
fs.writeFileSync(expFile, expBackup);
ok("没有经验卡时也照跑 OCR 并把字交给钩子", seenNoExp.includes("Qwen") && outNoExp === "", JSON.stringify({ seen: seenNoExp.slice(0, 30), outNoExp: String(outNoExp).slice(0, 30) }));
if (fails.length) { console.log(`失败 ${fails.length} 项：\n- ` + fails.join("\n- ")); process.exitCode = 1; } else { console.log(`通过 ${pass} 项，失败 0 项\n全部通过`); }
