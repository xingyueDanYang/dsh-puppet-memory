// weather.js / buildWeatherInjection：离线 mock，不访问真实网络、不写正式记忆
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-weather-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const mod = await import(new URL("../index.js", import.meta.url).href);
const wm = await import(new URL("../weather.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? "（" + extra + "）" : "")));
const cfg = { opening: { enabled: true }, weather: { enabled: true, name: "余姚", lat: 30.05, lon: 121.14944, timeoutMs: 2000 } };
ok("WMO 码转中文", wm.weatherTextOf(3) === "阴" && wm.weatherTextOf(61) === "小雨");
const fmt = wm.formatWeatherLine({ name: "余姚", source: "Open-Meteo", current: { temperature: 5.5, apparentTemperature: 2.2, weatherCode: 3, windSpeed: 10.7, windDirection: 300, humidity: 82 }, daily: { tempMax: 6.3, tempMin: 3.9, precipProb: 100 } });
ok("格式含地点/来源/温度/降水", fmt.includes("今日天气（余姚，Open-Meteo）") && fmt.includes("阴") && fmt.includes("5.5°C") && fmt.includes("降水概率 100%") && fmt.includes("西北风 10.7 km/h"), fmt);
const day1 = new Date("2026-12-16T09:00:00+08:00").getTime();
let calls = 0;
const mockOpen = async (url) => {
  calls += 1;
  if (String(url).includes("api.open-meteo.com/v1/forecast")) return { ok: true, status: 200, json: async () => ({ current: { temperature_2m: 5.5, apparent_temperature: 2.2, weather_code: 3, wind_speed_10m: 10.7, wind_direction_10m: 300, relative_humidity_2m: 82 }, daily: { temperature_2m_max: [6.3], temperature_2m_min: [3.9], precipitation_probability_max: [100] } }) };
  throw new Error("unexpected URL " + url);
};
const disabled = await mod.buildWeatherInjection({ opening: { enabled: true }, weather: { enabled: false } }, { nowMs: day1, fetchImpl: mockOpen });
ok("weather.enabled=false 不调用网络", disabled === "" && calls === 0);
const first = await mod.buildWeatherInjection(cfg, { nowMs: day1, fetchImpl: mockOpen });
ok("首次注入含天气和来源", first.includes("今日天气（余姚，Open-Meteo）") && first.includes("阴") && first.includes("今天 3.9~6.3°C"), first);
const second = await mod.buildWeatherInjection(cfg, { nowMs: day1, fetchImpl: mockOpen });
ok("同一天第二次不重复 / 不再请求", second === "" && calls === 1, "calls=" + calls + " second=" + second);
const day2 = new Date("2026-12-17T09:00:00+08:00").getTime();
let failCalls = 0;
const mockCmaAfterFail = async (url) => {
  failCalls += 1;
  if (String(url).includes("api.open-meteo.com/v1/forecast")) throw new Error("om down");
  if (String(url).includes("weather.cma.cn/api/autocomplete")) return { ok: true, status: 200, json: async () => ({ data: ["58468|余姚|Yuyao|中国"] }) };
  if (String(url).includes("weather.cma.cn/api/weather/view")) return { ok: true, status: 200, json: async () => ({ data: { location: { name: "余姚" }, now: { temperature: 4, feelst: 2.3, windSpeed: 1.2, windDirection: "西北风", humidity: 95 }, daily: [{ dayText: "小雨", high: 4, low: 3 }] } }) };
  throw new Error("unexpected URL " + url);
};
const fallback = await mod.buildWeatherInjection(cfg, { nowMs: day2, fetchImpl: mockCmaAfterFail });
ok("Open-Meteo 失败时降级中央气象台", fallback.includes("中央气象台") && fallback.includes("小雨") && fallback.includes("西北风 4.3 km/h"), fallback);
const day3 = new Date("2026-12-18T09:00:00+08:00").getTime();
let failCount = 0;
const mockAllFail = async (url) => { failCount += 1; throw new Error("down " + url); };
const failed1 = await mod.buildWeatherInjection(cfg, { nowMs: day3, fetchImpl: mockAllFail });
const failed2 = await mod.buildWeatherInjection(cfg, { nowMs: day3, fetchImpl: mockAllFail });
ok("所有源失败时返回空，且当天不反复请求", failed1 === "" && failed2 === "" && failCount === 2, "failCount=" + failCount);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
console.log(fails.length ? "✗ weather：" + fails.join("；") : "✓ weather：" + pass + " 项全部通过");
if (fails.length) process.exit(1);
