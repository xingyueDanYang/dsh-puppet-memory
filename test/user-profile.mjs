// 0.75.0 用户画像：只读拼卡（去出处、预算、hash）+ 按三卡节奏注入 + 有画像时不重复旧用户背景
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-profile-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.MEMORY_TOOLSET = "full";
for (const d of ["behavior", "behavior/diary", "deep", "deep/dialogue", "deep/workbook", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ version: 1, enabled: true, backup: { enabled: false }, inject: { mode: "every-step", profile: { enabled: true, maxChars: 600 } } }), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "core.md"), "【称呼】雪风\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "core-rules.md"), "【红线】不编造\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "core-state.md"), "【下一步】测用户画像\n", "utf8");
const rows = [
  { kind: "user", hash: "aaaaaaaaaaaaaaaa", ts: "2026-12-20T00:00:00Z", keyword: "身份", text: "丹阳，男。" },
  { kind: "user", hash: "bbbbbbbbbbbbbbbb", ts: "2026-12-20T00:00:00Z", keyword: "禁忌", text: "老家只到区级，别问村。" },
  { kind: "user", hash: "cccccccccccccccc", ts: "2026-12-20T00:00:00Z", keyword: "作息", text: "常深夜在线。", voided: true },
];
fs.writeFileSync(path.join(TMP, "behavior", "user.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const profile = [
  "<!-- 用户画像说明行不进注入 -->",
  "- 称呼与身份：丹阳，男。〔出处：#aaaaaaaa、#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕",
  "- 禁忌：老家只到区级，别问村。〔出处：#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕",
  "",
].join("\n");
const profilePath = path.join(TMP, "behavior", "user-profile.md");
fs.writeFileSync(profilePath, profile, "utf8");
const oldBgPath = path.join(TMP, "behavior", "user-background.md");
fs.writeFileSync(oldBgPath, "<!-- 展示段 -->\n- 旧的用户背景不该和画像重复\n<!-- /展示段 -->\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const u = await import(new URL("../lib/user-profile.js", import.meta.url).href);
let pass = 0; const fails = [];
function ok(name, cond, extra = "") { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); }

const NOFILE = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-profile-none-"));
fs.mkdirSync(path.join(NOFILE, "behavior"), { recursive: true });
ok("没文件：read 返回空，不报错", u.readUserProfile(NOFILE).text === "" && u.readUserProfile(NOFILE).ok === true);
ok("没文件：render 为空", u.renderUserProfileBlock(NOFILE) === "");
ok("v1 路径", u.userProfilePathOf(TMP).split(path.sep).join("/").endsWith("/behavior/user-profile.md"));
const v2dir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-profile-v2-"));
fs.writeFileSync(path.join(v2dir, "config.json"), JSON.stringify({ layout: "v2" }), "utf8");
ok("v2 路径", u.userProfilePathOf(v2dir).split(path.sep).join("/").endsWith("/core/user-profile.md"), u.userProfilePathOf(v2dir));

const got = u.readUserProfile(TMP, { maxChars: 600 });
ok("readUserProfile 读到正文", got.text.includes("- 称呼与身份：丹阳，男。") && got.text.includes("- 禁忌："));
ok("readUserProfile 剥掉 HTML 注释和出处", !got.text.includes("<!--") && !got.text.includes("出处") && !got.text.includes("#aaaaaaaa"));
ok("readUserProfile 预算内不标 clipped", got.clipped === false && got.chars < 600);
ok("refs 解析到两条、带状态与 verifiedAt", got.sourceBlocks === 2 && got.sourceCount === 3);
const refs = u.userProfileSourceRefs(profile);
ok("source refs hash/status/verifiedAt", refs.length === 2 && refs[0].hashes.includes("aaaaaaaa") && refs[0].status === "confirmed" && refs[0].verifiedAt === "2026-12-20");
const vok = u.validateUserProfileSources(TMP);
ok("所有证据 hash 都在 user.jsonl（且未标废）", vok.ok === true && vok.refs === 3 && vok.missing.length === 0 && vok.voided.length === 0, JSON.stringify(vok));
const bad = profile + "- 已撤回的话〔出处：#cccccccc；状态：confirmed；verifiedAt：2026-12-20〕\n- 编的〔出处：#dddddddd；状态：confirmed；verifiedAt：2026-12-20〕\n";
const vbad = u.validateUserProfileSources(TMP, bad);
ok("标废/找不到的 hash 会被点出来", vbad.ok === false && vbad.voided.some((x) => x.hash === "cccccccc") && vbad.missing.some((x) => x.hash === "dddddddd"));

// 0.75.0 审后：状态不能随出处一起被剥；没出处 / 空出处 / 缺状态要能被校验揪出来。
const statusRaw = [
  "<!-- c -->",
  "- A确证：丹阳，男。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕",
  "- B听说：他好像不吃辣。〔出处：#aaaaaaaa；状态：heard；verifiedAt：2026-12-20〕",
  "- C候选：可能爱玩策略游戏。〔出处：#aaaaaaaa；状态：candidate；verifiedAt：2026-12-20〕",
  "- D没标：这一行没写状态。〔出处：#aaaaaaaa；verifiedAt：2026-12-20〕",
  "- E无出处：这句没挂出处。",
].join("\n");
const statusDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-profile-status-"));
fs.mkdirSync(path.join(statusDir, "behavior"), { recursive: true });
fs.writeFileSync(path.join(statusDir, "behavior", "user.jsonl"), JSON.stringify(rows[0]) + "\n", "utf8");
fs.writeFileSync(path.join(statusDir, "behavior", "user-profile.md"), statusRaw, "utf8");
const sgot = u.readUserProfile(statusDir);
ok("heard 注入可见「听说，未核对」", sgot.text.includes("- B听说：他好像不吃辣。〔听说，未核对〕"), sgot.text);
ok("candidate 注入可见「候选，未确认」", sgot.text.includes("〔候选，未确认〕"), sgot.text);
ok("没标状态/没出处 也标出来", sgot.text.includes("〔未标状态〕") && sgot.text.includes("〔无出处，未确认〕"), sgot.text);
ok("confirmed 不加标记", sgot.text.includes("- A确证：丹阳，男。\n"), sgot.text);
const vs = u.validateUserProfileSources(statusDir);
ok("校验能揪出缺状态与缺出处", vs.ok === false && vs.badStatus.some((x) => x.line === 5) && vs.sourceless.some((x) => x.line === 6), JSON.stringify(vs));
const vNoHash = u.validateUserProfileSources(TMP, "- 空出处〔出处：没有数字；状态：confirmed〕\n");
ok("出处里没有 #hash 会被揪出来", vNoHash.ok === false && vNoHash.noHash.length === 1, JSON.stringify(vNoHash));
{
  const p2 = path.join(NOFILE, "behavior", "user-profile.md");
  fs.writeFileSync(p2, "长".repeat(300) + "〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕", "utf8");
  const rr = u.readUserProfile(NOFILE, { maxChars: 100 });
  ok("超预算会截到 100 并标 clipped", rr.clipped === true && rr.text.length <= 100 && rr.chars === 300, JSON.stringify({ n: rr.text.length, c: rr.chars, clipped: rr.clipped }));
  const longLines = [0, 1, 2, 3].map((i) => `- 条${i}：${"长".repeat(22)}。〔出处：#aaaaaaaa；状态：confirmed〕`).join("\n");
  fs.writeFileSync(p2, longLines, "utf8");
  const rr2 = u.readUserProfile(NOFILE, { maxChars: 100 });
  ok("超预算按整行截，不切半句", rr2.clipped === true && rr2.text.length <= 100 && rr2.text.split("\n").length === 3 && rr2.text.split("\n").every((l) => l.endsWith("。")), rr2.text);
  fs.unlinkSync(p2);
}
// 2027-01-01 两段式：展示段 = 注入；全量信息段 = 不注入、不占预算、按需 read。
const secDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-profile-sections-"));
fs.mkdirSync(path.join(secDir, "behavior"), { recursive: true });
fs.writeFileSync(path.join(secDir, "behavior", "user.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
const secProfile = [
  "<!-- 用户画像说明 -->",
  "<!-- 展示段 -->",
  "- 称呼与身份：丹阳，男。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕",
  "<!-- /展示段 -->",
  "<!-- 全量信息段（不注入） -->",
  "- 旧事：小时候住村里。〔出处：#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕",
  "- 长尾：这条不进上下文。〔出处：#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕",
  "<!-- /全量信息段 -->",
].join("\n") + "\n";
fs.writeFileSync(path.join(secDir, "behavior", "user-profile.md"), secProfile, "utf8");
const secGot = u.readUserProfile(secDir, { maxChars: 600 });
ok("两段式：只注入展示段", secGot.text.includes("- 称呼与身份：丹阳，男。") && !secGot.text.includes("旧事：") && !secGot.text.includes("长尾："), secGot.text);
ok("两段式：全量段单独计数、不算进预算", secGot.chars < 50 && secGot.fullSectionChars > 20, JSON.stringify({ c: secGot.chars, f: secGot.fullSectionChars }));
ok("两段式：全量段的 hash 也过校验", u.validateUserProfileSources(secDir).ok === true, JSON.stringify(u.validateUserProfileSources(secDir)));
const secBlock = u.renderUserProfileBlock(secDir, { maxChars: 600 });
ok("两段式：render 里没有全量段", secBlock.includes("【用户画像】") && !secBlock.includes("旧事："));
const secAppended = u.appendUserProfileLine(secProfile, "- 新槽位：测试。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕");
ok("两段式：append 插在 /展示段 之前，不落到全量段后面", secAppended.indexOf("新槽位") < secAppended.indexOf("<!-- /展示段 -->"));
const secChanged = secProfile.replace("旧事：小时候住村里。", "旧事：改过的长尾。");
ok("两段式：只看展示段，改全量段不算画像变化", u.userProfileVisibleText(secChanged) === u.userProfileVisibleText(secProfile));
// 2027-01-01 审后（小狐狸）：set 只写展示段不得抹掉全量信息段；残缺标记 append 不能静默丢行。
const mergedSec = u.mergeUserProfileSet(secProfile, "- 新展示：丹阳，男，1997 年生。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕");
ok("审后：set 只写展示段会原样保留全量信息段", mergedSec.keptFullChars > 20 && mergedSec.text.includes("旧事：小时候住村里。") && mergedSec.text.includes("<!-- /全量信息段 -->") && u.splitUserProfileSections(mergedSec.text).display.includes("新展示：") && !u.splitUserProfileSections(mergedSec.text).display.includes("旧事："), mergedSec.text.slice(0, 200));
ok("审后：set 带了全量段标记就按全文覆盖", u.mergeUserProfileSet(secProfile, secChanged).keptFullChars === 0 && u.mergeUserProfileSet(secProfile, secChanged).text === secChanged.trim());
const onlyDisplayMarks = "<!-- 展示段 -->\n- 新展示：丹阳，男。 〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕\n<!-- /展示段 -->";
const onlyDisplayMerged = u.mergeUserProfileSet(secProfile, onlyDisplayMarks);
ok("审后：只带展示段标记也保留全量信息段", onlyDisplayMerged.keptFullChars > 20 && u.splitUserProfileSections(onlyDisplayMerged.text).full.includes("旧事：小时候住村里。") && u.splitUserProfileSections(onlyDisplayMerged.text).display.includes("新展示："));
const fullOnlySec = ["<!-- 全量信息段 -->", "- 旧事：小时候住村里。〔出处：#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕", "<!-- /全量信息段 -->"].join("\n");
ok("审后：只有全量段时 append 拒写（返回 null，不悄悄丢行）", u.appendUserProfileLine(fullOnlySec, "- 新槽位：测试。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕") === null);
const openSec = ["<!-- 展示段 -->", "- 称呼与身份：丹阳，男。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕", "<!-- 全量信息段 -->", "- 旧事：小时候住村里。〔出处：#bbbbbbbb；状态：confirmed；verifiedAt：2026-12-20〕", "<!-- /全量信息段 -->"].join("\n");
const openAppended = u.appendUserProfileLine(openSec, "- 新槽位：测试。〔出处：#aaaaaaaa；状态：confirmed；verifiedAt：2026-12-20〕");
ok("审后：缺 /展示段 时 append 仍写进展示段（插在全量段前）", typeof openAppended === "string" && u.splitUserProfileSections(openAppended).display.includes("新槽位：测试。") && u.splitUserProfileSections(openAppended).full.includes("旧事：小时候住村里。"), openAppended);

const rb = u.renderUserProfileBlock(TMP, { maxChars: 600 });
ok("render 带【用户画像】标题且无出处", rb.startsWith("【用户画像】") && rb.includes("丹阳") && !rb.includes("#aaaaaaaa"));

// ---- 真 apply + pre-step：首轮有画像，第二轮没有；改文件后立刻补；旧用户背景有画像不重复；压缩后补 ----
const tools = []; const handlers = new Map();
const ctx = {
  on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; },
  tools: { register: (d) => tools.push(d) },
  effect(fn) { try { fn(); } catch {} },
  get: () => null, inject() {},
};
let applyErr = "";
try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply 不抛异常", !applyErr, applyErr);
const preStep = handlers.get("agent/pre-step")?.[0];
const onSessionEvent = handlers.get("session/event")?.[0];
const mkAgent = (id) => ({ session: { header: { id, cwd: "E:/tmp", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } });
let seq = 0;
async function run(agent) {
  seq += 1;
  const base = [{ role: "user", content: `第 ${seq} 条用户消息` }];
  const decision = await preStep({ agent }, async () => ({ kind: "enter", messages: base }));
  const texts = (decision?.messages || []).slice(base.length).map((m) => Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""));
  return { texts, joined: texts.join("\n") };
}
const agentP = mkAgent("profile-p1");
const first = await run(agentP);
ok("首轮：用户画像注入", first.joined.includes("【用户画像】") && first.joined.includes("- 称呼与身份：丹阳，男。"), first.joined.slice(0, 200));
ok("首轮：画像里的出处/hash 被剥掉", !first.joined.includes("#aaaaaaaa") && !first.joined.includes("verifiedAt"));
const coreTool = tools.find((t) => t.name === "memory_core");
ok("memory_core 的 target 枚举有 profile", coreTool && coreTool.parameters?.properties?.target?.enum?.includes("profile"));
const pget = await coreTool.execute({ action: "get", target: "profile" }, { agent: agentP });
ok("memory_core get target=profile 能读到画像", pget.includes("用户画像") && pget.includes("丹阳，男。"), pget.slice(0, 100));
ok("memory_core get 画像字数不算 HTML 注释", pget.includes(`${u.readUserProfile(TMP).text.length}/${u.readUserProfile(TMP).budget} 字`), pget.slice(0, 120));
const dchecks = mod.doctorReport({ memDir: TMP });
ok("doctor：用户画像出处 ok", dchecks.find((c) => c.name === "用户画像出处")?.level === "ok", JSON.stringify(dchecks.find((c) => c.name === "用户画像出处") || null));
ok("doctor：提醒旧背景与画像并存", dchecks.some((c) => c.name === "用户背景与画像并存" && c.level === "warn"));

// 0.75.0 审后：memory_core 写入口接上 validateUserProfileSources（set / append / clear 都走一遍，最后还原）。
const badSetOut = String(await coreTool.execute({ action: "set", target: "profile", text: "- 乱编的事实〔出处：#dddddddd；状态：confirmed；verifiedAt：2026-12-20〕" }, { agent: agentP }));
ok("memory_core set 画像：乱编 hash 被拒、原文件不动", badSetOut.includes("拒绝写入用户画像") && badSetOut.includes("#dddddddd") && fs.readFileSync(profilePath, "utf8") === profile, badSetOut.slice(0, 180));
const noSourceOut = String(await coreTool.execute({ action: "set", target: "profile", text: "- 没出处的事实" }, { agent: agentP }));
ok("memory_core set 画像：没出处被拒", noSourceOut.includes("拒绝写入用户画像") && noSourceOut.includes("没有〔出处：…〕"), noSourceOut.slice(0, 160));
const goodSetOut = String(await coreTool.execute({ action: "set", target: "profile", text: profile.trim() }, { agent: agentP }));
ok("memory_core set 画像：合法全文能写", goodSetOut.includes("已写入用户画像"), goodSetOut.slice(0, 120));
const goodAppendOut = String(await coreTool.execute({ action: "append", target: "profile", text: "- 听来的线索：他可能爱喝绿茶。〔出处：#bbbbbbbb；状态：heard；verifiedAt：2026-12-20〕" }, { agent: agentP }));
ok("memory_core append 画像：带 status=heard 的合法一行能写", goodAppendOut.includes("已追加用户画像") && fs.readFileSync(profilePath, "utf8").includes("爱喝绿茶"), goodAppendOut.slice(0, 140));
const heardGet = String(await coreTool.execute({ action: "get", target: "profile" }, { agent: agentP }));
ok("memory_core get 能看到 heard 的原行", heardGet.includes("状态：heard"), heardGet.slice(0, 200));
ok("heard 行注入时会标「听说，未核对」", u.readUserProfile(TMP).text.includes("〔听说，未核对〕"), u.readUserProfile(TMP).text);
const clearedOut = String(await coreTool.execute({ action: "clear", target: "profile" }, { agent: agentP }));
ok("memory_core clear 画像：能清空", clearedOut.includes("已清空用户画像") && fs.readFileSync(profilePath, "utf8") === "", clearedOut.slice(0, 140));
fs.writeFileSync(profilePath, profile, "utf8");
const second = await run(agentP);
ok("第二轮：画像不在卡片节奏里（不重复）", !second.joined.includes("【用户画像】") && !second.joined.includes("称呼与身份：丹阳"));
ok("第二轮（自我卡轮）：有画像时不重复旧用户背景", !second.joined.includes("旧的用户背景"), second.joined.slice(0, 300));
const profile2 = profile.replace("丹阳，男。", "丹阳，男，1997 年生。");
fs.writeFileSync(profilePath, profile2, "utf8");
const changed = await run(agentP);
ok("画像文件改了：下一次立刻补进来", changed.joined.includes("【用户画像】") && changed.joined.includes("1997 年生"));
const stable = await run(agentP);
ok("改完再跑：没有新变化不再重复", !stable.joined.includes("【用户画像】"));
const sourceOnlyProfile = profile2.replaceAll("verifiedAt：2026-12-20", "verifiedAt：2026-12-21");
fs.writeFileSync(profilePath, sourceOnlyProfile, "utf8");
const sourceOnly = await run(agentP);
ok("只改出处日期（注入正文没变）不重新注入", !sourceOnly.joined.includes("【用户画像】"));
if (onSessionEvent) {
  onSessionEvent(agentP.session, { type: "compaction/end", data: { compactionId: "test-profile-compact", shadowedSeqs: [1,2,3], shadowedTokenCount: 900, provider: "test", model: "test" } });
  const after = await run(agentP);
  ok("压缩后：画像按节奏重新补回", after.joined.includes("【用户画像】") && after.joined.includes("1997 年生"));
} else ok("有 session/event 句柄（用于压缩测试）", false);

// 关掉 profile 开关：首轮不注入；有旧 user-background 时回退旧背景（第二轮 self 卡轮，不硬要求同轮）
const cfgPath = path.join(TMP, "config.json");
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
cfg.inject.profile = { enabled: false, maxChars: 600 };
fs.writeFileSync(cfgPath, JSON.stringify(cfg), "utf8");
const offAgent = mkAgent("profile-off");
const off = await run(offAgent);
const off2 = await run(offAgent);
const offAll = off.joined + "\n" + off2.joined;
ok("inject.profile.enabled=false：画像不注入", !offAll.includes("【用户画像】") && !offAll.includes("1997 年生"));
ok("关掉画像不会把旧用户背景换回来", !offAll.includes("旧的用户背景"), off2.joined.slice(0, 300));
cfg.inject.profile = { enabled: true, maxChars: 600 };
fs.writeFileSync(cfgPath, JSON.stringify(cfg), "utf8");

// 会话屏蔽 profile 也只是不注画像，不能把旧背景顶上来。
const supAgent = mkAgent("profile-suppressed");
mod.sessionMemory().suppress("profile-suppressed", ["profile"]);
const sup1 = await run(supAgent);
const sup2 = await run(supAgent);
const supAll = sup1.joined + "\n" + sup2.joined;
ok("会话屏蔽 profile：画像不注，且不换回旧背景", !supAll.includes("【用户画像】") && !supAll.includes("旧的用户背景"), sup2.joined.slice(0, 300));

// 清掉画像文件：旧用户背景可作兼容回退（第二轮）
fs.unlinkSync(profilePath);
const fallbackAgent = mkAgent("profile-fallback");
await run(fallbackAgent);
const fb = await run(fallbackAgent);
ok("无画像时旧用户背景回退还在", fb.joined.includes("旧的用户背景") || fb.joined.includes("用户背景"), fb.joined.slice(0, 300));

console.log(`user-profile：${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
