// 2026-11-26：直连 OpenAI 兼容端点（本地 llama.cpp / Ollama）——摘要模型路由
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-direct-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { directChatOnce, modelRouteOf } = mod;

let pass = 0;
const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

let mode = "ok";
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    if (mode === "500") { res.writeHead(500); res.end("boom"); return; }
    if (mode === "empty") { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ choices: [{ message: { content: "" } }] })); return; }
    const j = JSON.parse(body || "{}");
    const okShape = j.model === "local-test" && Array.isArray(j.messages) && j.messages[0].role === "user";
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: okShape ? "摘要正文" : "形状不对" } }] }));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const base = "http://127.0.0.1:" + port + "/v1";

try {
  const route = modelRouteOf({ provider: "local", model: "local-test", baseUrl: base });
  ok("本地 provider 生成直连路由", !!route.direct, JSON.stringify(route));
  ok("直连 baseUrl 正确", route.direct.baseUrl === base);
  const text = await directChatOnce(route.direct, "把这段压成一句", { maxTokens: 200, timeoutMs: 5000 });
  ok("直连返回正文", text === "摘要正文", text);

  const ollama = modelRouteOf({ provider: "ollama", model: "qwen" });
  ok("ollama 默认 11434", ollama.direct && ollama.direct.baseUrl.includes("11434"), JSON.stringify(ollama));
  const local = modelRouteOf({ provider: "local", model: "x" });
  ok("local 默认 11435", local.direct && local.direct.baseUrl.includes("11435"));
  const hostRoute = modelRouteOf({ provider: "deepseek", model: "chat" });
  ok("普通 provider 不走上直连", hostRoute && !hostRoute.direct);

  mode = "500";
  let threw = false;
  try { await directChatOnce(route.direct, "x", { maxTokens: 50, timeoutMs: 3000 }); } catch { threw = true; }
  ok("HTTP 500 抛错（触发回退）", threw);

  mode = "empty";
  threw = false;
  try { await directChatOnce(route.direct, "x", { maxTokens: 50, timeoutMs: 3000 }); } catch { threw = true; }
  ok("空正文抛错（不把空摘要写进记忆）", threw);
} catch (e) {
  fails.push("异常：" + (e && e.message));
} finally {
  server.close();
}

console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }