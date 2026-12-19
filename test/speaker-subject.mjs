// 2026-12-06：发言人（speaker）——平台无关的点路径取值，以及「发言人当主词」这条链路
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-speaker-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), JSON.stringify({ kind: "relation", ts: new Date().toISOString(), keyword: "高姐", meaning: "熟人", hash: "r1" }) + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { speakerFromEvents, autoRecordFromTurn } = mod;
const REC = path.join(TMP, "deep", "records.jsonl");
const rows = () => { try { return fs.readFileSync(REC, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; } };
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };
const ev = (source, extra = {}) => ({ type: "user/message", data: { source, ...extra } });

try {
  // ① 默认点路径：source.speaker
  ok("source.speaker → 张三", speakerFromEvents([ev({ kind: "user", speaker: "张三" })], {}) === "张三");
  // ② 嵌套：source.sender.name
  ok("source.sender.name → 李四", speakerFromEvents([ev({ kind: "user", sender: { name: "李四" } })], {}) === "李四");
  // ③ kinds 白名单：不在名单上的来源跳过
  ok("kinds 不含 user → 空", speakerFromEvents([ev({ kind: "user", speaker: "张三" })], { kinds: ["qq"] }) === "");
  ok("kinds 含 user → 张三", speakerFromEvents([ev({ kind: "user", speaker: "张三" })], { kinds: ["user"] }) === "张三");
  // ④ 自定义点路径（钉钉式字段）
  ok("自定义 fields", speakerFromEvents([ev({ kind: "dingtalk", meta: { nick: "王五" } })], { fields: ["source.meta.nick"] }) === "王五");
  // ⑤ 取不到就空，不编
  ok("没有 speaker → 空", speakerFromEvents([ev({ kind: "user" })], {}) === "");
  ok("空事件 → 空", speakerFromEvents([], {}) === "");
  // ⑥ 超长截断
  ok("超长截到 24", speakerFromEvents([ev({ kind: "user", speaker: "一二三四五六七八九十一二三四五六七八九十一二三四五六七八" })], {}).length === 24);

  // ⑦ 发言人当主词：正文里没有他的名字也能记（「猫又趴我腿上了」）
  autoRecordFromTurn({ session: "s1", ts: new Date().toISOString(), where: "s1#1-2", user: "爱吃饺子这件事大家都知道", assistant: "", speaker: "阿杰" });
  const hit = rows().find((r) => r && r.sub === "阿杰");
  ok("发言人成为主词", Boolean(hit), JSON.stringify(rows().map((r) => r.sub)));
  ok("抽到的是饮食这条", Boolean(hit && r_attr(hit) === "饮食"), hit ? r_attr(hit) : "");
  // ⑧ 没有 speaker 时，正文里没名字就抽不出（旧行为不变）
  const before = rows().length;
  autoRecordFromTurn({ session: "s1", ts: new Date().toISOString(), where: "s1#3-4", user: "爱吃饺子这件事大家都知道", assistant: "" });
  ok("无 speaker 不新增", rows().length === before);

  // ⑨ 用户自己加的映射表（临时文件即接口）：state/speaker-map.json
  fs.mkdirSync(path.join(TMP, "state"), { recursive: true });
  fs.writeFileSync(path.join(TMP, "state", "speaker-map.json"), JSON.stringify({ qq: "source.extra.who", "*": "source.fallbackName" }), "utf8");
  ok("映射表按 kind 命中", speakerFromEvents([ev({ kind: "qq", extra: { who: "赵六" } })], {}) === "赵六");
  ok("映射表 * 兜底", speakerFromEvents([ev({ kind: "wechat", fallbackName: "孙七" })], {}) === "孙七");
  ok("映射表写坏不影响", (() => {
    fs.writeFileSync(path.join(TMP, "state", "speaker-map.json"), "{oops", "utf8");
    const v = speakerFromEvents([ev({ kind: "user", speaker: "张三" })], {});
    fs.unlinkSync(path.join(TMP, "state", "speaker-map.json"));
    return v === "张三";
  })());
} catch (err) {
  fails.push("异常：" + (err && err.message ? err.message : String(err)));
}

function r_attr(r) { return String((r && (r.attr || r.adverb)) || ""); }
if (fails.length) { console.log(`✗ ${fails.length} 项未过：\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`✓ speaker 测试 ${pass} 项全过`);