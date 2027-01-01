// 晚安天气 / 跨零点 / 两阶段 seen：离线 mock，不访问真实网络、不写正式记忆
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-weather-night-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "deep", "state", "array"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const mod = await import(new URL("../index.js", import.meta.url).href);
const wm = await import(new URL("../lib/weather.js", import.meta.url).href);
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => (cond ? (pass += 1) : fails.push(name + (extra ? "（" + extra + "）" : "")));
const cfg = { opening: { enabled: true }, weather: { enabled: true, name: "示例市", lat: 30.0, lon: 120.0, timeoutMs: 2000 } };
const night = new Date("2026-12-16T22:00:00+08:00").getTime();
const afternoon = new Date("2026-12-16T15:00:00+08:00").getTime();
const statePath = (name) => path.join(TMP, "state", name);
ok("晚安/明天见/睡了都算道别", wm.isGoodnightText("晚安，明天见") && wm.isGoodnightText("我睡了") && wm.isGoodnightText("先睡了，拜拜"));
ok("睡了吗/普通提问不误触发", !wm.isGoodnightText("睡了吗") && !wm.isGoodnightText("今天天气怎么样") && !wm.isGoodnightText("早上好"));
ok("晚安只在晚间窗口触发", wm.isGoodnightTime(night) && !wm.isGoodnightTime(afternoon));
ok("日界：04:59 仍算夜晚，05:00 才是新一天", wm.isGoodnightTime(new Date("2026-12-17T04:59:00+08:00").getTime()) && !wm.isGoodnightTime(new Date("2026-12-17T05:00:00+08:00").getTime()));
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
ok("晚安注入明日天气", day.includes("晚安天气（示例市，Open-Meteo）") && day.includes("明天毛毛雨") && day.includes("2.9~8.5°C") && day.includes("降水概率 25%"), day);
ok("晚安 seen 也要等提交门才写", !fs.existsSync(statePath("weather-goodnight-seen.json")) && !fs.existsSync(statePath("weather-seen.json")));
const pendingAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "明天见", nowMs: night, fetchImpl: mock });
ok("未提交前不会提前吃掉这晚", pendingAgain === day, "calls=" + calls);
mod.commitPendingSideEffects();
ok("提交后晚安 seen 记本夜", JSON.parse(fs.readFileSync(statePath("weather-goodnight-seen.json"), "utf8")).date === "2026-12-16");
const dayAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "明天见", nowMs: night, fetchImpl: mock });
ok("同一晚只补一次", dayAgain === "" && calls === 2, "calls=" + calls + " got=" + dayAgain);
const off = await mod.buildGoodnightWeatherInjection({ ...cfg, weather: { ...cfg.weather, goodnight: false } }, { text: "晚安", nowMs: night, fetchImpl: mock });
ok("weather.goodnight=false 可单独关", off === "" && calls === 2);
const daytime = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: afternoon, fetchImpl: mock });
ok("白天不触发晚安天气", daytime === "" && calls === 2);
const morningSameDay = await mod.buildWeatherInjection(cfg, { nowMs: night, fetchImpl: mock });
ok("说过晚安后同一天不再重复早间天气", morningSameDay === "" && calls === 2);
const afterMidnight = new Date("2026-12-17T00:30:00+08:00").getTime();
const sameNightAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: afterMidnight, fetchImpl: mock });
ok("跨零点 00:30 仍是同一晚，不重复道别天气", sameNightAgain === "" && calls === 2, "calls=" + calls);
const afterMidnightWeather = await mod.buildWeatherInjection(cfg, { nowMs: afterMidnight, fetchImpl: mock });
ok("00:30 仍是 16 号（5 点日界），不出新一天天气", afterMidnightWeather === "" && calls === 2, afterMidnightWeather + " calls=" + calls);
const atFive = new Date("2026-12-17T05:00:00+08:00").getTime();
const newDayWeather = await mod.buildWeatherInjection(cfg, { nowMs: atFive, fetchImpl: mock });
ok("05:00 才算新的一天，天气重新出现", newDayWeather.includes("今日天气") && newDayWeather.includes("今天 3.9~6.3°C") && calls === 3, newDayWeather + " calls=" + calls);
mod.commitPendingSideEffects();
const laterMorning = await mod.buildWeatherInjection(cfg, { nowMs: new Date("2026-12-17T09:00:00+08:00").getTime(), fetchImpl: mock });
ok("新一天天气只出现一次", laterMorning === "" && calls === 3, "calls=" + calls);
for (const f of ["weather-seen.json", "weather-goodnight-seen.json"]) fs.rmSync(statePath(f), { force: true });
const freshMidnight = new Date("2026-12-18T00:30:00+08:00").getTime();
const freshLine = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: freshMidnight, fetchImpl: mock });
ok("00:30 的晚安按 5 点日界取明天（当天白天），不取错后天", freshLine.includes("明天阴") && freshLine.includes("3.9~6.3°C") && !freshLine.includes("今天"), freshLine);
mod.commitPendingSideEffects();
ok("凌晨的晚安也记到前一夜 key", JSON.parse(fs.readFileSync(statePath("weather-goodnight-seen.json"), "utf8")).date === "2026-12-17");
// 2027-01-01 跨年：重要节日 0 点起算新一天，不把当天的预报叫「明天」。
const newYearMidnight = new Date("2027-01-01T00:30:00+08:00").getTime();
ok("元旦被幕表认成节日", mod.todayFestivalLine({}, newYearMidnight).includes("元旦"), mod.todayFestivalLine({}, newYearMidnight));
ok("跨年也被幕表认成节日", mod.todayFestivalLine({}, new Date("2026-12-31T12:00:00+08:00").getTime()).includes("跨年"));
const nyd = mod.dailyReviewDates(newYearMidnight);
ok("跨年 00:30 起已算 1 月 1 日（不再按 5 点日界）", nyd.today === "2027-01-01" && nyd.yesterday === "2026-12-31", JSON.stringify(nyd));
const nyLine = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: newYearMidnight, fetchImpl: mock });
ok("元旦 00:30 的晚安天气叫「今天」不叫「明天」", nyLine.includes("今天阴") && !nyLine.includes("明天"), nyLine);
mod.commitPendingSideEffects();
const nyEarlyAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: new Date("2027-01-01T00:40:00+08:00").getTime(), fetchImpl: mock });
ok("元旦凌晨同一早段不重复报", nyEarlyAgain === "", nyEarlyAgain);
// 2027-01-01 审后：早段占用当天 key 后，当天 23:00 仍要能报次日天气。
const nyEvening = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: new Date("2027-01-01T23:00:00+08:00").getTime(), fetchImpl: mock });
ok("元旦 00:30 说过晚安后，当天 23:00 仍能报次日天气", nyEvening.includes("明天毛毛雨") && nyEvening.includes("2.9~8.5°C"), nyEvening);
mod.commitPendingSideEffects();
const nyEveningAgain = await mod.buildGoodnightWeatherInjection(cfg, { text: "晚安", nowMs: new Date("2027-01-01T23:05:00+08:00").getTime(), fetchImpl: mock });
ok("元旦 23:00 的晚安同一晚只说一次", nyEveningAgain === "", nyEveningAgain);
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
console.log(fails.length ? "✗ weather-night：" + fails.join("；") : "✓ weather-night：" + pass + " 项全部通过");
if (fails.length) process.exit(1);
