// 2026-11-25：memory_read（mode=locate）的「取证上下文」——命中行前后各拉 context 行
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-locate-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state", "config"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const longLine = "长".repeat(260);
const rows = [
  { hash: "aaaa1111aaaa1111", kind: "note", text: "第一条：普通记录" },
  { hash: "bbbb2222bbbb2222", kind: "note", text: longLine },
  { hash: "cccc3333cccc3333", kind: "note", text: "第三条：取证要拉上下文" },
  { hash: "dddd4444dddd4444", kind: "note", text: "第四条：测试关键词的话" },
  { hash: "eeee5555eeee5555", kind: "note", text: "第五条：测试再出现一次" },
  { hash: "ffff6666ffff6666", kind: "note", text: "第六条：最后一行" },
];
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

// 方向测试专用：关系层放 4 条，让「为什么」「后来」各有前后文可拉
const relRows = [
  { hash: "r111111111111111", kind: "relation", keyword: "无关条目A", meaning: "上一条无关记录" },
  { hash: "r222222222222222", kind: "relation", keyword: "为什么会踩坑", meaning: "为了省事跳过了验接口" },
  { hash: "r333333333333333", kind: "relation", keyword: "后来怎么改", meaning: "后来改成先 curl 再交付" },
  { hash: "r444444444444444", kind: "relation", keyword: "无关条目B", meaning: "下一条无关记录" },
];
fs.writeFileSync(path.join(TMP, "behavior", "relations.jsonl"), relRows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

const { locateMemory } = await import(new URL("../index.js", import.meta.url).href);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  // 1) context=0 与旧版一致：只有命中原行，没有上下文块
  const base = locateMemory({ hash: "cccc3333" });
  ok("context 缺省：不含上下文块", !base.includes("上下文（±"), base.slice(0, 40));
  ok("context 缺省：给出行号", base.includes("behavior/notes.jsonl:3"), base.slice(0, 60));
  ok("context 缺省：给出完整 JSONL", base.includes("cccc3333cccc3333") && base.includes("取证要拉上下文"));
  ok("context=0 与缺省完全一致", locateMemory({ hash: "cccc3333", context: 0 }) === base);

  // 2) context=2：前后各两行、命中行标 →
  const ctx2 = locateMemory({ hash: "cccc3333", context: 2 });
  ok("context=2：有上下文块（对称表头）", ctx2.includes("前后各 2 条"), ctx2.slice(-60));
  ok("context=2：命中行标 →", ctx2.includes("→ 3  "), ctx2.split("\n").slice(-6).join(" / "));
  ok("context=2：含 1/2/4/5 行", [" 1  ", " 2  ", " 4  ", " 5  "].every((m) => ctx2.includes(m)));
  ok("context=2：不含 6 行（超出上下文）", !ctx2.includes(" 6  "));

  // 3) 边界：首行
  const head = locateMemory({ hash: "aaaa1111", context: 2 });
  ok("首行命中：从第 1 行开始，无越界", head.includes("→ 1  ") && head.includes(" 3  ") && !head.includes(" 0  "), head.split("\n").slice(-4).join(" / "));

  // 4) 边界：末行
  const tail = locateMemory({ hash: "ffff6666", context: 2 });
  ok("末行命中：到第 6 行结束", tail.includes("→ 6  ") && tail.includes(" 4  ") && !tail.includes(" 7  "), tail.split("\n").slice(-4).join(" / "));

  // 5) keyword 命中
  const kw = locateMemory({ keyword: "取证要拉上下文", context: 1 });
  ok("keyword 命中也能带上下文", kw.includes("behavior/notes.jsonl:3") && kw.includes("前后各 1 条"), kw.slice(0, 60));

  // 6) 多命中：展开第一处 + 末尾提示
  const multi = locateMemory({ keyword: "测试", context: 1 });
  ok("多命中：提示共 N 处", /共 \d+ 处命中，已展开第 1 处/.test(multi), multi.slice(-40));
  ok("多命中：仍展开第 1 处（第 4 行）", multi.includes("behavior/notes.jsonl:4"), multi.split("\n")[0]);

  // 7) 上限与非法值
  const big = locateMemory({ hash: "cccc3333", context: 99 });
  ok("context 上限 10：表头写前后各 10", big.includes("前后各 10 条"), big.slice(-50));
  ok("负值等同 0：不出上下文块", !/── (往前|往后|前后各)/.test(locateMemory({ hash: "cccc3333", context: -5 })));

  // 8) 上下文行截断 200 字（命中行保留 800）
  // —— 2026-11-25：方向参数（找原因往前、找解释往后） ——
  const onlyBefore = locateMemory({ hash: "cccc3333", before: 2 });
  ok("before:2 只往前：表头写「往前 2 条」", onlyBefore.includes("往前 2 条"), onlyBefore.split("\n").slice(-6).join(" / "));
  ok("before:2 不含后一行", !onlyBefore.includes(" 4  "));
  const onlyAfter = locateMemory({ hash: "cccc3333", after: 2 });
  ok("after:2 只往后：表头写「往后 2 条」", onlyAfter.includes("往后 2 条"), onlyAfter.split("\n").slice(-6).join(" / "));
  ok("after:2 不含前一行", !onlyAfter.includes(" 2  "));
  ok("context 兼容：等价 before+after", locateMemory({ hash: "cccc3333", context: 2 }) === locateMemory({ hash: "cccc3333", before: 2, after: 2 }));
  const why = locateMemory({ keyword: "为什么" });
  ok("自动方向·找原因：含「为什么」→ 往前 3 条（找原因）", why.includes("往前 3 条（找原因）"), why.split("\n").slice(-5).join(" / "));
  const later = locateMemory({ keyword: "后来" });
  ok("自动方向·找后续：含「后来」→ 往后 3 条（找后续）", later.includes("往后 3 条（找后续）"), later.split("\n").slice(-5).join(" / "));
  const plain = locateMemory({ keyword: "取证" });
  ok("自动方向·不沾：前后各 1 条", plain.includes("前后各 1 条"), plain.split("\n").slice(-5).join(" / "));
  ok("hash 定位默认不变（无方向参数不出上下文）", !/── (往前|往后|前后各)/.test(locateMemory({ hash: "cccc3333" })));
  const trunc = locateMemory({ hash: "cccc3333", context: 1 });
  const row2 = trunc.split("\n").find((l) => l.includes(" 2  ")) || "";
  ok("上下文行截到 200 字", row2.length > 0 && row2.length < 260, String(row2.length));
} catch (err) {
  fails.push("异常：" + (err?.message || err));
}

console.log(`locate-context：${pass} 项通过` + (fails.length ? `，${fails.length} 项失败` : ""));
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
