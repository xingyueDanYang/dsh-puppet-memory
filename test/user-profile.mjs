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
{ const p2 = path.join(NOFILE, "behavior", "user-profile.md"); fs.writeFileSync(p2, "长".repeat(300), "utf8"); const rr = u.readUserProfile(NOFILE, { maxChars: 100 }); ok("超预算会截到 100 并标 clipped", rr.clipped === true && rr.text.length <= 100 && rr.chars === 300); fs.unlinkSync(p2); }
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
ok("首轮：有画像时不重复旧用户背景", !first.joined.includes("旧的用户背景"));
const coreTool = tools.find((t) => t.name === "memory_core");
ok("memory_core 的 target 枚举有 profile", coreTool && coreTool.parameters?.properties?.target?.enum?.includes("profile"));
const pget = await coreTool.execute({ action: "get", target: "profile" }, { agent: agentP });
ok("memory_core get target=profile 能读到画像", pget.includes("用户画像") && pget.includes("丹阳，男。"), pget.slice(0, 100));
const second = await run(agentP);
ok("第二轮：画像不在卡片节奏里（不重复）", !second.joined.includes("【用户画像】") && !second.joined.includes("称呼与身份：丹阳"));
const profile2 = profile.replace("丹阳，男。", "丹阳，男，1997 年生。");
fs.writeFileSync(profilePath, profile2, "utf8");
const changed = await run(agentP);
ok("画像文件改了：下一次立刻补进来", changed.joined.includes("【用户画像】") && changed.joined.includes("1997 年生"));
const stable = await run(agentP);
ok("改完再跑：没有新变化不再重复", !stable.joined.includes("【用户画像】"));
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
const off = await run(mkAgent("profile-off"));
ok("inject.profile.enabled=false：不注入", !off.joined.includes("【用户画像】") && !off.joined.includes("1997 年生"));
cfg.inject.profile = { enabled: true, maxChars: 600 };
fs.writeFileSync(cfgPath, JSON.stringify(cfg), "utf8");

// 清掉画像文件：旧用户背景可作兼容回退（第二轮）
fs.unlinkSync(profilePath);
const fallbackAgent = mkAgent("profile-fallback");
await run(fallbackAgent);
const fb = await run(fallbackAgent);
ok("无画像时旧用户背景回退还在", fb.joined.includes("旧的用户背景") || fb.joined.includes("用户背景"), fb.joined.slice(0, 300));

console.log(`user-profile：${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
