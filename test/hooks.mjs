// 2026-11-25：钩子索引（借 dsh-memory-loom 的「钩子 + 展开」思路）
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-hooks-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const LONG = "长".repeat(400);
const SHORT = "短笔记一条";
fs.writeFileSync(
  path.join(TMP, "behavior", "notes.jsonl"),
  [
    { kind: "note", ts: "2026-11-25T10:00:00.000Z", text: LONG, hash: "h1long", keyword: "钩子长笔记" },
    { kind: "note", ts: "2026-11-25T11:00:00.000Z", text: SHORT, hash: "h2short" },
  ].map((r) => JSON.stringify(r)).join("\n") + "\n",
  "utf8",
);

const mod = await import(new URL("../index.js", import.meta.url).href);
const { buildInjectionText, locateByRef, hookRefFor, hooksEnabled, readHookState, HOOK_MIN_CHARS } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

const cfgOff = { recall: { hooks: false }, inject: { maxChars: 4000, notes: true } };
const cfgOn = { recall: { hooks: true }, inject: { maxChars: 4000, notes: true } };

const off = buildInjectionText(cfgOff, 0, { primary: "balanced" }, {});
const on = buildInjectionText(cfgOn, 0, { primary: "balanced" }, {});

// ① 开 hooks：长条目变一行钩子
ok("① 长笔记变成钩子行", /【最近笔记】[\s\S]*- N\d+ ｜ /.test(on), on.slice(0, 120));
ok("①&⑧ 钩子行带字数", /- N\d+ ｜ [^｜]* ｜ 400字/.test(on), on.match(/- N\d+ ｜[^\n]*/)?.[0] || "无");
// ② 短条目不换
ok("② 短笔记原样出现", on.includes(SHORT), on.slice(0, 160));
ok("② 短笔记没有钩子", !/- N\d+ ｜ 短笔记/.test(on));
// ④⑤⑦ locate ref
const m = on.match(/- (N\d+) ｜/);
ok("④ 注入里出现 ref", Boolean(m), on.slice(0, 120));
const ref = m ? m[1] : "N1";
const full = locateByRef(ref, {});
ok("④ ref 取回全文", full.includes("全文 400 字"), full.slice(0, 80));
ok("④ ref 返回的正文长度对", full.includes("长长长"), "正文片段缺失");
const page2 = locateByRef(ref, { page: 2, limit: 200 });
ok("⑤ 分页 page=2 有内容", page2.includes("第 2 页"), page2.slice(0, 80));
ok("⑤ 最后一页提示已到末尾", locateByRef(ref, { page: 2, limit: 200 }).includes("已到末尾"), page2.slice(-40));
ok("⑤ 第一页提示下一页", locateByRef(ref, { page: 1, limit: 200 }).includes("page=2"), locateByRef(ref, { page: 1, limit: 200 }).slice(-60));
// ⑥ 不存在 / 过期
ok("⑥ 不存在的 ref 有明确提示", locateByRef("Z99", {}).includes("不存在"), locateByRef("Z99", {}).slice(0, 60));
const st = readHookState();
const anyHash = Object.keys(st.byHash || {})[0];
st.byHash[anyHash].day = "2000-01-01";
st.byRef[ref].day = "2000-01-01";
fs.writeFileSync(path.join(TMP, "deep", "hooks.json"), JSON.stringify(st, null, 2), "utf8");
// 2026-12-06（R1 + 永久编号）：跨天的 ref 照样能取回，不再按天失效。
const expiredOut = String(locateByRef(ref, {}));
ok("⑥ 跨天 ref 仍能取回", expiredOut.includes("h1long") || expiredOut.length > 80, expiredOut.slice(0, 60));
ok("⑥ 跨天 ref 不再报过期", !expiredOut.includes("已过期") && !expiredOut.includes("每天重编"), expiredOut.slice(0, 60));
// 恢复当天状态，供后面断言用
st.byHash[anyHash].day = new Date().toISOString().slice(0, 10);
const today = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
st.byHash[anyHash].day = today;
st.byRef[ref].day = today;
fs.writeFileSync(path.join(TMP, "deep", "hooks.json"), JSON.stringify(st, null, 2), "utf8");
// ③ ref 稳定
const r1 = hookRefFor({ hash: "h1long" }, "note");
const r2 = hookRefFor({ hash: "h1long" }, "note");
ok("③ 同一个 hash 两次生成同一个 ref", r1 === r2 && Boolean(r1), r1 + "/" + r2);
ok("③ 状态写进了 hooks.json", fs.existsSync(path.join(TMP, "deep", "hooks.json")));
// ⑦ 关着时与旧版一致（不含钩子、正文在）
ok("⑦ hooks 关：不出现钩子行", !/- N\d+ ｜ /.test(off), off.slice(0, 120));
ok("⑦ hooks 关：长笔记正文出现", off.includes(LONG.slice(0, 40)), off.slice(0, 120));
ok("⑦ 开/关注入字数肉眼差：开更短", on.length < off.length, `on=${on.length} off=${off.length}`);
// ⑨ 钩子不进检索
const targets = mod.searchTargets ? mod.searchTargets("all") : [];
// 2026-12-06：新的 deep/hooks.jsonl 进了 deep 检索目标（memory_hook 要能被检索到），
// 但 legacy deep/hooks.json 仍然不进——两者是不同文件，别混。
ok("⑨ 新 hooks.jsonl 在 deep 检索目标里", targets.some((f) => String(f).endsWith("hooks.jsonl")));
ok("⑨ legacy hooks.json 不在检索目标里", !targets.some((f) => String(f).replace(/\\/g, "/").endsWith("/hooks.json")), targets.length + " 个目标");
// ⑩ hooks.json 结构
ok("⑩ 结构含 byHash/byRef/counters", st.byHash && st.byRef && typeof st.counters === "object", Object.keys(st).join(","));
// ⑦ 关着时正文按旧规则裁到 320 字（逐字验证旧行为没变）
ok("⑦ hooks 关：正文仍裁到 320 字", off.includes("长".repeat(320)) && !off.includes("长".repeat(321)), String(off.length));
// 没有 hash 的长条目不能生成钩子（没法稳定引用）
fs.appendFileSync(path.join(TMP, "behavior", "notes.jsonl"), JSON.stringify({ kind: "note", ts: "2026-11-25T12:00:00.000Z", text: "无".repeat(400) }) + "\n", "utf8");
const on2 = buildInjectionText({ recall: { hooks: true }, inject: { maxChars: 4000, notes: true } }, 0, { primary: "balanced" }, {});
ok("无 hash 的长条目保持原样（不生成钩子）", on2.includes("无".repeat(40)) && !/- N\d+ ｜ [^｜]*无/.test(on2), on2.slice(0, 120));
// 短条目门槛
ok("门槛是 300 字", HOOK_MIN_CHARS === 300, String(HOOK_MIN_CHARS));
ok("hooksEnabled 只认 true", hooksEnabled({ recall: { hooks: true } }) === true && hooksEnabled({ recall: {} }) === false);

console.log(fails.length ? "✗ hooks: " + pass + " 通过，" + fails.length + " 失败\n  - " + fails.join("\n  - ") : "✓ hooks：" + pass + " 项全部通过");
process.exit(fails.length ? 1 : 0);
