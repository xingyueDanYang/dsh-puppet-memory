// 晚安天气：离线 mock，不访问真实网络、不写正式记忆
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-weather-night-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const mod = await import(new URL("../index.js", import.meta.url).href);
const wm = await import(new URL("../weather.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? "（" + extra + "）" : "")));
const cfg = { opening: { enabled: true }, weather: { enabled: true, name: "余姚", lat: 30.05, lon: 121.14944, timeoutMs: 2000 } };
const night = new Date("2026-12-16T22:00:00+08:00").getTime();
const afternoon = new Date("2026-12-16T15:00:00+08:00").getTime();
ok("晚安/明天见/睡了都算道别", wm.isGoodnightText("晚安，明天见") && wm.isGoodnightText("我睡了") && wm.isGoodnightText("先睡了，拜拜"));
ok("睡了吗/普通提问不误触发", !wm.isGoodnightText("睡了吗") && !wm.isGoodnightText("今天天气怎么样") && !wm.isGoodnightText("早上好"));
ok("晚安只在晚间窗口触发", wm.isGoodnightTime(night) && !wm.isGoodnightTime(afternoon));
let calls = 0;
const mock = async (url) => {
  calls += 1;
  if (String(url).includes("api.open-meteo.com/v1/forecast")) return { ok: true, status: 200, json: async () => ({
    current: { temperature_2m: 5.4, apparent_temperature: 2.0, weather_code: 3, wind_speed_10m: 11.4, wind_direction_10m: 300, relative_humidity_2m: 82 },
    daily: { weather_code: [3, 51], temperature_2m_max: [6.3, 8.5], temperature_2m_min: [3.9, 2.9], precipitation_probability_max: [100, 25] },
  }) };
  throw new Error("unexpected URL " + url);
};
const day = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安，明天见", nowMs: night, fetchImpl: mock });
ok("晚安注入明日天气", day.includes("晚安天气（余姚，Open-Meteo）") && day.includes("明天毛毛雨") && day.includes("2.9~8.5°C") && day.includes("降水概率 25%"), day);
const dayAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "明天见", nowMs: night, fetchImpl: mock });
ok("同一晚只补一次", dayAgain === "" && calls === 1, "calls=" + calls + " got=" + dayAgain);
const off = await mod.buildGoodnightWeatherInjection({ ...cfg, weather: { ...cfg.weather, goodnight: false } }, { text: "晚安", nowMs: night, fetchImpl: mock });
ok("weather.goodnight=false 可单独关", off === "" && calls === 1);
const daytime = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: afternoon, fetchImpl: mock });
ok("白天不触发晚安天气", daytime === "" && calls === 1);
const morningSameDay = await mod.buildWeatherInjection(cfg, { nowMs: night, fetchImpl: mock });
ok("说过晚安后同一天不再重复早间天气", morningSameDay === "" && calls === 1);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
console.log(fails.length ? "✗ weather-night：" + fails.join("；") : "✓ weather-night：" + pass + " 项全部通过");
if (fails.length) process.exit(1);
