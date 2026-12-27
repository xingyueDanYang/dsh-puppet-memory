// 2026-12-27：DSH 0.4.0-rc.1 兼容面静态回归（引擎门禁、客户端注入依赖、旧接口残留）。
import fs from "node:fs";
const root = new URL("../", import.meta.url);
const pkg = JSON.parse(fs.readFileSync(new URL("package.json", root), "utf8"));
const client = fs.readFileSync(new URL("client.js", root), "utf8");
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) pass++; else { fail++; console.log("✗ " + name + (extra ? " — " + extra : "")); } };
ok("engines.dsh 接收当前 0.4.0-rc.1 并限制在 0.4.x", pkg.engines?.dsh === "^0.4.0-rc.1", JSON.stringify(pkg.engines));
ok("client.inject 不再声明已不存在的 dsh-client-runtime", !pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-runtime"), JSON.stringify(pkg.dsh?.client?.inject));
ok("client.inject 声明 0.4 的 React 提供方", pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-react"), JSON.stringify(pkg.dsh?.client?.inject));
ok("client 不用已移除的会话搜索一元 RPC", !/session\/search\b/.test(client));
ok("client 不用已移除的输入框浮层标记", !client.includes("data-conversation-composer-overlay"));
if (fail) { console.log(`❌ dsh-04-compat：${pass} 过，${fail} 失败`); process.exit(1); }
console.log(`✅ dsh-04-compat：${pass} 项全过`);
