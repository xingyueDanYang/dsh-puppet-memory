// 2026-12-13：搜索索引按文件增量重建——没变的文件不重新解析，DF 跟着增删
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-inc-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
const rel = path.join(TMP, "behavior", "relations.jsonl");
const notes = path.join(TMP, "behavior", "notes.jsonl");
fs.writeFileSync(rel, [
  { kind: "relation", keyword: "老关系", meaning: "关系层的一条旧记录", hash: "r1" },
  { kind: "relation", keyword: "老关系二", meaning: "关系层的第二条", hash: "r2" },
].map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
fs.writeFileSync(notes, JSON.stringify({ kind: "note", text: "笔记一：索引测试", hash: "n1" }) + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);

let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

try {
  const idx1 = mod.ensureSearchIndex();
  const relDocs1 = idx1.docs.filter((d) => d.file === rel);
  ok("首次建索引：两个文件都在", relDocs1.length === 2 && idx1.docs.some((d) => d.file === notes), String(idx1.docs.length));

  // 只改笔记：关系层那份应沿用原文档对象，不重新解析
  fs.appendFileSync(notes, JSON.stringify({ kind: "note", text: "笔记二：增量重建", hash: "n2" }) + "\n", "utf8");
  const idx2 = mod.ensureSearchIndex();
  const relDocs2 = idx2.docs.filter((d) => d.file === rel);
  ok("没变的文件沿用原文档对象", relDocs2.length === 2 && relDocs2.every((d) => relDocs1.includes(d)), String(relDocs2.length));
  ok("变了的文件被重新读入", idx2.docs.some((d) => String(d.entry?.hash) === "n2"));
  ok("新内容能搜到", mod.searchMemory("增量重建", "all", 5).includes("增量重建"));

  // 删掉文件：文档与词频都要回落，不能留幽灵
  fs.rmSync(notes);
  const idx3 = mod.ensureSearchIndex();
  ok("删掉的文件不再有文档", idx3.docs.every((d) => d.file !== notes), String(idx3.docs.length));
  // 空结果提示里也会出现查询词本身，所以断言看正文片段「笔记二」
  ok("删掉后搜不到", !mod.searchMemory("增量重建", "all", 5).includes("笔记二"));
  ok("剩下的文档数正确", idx3.docs.length === 2, String(idx3.docs.length));

  // 大文件追加：内容立刻可检索
  fs.appendFileSync(rel, JSON.stringify({ kind: "relation", keyword: "新关系", meaning: "追加的一条关系", hash: "r3" }) + "\n", "utf8");
  const idx4 = mod.ensureSearchIndex();
  ok("大文件追加后立即可搜", mod.searchMemory("追加的一条关系", "all", 5).includes("追加的一条关系"), String(idx4.docs.length));
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

if (fails.length) {
  console.log("通过 " + pass + " 项，失败 " + fails.length + " 项");
  for (const f of fails) console.log("  ✗ " + f);
  process.exitCode = 1;
} else {
  console.log("✅ 增量索引：" + pass + " 项全过");
}
