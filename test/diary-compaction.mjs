import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-compdiary-"));
process.env.DSH_MEMORY_DIR = TMP;
fs.mkdirSync(path.join(TMP, "behavior", "diary"), { recursive: true });
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, backup: { enabled: false } }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeCompactionDiary, sendHandoff, writeTurnDiary } = mod;
let pass = 0;
const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
const diaryRows = () => {
  const dir = path.join(TMP, "behavior", "diary");
  return fs.readdirSync(dir).sort().flatMap((f) =>
    fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)),
  );
};

// 先写一条压缩前的日记，给分界线提供「最后一条」
const agent = { session: { header: { id: "session-a", cwd: "D:\\test" } } };
writeTurnDiary(agent, [
  { type: "user/message", data: { source: { kind: "user" }, content: [{ type: "text", text: "压缩前的一句话" }] } },
  { type: "assistant/message", data: { message: { content: [{ type: "text", text: "压缩前的回答" }] } } },
]);
const turn = diaryRows().find((r) => r.kind === "turn");

// 另一个会话的日记：不得被 session-a 的交接截取进来
const agentB = { session: { header: { id: "session-b", cwd: "D:\\test" } } };
writeTurnDiary(agentB, [
  { type: "user/message", data: { source: { kind: "user" }, content: [{ type: "text", text: "别的会话的话" }] } },
  { type: "assistant/message", data: { message: { content: [{ type: "text", text: "别的会话的回答" }] } } },
]);

writeCompactionDiary("session-a", { id: "c1", items: 12, savedTokens: 345, trigger: "auto", provider: "p", model: "m", seqFrom: 100, seqTo: 120, where: "session-a#100-120" });
writeCompactionDiary("session-a", { id: "c2", items: 7, savedTokens: 100, trigger: "command" });
const rows = diaryRows().filter((r) => r.kind === "compaction");
ok("两次压缩落两条日记", rows.length === 2, String(rows.length));
ok("本会话第几次从 1 开始", rows[0]?.nth === 1 && rows[1]?.nth === 2, JSON.stringify(rows.map((r) => r.nth)));
ok("带压掉条数与省 token", rows[0]?.items === 12 && rows[0]?.savedTokens === 345);
ok("提示原文进日记", String(rows[1]?.text || "").includes("本会话第 2 次压缩") && String(rows[1]?.text || "").includes("核对原文"));
ok("带压缩门牌", rows[0]?.seqFrom === 100 && rows[0]?.seqTo === 120 && rows[0]?.where === "session-a#100-120");
ok("分界线文案+回原文提示", String(rows[0]?.text || "").includes("第 1 次压缩分界") && String(rows[0]?.text || "").includes("seqTo=120"));
ok("记下压缩前最后一条日记", rows[0]?.beforeHash === turn?.hash, String(rows[0]?.beforeHash) + " vs " + String(turn?.hash));
ok("记下压缩前日记条数", Number(rows[0]?.turnsBefore) >= 1, String(rows[0]?.turnsBefore));

let out = "";
try { out = String(sendHandoff({ target: "any", session: "session-a" })); } catch (err) { out = "ERR " + err.message; }
ok("交接省略 summary 时从日记截取", out.includes("摘要：") && out.includes("本会话第 2 次压缩"), out.slice(0, 160));
ok("交接不串别的会话", !out.includes("别的会话的话"), out.slice(0, 200));
let noSid = "";
try { noSid = String(sendHandoff({ target: "any" })); } catch (err) { noSid = "ERR " + err.message; }
ok("没有会话 id 时拒绝兜底", noSid.includes("会话 id"), noSid.slice(0, 120));
const manual = String(sendHandoff({ summary: "手写摘要", target: "any" }));
ok("手写 summary 优先", manual.includes("手写摘要") && !manual.includes("本会话第 1 次压缩"));

console.log((fails.length ? "✗ " : "✓ ") + `diary-compaction: ${pass} 通过，${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
if (fails.length) process.exit(1);
