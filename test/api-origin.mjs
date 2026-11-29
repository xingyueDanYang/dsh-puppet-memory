// 2026-11-25：面板 HTTP 接口来源校验（panelGuard + handler 端到端）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-api-origin-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state", "config"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { panelGuard, registerBackupApi } = mod;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

const reqOf = (headers, opts = {}) => ({
  headers,
  method: opts.method || "GET",
  url: opts.url || "/?action=status",
  socket: { remoteAddress: "127.0.0.1", encrypted: Boolean(opts.encrypted) },
});

// ---- 纯判据 ----
ok("无 Origin 放行（本机 CLI）", panelGuard(reqOf({ host: "127.0.0.1:13843" })).ok === true);
ok("同源 Origin 放行", panelGuard(reqOf({ host: "127.0.0.1:13843", origin: "http://127.0.0.1:13843" })).ok === true);
ok("localhost 同源放行", panelGuard(reqOf({ host: "localhost:13843", origin: "http://localhost:13843" })).ok === true);
ok("跨站 Origin 拒绝", panelGuard(reqOf({ host: "127.0.0.1:13843", origin: "https://evil.example" })).ok === false);
ok("端口不同也算跨站", panelGuard(reqOf({ host: "127.0.0.1:13843", origin: "http://127.0.0.1:9999" })).ok === false);
ok("Origin: null 拒绝", panelGuard(reqOf({ host: "127.0.0.1:13843", origin: "null" })).ok === false);
ok("Host: evil.example 拒绝（防 DNS rebinding）", panelGuard(reqOf({ host: "evil.example", origin: "http://evil.example" })).ok === false);
ok("[::1] 回环放行", panelGuard(reqOf({ host: "[::1]:13843", origin: "http://[::1]:13843" })).ok === true);
ok("Host 带端口回环放行", panelGuard(reqOf({ host: "127.0.0.1:65535" })).ok === true);
ok("Origin 带路径拒绝", panelGuard(reqOf({ host: "127.0.0.1:13843", origin: "http://127.0.0.1:13843/x" })).ok === false);

// ---- handler 端到端：真走 registerBackupApi 注册的 handler ----
const makeRes = () => {
  const out = { status: 0, headers: null, body: "" };
  return {
    writeHead(status, headers) { out.status = status; out.headers = headers || {}; },
    end(body) { out.body = String(body || ""); },
    out,
  };
};
let handler = null;
if (typeof registerBackupApi === "function") {
  registerBackupApi({ register: (entry) => { handler = entry.handler; return () => {}; } });
}
ok("handler 已注册", typeof handler === "function");

async function call(headers, method = "GET", urlPath = "/?action=definitely-unknown") {
  const res = makeRes();
  await handler(reqOf(headers, { method, url: urlPath }), res);
  return res;
}

if (typeof handler === "function") {
  const allowed = await call({ host: "127.0.0.1:13843" });
  ok("允许的请求不会被 403 拦", allowed.out.status !== 403, "status=" + allowed.out.status);
  ok("允许的响应没有 ACAO", !(allowed.out.headers || {})["Access-Control-Allow-Origin"]);
  const crossGet = await call({ host: "127.0.0.1:13843", origin: "https://evil.example" });
  ok("跨站 GET 403", crossGet.out.status === 403, "status=" + crossGet.out.status);
  ok("跨站 GET 响应无 ACAO", !(crossGet.out.headers || {})["Access-Control-Allow-Origin"]);
  const crossPost = await call({ host: "127.0.0.1:13843", origin: "https://evil.example" }, "POST", "/?action=save");
  ok("跨站 POST 403", crossPost.out.status === 403, "status=" + crossPost.out.status);
  const rebinding = await call({ host: "evil.example", origin: "http://evil.example" });
  ok("DNS rebinding Host 403", rebinding.out.status === 403, "status=" + rebinding.out.status);
  const sameOrigin = await call({ host: "127.0.0.1:13843", origin: "http://127.0.0.1:13843" });
  ok("同源请求不被拦", sameOrigin.out.status !== 403, "status=" + sameOrigin.out.status);
}

const total = pass + fails.length;
if (fails.length) {
  console.log("✗ api-origin：" + pass + " 通过，" + fails.length + " 失败");
  for (const f of fails) console.log("  - " + f);
  process.exitCode = 1;
} else {
  console.log("✓ api-origin：" + total + " 项全部通过");
}