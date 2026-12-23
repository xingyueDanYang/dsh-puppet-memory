// 0.62（2026-12-08）：待办区——记了必须能看见：add 去重、done 折叠、注入块带 hash、v2 布局自动落 core/
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-todos-"));
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });

const { addTodo, doneTodo, dropTodo, openTodos, renderTodoBlock, todoPathOf } = await import(
  new URL("../lib/todos.js", import.meta.url).href
);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  // ---- 落点：v1 = behavior/todos.jsonl ----
  ok("v1 落 behavior/todos.jsonl", todoPathOf(TMP).replace(/\\/g, "/").endsWith("/behavior/todos.jsonl"), todoPathOf(TMP));

  // ---- 空表：注入块为空字符串（不进上下文） ----
  ok("空表不注入", renderTodoBlock(TMP) === "");

  // ---- add / 去重 ----
  const a = addTodo(TMP, "召回时间硬截断：候选必须满足 record_time <= logical_time");
  ok("add 成功", a.ok && !a.existed && a.row.hash.length >= 8);
  const again = addTodo(TMP, "  召回时间硬截断：候选必须满足 record_time <= logical_time  ");
  ok("同文重复 add 不新增（空白归一）", again.ok && again.existed === true, JSON.stringify(again));
  ok("add 空文本被拒", addTodo(TMP, "   ").ok === false);
  ok("add 超 300 字被拒", addTodo(TMP, "字".repeat(301)).ok === false);
  ok("open 里只有 1 条", openTodos(TMP).length === 1, String(openTodos(TMP).length));

  const b = addTodo(TMP, "用户背景文件：展示段 ≤1000 字进自我卡那轮", { source: "丹阳 2026-12-08" });
  ok("第二条 add", b.ok && !b.existed);

  // ---- 注入块内容 ----
  const block = renderTodoBlock(TMP, { max: 5 });
  ok("块头带条数", block.includes("【待办·没做完 2 条】"), block.split("\n")[0]);
  ok("带 8 位 hash", block.includes("#" + a.row.hash.slice(0, 8)), block);
  ok("两条都在", block.includes("召回时间硬截断") && block.includes("用户背景文件"));
  ok("给了办完的指令", block.includes("memory_todo action=done"));

  // ---- done 折叠 ----
  const d = doneTodo(TMP, a.row.hash.slice(0, 8));
  ok("按前 8 位 done 成功", d.ok === true, JSON.stringify(d));
  const openAfter = openTodos(TMP);
  ok("done 后只剩 1 条", openAfter.length === 1 && openAfter[0].hash === b.row.hash, String(openAfter.length));
  ok("done 后注入块不再含那条", !renderTodoBlock(TMP).includes("召回时间硬截断"));

  // ---- 重复 done 报错而不是静默 ----
  const d2 = doneTodo(TMP, a.row.hash.slice(0, 8));
  ok("已完成的再 done 会报找不到", d2.ok === false);

  // ---- hash 给太短 / 不存在 ----
  ok("hash 少于 4 位被拒", doneTodo(TMP, "ab").ok === false);
  ok("不存在的 hash 被拒", doneTodo(TMP, "ffffffff").ok === false);

  // ---- drop ----
  const dr = dropTodo(TMP, b.row.hash.slice(0, 8), { reason: "改主意了" });
  ok("drop 成功", dr.ok === true);
  ok("drop 后表空", openTodos(TMP).length === 0);
  ok("表空后注入块又是空串", renderTodoBlock(TMP) === "");

  // ---- 追加不重写：文件行数 = 2 add + 1 done + 1 drop ----
  const raw = fs.readFileSync(path.join(TMP, "behavior", "todos.jsonl"), "utf8").trim().split("\n");
  ok("append-only 共 4 行", raw.length === 4, String(raw.length));
  const kinds = raw.map((l) => JSON.parse(l).kind).join(",");
  ok("行序 add,add,done,drop", kinds === "add,add,done,drop", kinds);

  // ---- 顺序：早的排前面 ----
  fs.writeFileSync(path.join(TMP, "behavior", "todos.jsonl"), [
    JSON.stringify({ kind: "add", hash: "1111000000000001", text: "后记的", ts: "2026-12-08T10:00:00.000Z" }),
    JSON.stringify({ kind: "add", hash: "1111000000000002", text: "先记的", ts: "2026-12-01T10:00:00.000Z" }),
  ].join("\n") + "\n");
  const ordered = openTodos(TMP).map((x) => x.text).join(",");
  ok("按时间升序", ordered === "先记的,后记的", ordered);

  // ---- v2 布局：同一逻辑路径落到 core/todos.jsonl ----
  const TMP2 = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-todos-v2-"));
  fs.writeFileSync(path.join(TMP2, "config.json"), JSON.stringify({ layout: "v2" }));
  const p2 = todoPathOf(TMP2).replace(/\\/g, "/");
  ok("v2 落 core/todos.jsonl", p2.endsWith("/core/todos.jsonl"), p2);
  const v2add = addTodo(TMP2, "v2 下的待办");
  ok("v2 下能写", v2add.ok === true && fs.existsSync(path.join(TMP2, "core", "todos.jsonl")));
  ok("v2 下能读回", openTodos(TMP2).length === 1);
} catch (err) {
  fails.push("抛异常：" + (err && err.message ? err.message : String(err)));
}

console.log(`todos: ${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
