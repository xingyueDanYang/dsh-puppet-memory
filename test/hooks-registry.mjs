// 2026-12-06：钩子注册表（link/file/procedure）——写入、取回、编号、标废、重建、旧号回落
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-hookreg-"));
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
const { createHookRegistry, HOOK_KINDS } = await import(new URL("../lib/hooks.js", import.meta.url).href);
const reg = createHookRegistry({ dir: TMP });
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

// ① 三类都注册了
ok("三类可写", ["link", "file", "procedure"].every((k) => HOOK_KINDS[k]?.writable));

// ② 写一条 link：两锚点 + 为什么
const a = reg.write({
  hkind: "link",
  text: "钩子层只写范围，不写实现",
  why: "用户要求先定范围再动手",
  a: { type: "turn", where: "session-x#22878-22908", hash: "332b59e01e9d7183" },
  b: { type: "file", path: "<示例>/hook-scope.md" },
  session: "session-x",
  tags: ["工作"],
});
ok("写入成功", a.ok === true, JSON.stringify(a).slice(0, 80));
ok("拿到 H 编号", /^H\d+$/.test(a.row.ref), a.row.ref);
ok("id 是 h_ 开头", a.row.id.startsWith("h_"), a.row.id);

// ③ 取回：按 ref / 按 id 前缀 / 按 hash
ok("按 ref 取回", reg.find({ ref: a.row.ref })?.id === a.row.id);
ok("按 id 前缀取回", reg.find({ id: a.row.id.slice(0, 6) })?.id === a.row.id);
const withHash = reg.write({ hkind: "entry", text: "x" });
ok("未知种类拒写", withHash.ok === false, String(withHash.error).slice(0, 40));

// ④ 第二条、编号递增
const b = reg.write({ hkind: "procedure", text: "发版流程", steps: ["跑测试", "预检", "build", "release"], a: { type: "turn", where: "s#1-9" } });
ok("第二条成功", b.ok === true);
ok("编号递增", Number(b.row.ref.slice(1)) === Number(a.row.ref.slice(1)) + 1, `${a.row.ref}/${b.row.ref}`);
ok("procedure 带步骤", Array.isArray(b.row.steps) && b.row.steps.length === 4);

// ⑤ list 过滤
ok("list 全部 2 条", reg.list().length === 2, String(reg.list().length));
ok("list 按种类过滤", reg.list({ hkind: "procedure" }).length === 1);
ok("list 按会话过滤", reg.list({ session: "session-x" }).length === 1);

// ⑥ 标废：追加撤销行，不改历史
const v = reg.voidHook({ ref: a.row.ref, reason: "记错了" });
ok("标废成功", v.ok === true);
ok("list 默认不含它", !reg.list().some((r) => r.id === a.row.id));
ok("includeVoided 才看得到", reg.list({ includeVoided: true }).some((r) => r.id === a.row.id));
ok("取回仍能取到（带作废标记）", reg.find({ ref: a.row.ref })?.voided === true);
const raw = fs.readFileSync(path.join(TMP, "deep", "hooks.jsonl"), "utf8").split("\n").filter(Boolean);
ok("历史行没被改写", raw.length === 3, String(raw.length));

// ⑦ 重建索引
const idx = reg.rebuild();
ok("重建后行数对", idx.rows === 2, String(idx.rows));
ok("H 计数器不回退", idx.counters.H === Number(b.row.ref.slice(1)), String(idx.counters.H));

// ⑧ 旧编号回落：legacy hooks.json 的 N 号仍能定位
fs.writeFileSync(path.join(TMP, "deep", "hooks.json"), JSON.stringify({ byRef: { N1: { hash: "abcdef1234567890", day: "2026-11-25" } }, byHash: { abcdef1234567890: { ref: "N1" } }, counters: { N: 1 } }), "utf8");
const legacy = reg.rebuild() && reg.find({ ref: "N1" });
ok("旧 N 号认得出来", legacy?.legacy === true, JSON.stringify(legacy).slice(0, 60));
ok("旧号带出 hash", String(legacy?.hash || "").startsWith("abcdef12"));

if (fails.length) { console.log(`✗ ${fails.length} 项未过：\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`✓ 钩子注册表 ${pass} 项全过`);