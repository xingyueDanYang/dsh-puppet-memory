// 真跑 pre-step 的天气接线回归：空 messages 的 pre-step 不应该提前消费 seen
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-weather-gate-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true, inject: { mode: "every-step", maxChars: 3000 }, opening: { enabled: true, autoRecord: false }, weather: { enabled: true, name: "余姚", lat: 30.05, lon: 121.14944, timeoutMs: 2000 }, backup: { enabled: false } }), "utf8");
const mod = await import(new URL("../index.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? "（" + extra + "）" : "")));
let fetchCalls = 0;
globalThis.fetch = async (url) => {
  fetchCalls += 1;
  const day2 = new Date(Date.now()).getDate() === 17;
  if (String(url).includes("api.open-meteo.com/v1/forecast")) return { ok: true, status: 200, json: async () => ({
    current: { temperature_2m: day2 ? 9.9 : 5.4, apparent_temperature: day2 ? 8.8 : 2.0, weather_code: day2 ? 1 : 3, wind_speed_10m: 11.4, wind_direction_10m: 300, relative_humidity_2m: 82 },
    daily: { weather_code: day2 ? [1, 0] : [3, 51], temperature_2m_max: [6.3, 8.5], temperature_2m_min: [3.9, 2.9], precipitation_probability_max: [100, 25] },
  }) };
  throw new Error("unexpected URL " + url);
};
const handlers = new Map();
const ctx = { on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {}; }, tools: { register() {} }, effect(fn) { try { fn(); } catch {} }, get: () => null, inject() {} };
let applyErr = ""; try { mod.apply(ctx); } catch (err) { applyErr = err?.message || String(err); }
ok("apply 不抛", !applyErr, applyErr);
const raw = handlers.get("agent/pre-step")?.[0];
const agent = { session: { header: { id: "weather-gate-s1", cwd: "D:/dshf/gz", origin: "web" }, snapshotEvents: () => [], events: [] }, ctx: { get: () => null } };
const message = (id, text) => ({ id, role: "user", content: [{ type: "text", text }] });
const textOf = (d) => (d?.messages || []).map((m) => (Array.isArray(m.content) ? m.content.map((b) => b.text || "").join("") : String(m.content || ""))).join("\n");
const realNow = Date.now;
try {
  let now = new Date("2026-12-16T09:00:00+08:00").getTime(); Date.now = () => now;
  const d1 = await raw({ agent }, async () => ({ kind: "enter", messages: [message("g1", "早上好")] }));
  ok("第 1 天首轮有天气", textOf(d1).includes("今日天气") && textOf(d1).includes("余姚"), textOf(d1).slice(0, 120));
  ok("第 1 天 seen 已提交", JSON.parse(fs.readFileSync(path.join(TMP, "state", "weather-seen.json"), "utf8")).date === "2026-12-16");
  now = new Date("2026-12-17T08:00:00+08:00").getTime();
  const dEmpty = await raw({ agent }, async () => ({ kind: "enter", messages: [] }));
  ok("空 messages pre-step 不注入天气", !textOf(dEmpty).includes("今日天气"));
  ok("空 messages pre-step 不写掉第 2 天 seen", JSON.parse(fs.readFileSync(path.join(TMP, "state", "weather-seen.json"), "utf8")).date === "2026-12-16", fs.readFileSync(path.join(TMP, "state", "weather-seen.json"), "utf8"));
  now = new Date("2026-12-17T10:00:00+08:00").getTime();
  const d2 = await raw({ agent }, async () => ({ kind: "enter", messages: [message("g2", "新一天早上好")] }));
  ok("空 pre-step 之后，第 2 天真正用户消息仍有天气", textOf(d2).includes("今日天气"), textOf(d2).slice(0, 120));
  ok("第 2 天 seen 最终提交", JSON.parse(fs.readFileSync(path.join(TMP, "state", "weather-seen.json"), "utf8")).date === "2026-12-17");
  void fetchCalls;
} catch (err) {
  fails.push("异常：" + (err?.stack || err));
} finally { Date.now = realNow; try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} }
console.log(fails.length ? "✗ weather-gate：" + fails.join("；") : "✓ weather-gate：" + pass + " 项全部通过");
if (fails.length) process.exit(1);
