// 2026-11-26：面板路由接 DSH 连接准入检查（市场维护者 fkysly 指出的缺口）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-adm-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { setConnectionTrust, panelGuard } = mod;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

const fakeReq = (headers = {}) => ({ headers, socket: {}, url: "/dsh-puppet-memory-api?action=status" });

try {
  // 1) 没有宿主服务时：本地校验照旧放行干净请求
  setConnectionTrust(null);
  ok("无宿主服务时同源请求放行", panelGuard(fakeReq({ host: "127.0.0.1:10230" })).ok === true);

  // 2) 宿主拒绝（401）→ 面板 401
  setConnectionTrust(() => 401);
  const r401 = panelGuard(fakeReq({ host: "127.0.0.1:10230" }));
  ok("宿主拒绝 401 时面板也拒绝", r401.ok === false && r401.status === 401, JSON.stringify(r401));

  // 3) 宿主拒绝（403）
  setConnectionTrust(() => 403);
  const r403 = panelGuard(fakeReq({ host: "127.0.0.1:10230" }));
  ok("宿主拒绝 403 时面板也拒绝", r403.ok === false && r403.status === 403);

  // 4) 宿主放行（undefined）→ 回到本地校验
  setConnectionTrust(() => undefined);
  ok("宿主放行后同源请求仍放行", panelGuard(fakeReq({ host: "127.0.0.1:10230" })).ok === true);
  ok("宿主放行后跨站仍被本地校验拒绝", panelGuard(fakeReq({ host: "127.0.0.1:10230", origin: "https://evil.example" })).ok === false);

  // 5) 宿主实现抛异常：不阻断本地校验
  setConnectionTrust(() => { throw new Error("boom"); });
  ok("宿主异常不影响本地校验", panelGuard(fakeReq({ host: "127.0.0.1:10230" })).ok === true);

  // 6) 没有 connection 服务时保持旧行为
  setConnectionTrust(null);
  ok("老宿主无 connection 时行为不变", panelGuard(fakeReq({ host: "evil.example" })).ok === false);
} catch (e) {
  fails.push("异常：" + (e && e.message));
}

console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exitCode = 1; }