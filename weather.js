// weather.js — 开幕表每日第一次提醒里的天气行（2026-12-16 丹阳）
// 参考 python3603/dsh-weather-panel 的数据源：Open-Meteo 为主，中央气象台为国内兜底。
// 首轮做「今天一行」；晚上说晚安/明天见时做「明天一行」；不建面板，网络失败就不显示。

export const WEATHER_DEFAULTS = { enabled: false, name: "", lat: null, lon: null, timeoutMs: 4000, goodnight: true };

export const WMO_TEXT = {
  0: "晴", 1: "大部晴朗", 2: "多云", 3: "阴", 45: "雾", 48: "雾凇",
  51: "毛毛雨", 53: "毛毛雨", 55: "毛毛雨", 56: "冻毛毛雨", 57: "冻毛毛雨",
  61: "小雨", 63: "中雨", 65: "大雨", 66: "冻雨", 67: "冻雨",
  71: "小雪", 73: "中雪", 75: "大雪", 77: "雪粒",
  80: "阵雨", 81: "阵雨", 82: "强阵雨", 85: "阵雪", 86: "强阵雪",
  95: "雷阵雨", 96: "雷阵雨伴冰雹", 99: "雷阵雨伴冰雹",
};

export function weatherTextOf(code) {
  if (code === null || code === undefined || String(code).trim() === "") return "";
  const n = Number(code);
  return Number.isFinite(n) && WMO_TEXT[Math.trunc(n)] ? WMO_TEXT[Math.trunc(n)] : "";
}

const numberOrNull = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
};

function windDirectionText(deg) {
  const n = numberOrNull(deg);
  if (n === null) return "";
  const dirs = ["北风", "东北风", "东风", "东南风", "南风", "西南风", "西风", "西北风"];
  return dirs[Math.round(((n % 360) + 360) % 360 / 45) % 8];
}

export function formatWeatherLine({ name, current, daily, source } = {}) {
  const place = String(name || "").trim();
  const parts = [];
  const curText = current && (current.weatherText || weatherTextOf(current.weatherCode));
  const temp = numberOrNull(current && current.temperature);
  const feels = numberOrNull(current && current.apparentTemperature);
  if (curText || temp !== null) {
    let s = curText || "天气";
    if (temp !== null) s += "，" + temp + "°C";
    if (feels !== null) s += "（体感 " + feels + "°C）";
    parts.push(s);
  }
  const lo = numberOrNull(daily && daily.tempMin);
  const hi = numberOrNull(daily && daily.tempMax);
  if (lo !== null && hi !== null) parts.push("今天 " + lo + "~" + hi + "°C");
  const prob = numberOrNull(daily && daily.precipProb);
  if (prob !== null) parts.push("降水概率 " + prob + "%");
  const wind = numberOrNull(current && current.windSpeed);
  if (wind !== null) {
    const dir = current.windText || windDirectionText(current.windDirection);
    parts.push((dir ? dir + " " : "") + wind + " km/h");
  }
  const hum = numberOrNull(current && current.humidity);
  if (hum !== null) parts.push("湿度 " + hum + "%");
  if (!parts.length) return "";
  const label = [place, source].filter(Boolean).join("，");
  return "今日天气" + (label ? "（" + label + "）" : "") + "：" + parts.join("，") + "。";
}


export function formatTomorrowWeatherLine({ name, daily, source, label = "明天" } = {}) {
  const place = String(name || "").trim();
  const parts = [];
  const text = daily && (daily.weatherText || weatherTextOf(daily.weatherCode));
  if (text) parts.push(label + text);
  const lo = numberOrNull(daily && daily.tempMin);
  const hi = numberOrNull(daily && daily.tempMax);
  if (lo !== null && hi !== null) parts.push(lo + "~" + hi + "°C");
  const prob = numberOrNull(daily && daily.precipProb);
  if (prob !== null) parts.push("降水概率 " + prob + "%");
  if (!parts.length) return "";
  const placeLabel = [place, source].filter(Boolean).join("，");
  return "晚安天气" + (placeLabel ? "（" + placeLabel + "）" : "") + "：" + parts.join("，") + "。";
}

// 用户当前这句是不是「要睡了/道别」的招呼。只在晚间窗口用它，避免白天随口说「明天见」也触发。
export function isGoodnightText(text) {
  const s = String(text || "").trim();
  if (!s || s.length > 80) return false;
  return /(晚安|好梦|我睡了|要睡了|去睡了|先睡了|睡觉去了|睡觉去|困了.{0,8}(?:睡|晚安)|明天见|明儿见|明天聊|先下了|下线了|拜拜)/.test(s);
}

export function isGoodnightTime(nowMs = Date.now()) {
  const h = new Date(nowMs).getHours();
  return h >= 18 || h < 5;
}

async function getJson(url, timeoutMs, fetchImpl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1000, Number(timeoutMs) || 4000));
  try {
    const response = await fetchImpl(url, { signal: ctrl.signal, headers: { "User-Agent": "dsh-puppet-memory/weather" } });
    if (!response || response.ok === false) throw new Error("HTTP " + (response && response.status ? response.status : "error"));
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchOpenMeteoWeather(opt, { fetchImpl = fetch } = {}) {
  const timeoutMs = Number(opt && opt.timeoutMs) || 4000;
  let name = String((opt && opt.name) || "").trim();
  let lat = numberOrNull(opt && opt.lat);
  let lon = numberOrNull(opt && opt.lon);
  if ((lat === null || lon === null) && name) {
    const g = await getJson("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(name) + "&count=1&language=zh&format=json", timeoutMs, fetchImpl);
    const hit = g && Array.isArray(g.results) ? g.results[0] : null;
    lat = numberOrNull(hit && hit.latitude);
    lon = numberOrNull(hit && hit.longitude);
    if (hit && hit.name) name = String(hit.name);
  }
  if (lat === null || lon === null) throw new Error("缺少位置：请配置 weather.name 或 weather.lat/lon");
  const params = new URLSearchParams({
    latitude: String(lat), longitude: String(lon),
    current: "temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,relative_humidity_2m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "Asia/Shanghai", forecast_days: "2",
  });
  const data = await getJson("https://api.open-meteo.com/v1/forecast?" + params.toString(), timeoutMs, fetchImpl);
  const c = data && data.current;
  if (!c) throw new Error("Open-Meteo 返回缺少 current");
  const d = data.daily || {};
  const v = (key, i) => Array.isArray(d[key]) ? d[key][i] : null;
  const line = formatWeatherLine({
    name, source: "Open-Meteo",
    current: { temperature: c.temperature_2m, apparentTemperature: c.apparent_temperature, weatherCode: c.weather_code, windSpeed: c.wind_speed_10m, windDirection: c.wind_direction_10m, humidity: c.relative_humidity_2m },
    daily: { tempMax: v("temperature_2m_max", 0), tempMin: v("temperature_2m_min", 0), precipProb: v("precipitation_probability_max", 0) },
  });
  if (!line) throw new Error("Open-Meteo 没有可显示的天气数据");
  const tomorrowLine = formatTomorrowWeatherLine({
    name, source: "Open-Meteo",
    daily: { weatherCode: v("weather_code", 1), tempMax: v("temperature_2m_max", 1), tempMin: v("temperature_2m_min", 1), precipProb: v("precipitation_probability_max", 1) },
  });
  const afterMidnightLine = formatTomorrowWeatherLine({
    name, source: "Open-Meteo", label: "明天",
    daily: { weatherCode: v("weather_code", 0), tempMax: v("temperature_2m_max", 0), tempMin: v("temperature_2m_min", 0), precipProb: v("precipitation_probability_max", 0) },
  });
  return { ok: true, source: "Open-Meteo", line, tomorrowLine, afterMidnightLine };
}

export async function fetchCmaWeather(opt, { fetchImpl = fetch } = {}) {
  const timeoutMs = Number(opt && opt.timeoutMs) || 4000;
  const name = String((opt && opt.name) || "").trim();
  if (!name) throw new Error("中央气象台兜底需要 weather.name");
  const auto = await getJson("https://weather.cma.cn/api/autocomplete?q=" + encodeURIComponent(name), timeoutMs, fetchImpl);
  const rows = auto && Array.isArray(auto.data) ? auto.data : [];
  const row = rows.find((r) => typeof r === "string" && r.includes(name)) || rows[0];
  if (!row) throw new Error("中央气象台没有匹配城市");
  const parts = String(row).split("|");
  const stationId = parts[0];
  const view = await getJson("https://weather.cma.cn/api/weather/view?stationid=" + encodeURIComponent(stationId), timeoutMs, fetchImpl);
  const data = view && view.data;
  const now = data && data.now;
  const days = data && Array.isArray(data.daily) ? data.daily : [];
  const day = days[0] || null;
  const next = days[1] || null;
  if (!now || numberOrNull(now.temperature) === null) throw new Error("中央气象台返回缺少当前天气");
  const place = (data.location && data.location.name) || name;
  const line = formatWeatherLine({
    name: place, source: "中央气象台",
    current: {
      temperature: numberOrNull(now.temperature), apparentTemperature: numberOrNull(now.feelst),
      weatherText: (day && (day.dayText || day.nightText)) || "",
      windSpeed: numberOrNull(now.windSpeed) === null ? null : Math.round(Number(now.windSpeed) * 3.6 * 10) / 10,
      windText: now.windDirection || "", humidity: numberOrNull(now.humidity),
    },
    daily: { tempMax: day ? numberOrNull(day.high) : null, tempMin: day ? numberOrNull(day.low) : null, precipProb: null },
  });
  if (!line) throw new Error("中央气象台没有可显示的天气数据");
  const tomorrowLine = next ? formatTomorrowWeatherLine({
    name: place, source: "中央气象台",
    daily: { weatherText: next.dayText || next.nightText || "", tempMax: numberOrNull(next.high), tempMin: numberOrNull(next.low), precipProb: null },
  }) : "";
  const afterMidnightLine = day ? formatTomorrowWeatherLine({
    name: place, source: "中央气象台", label: "明天",
    daily: { weatherText: day.dayText || day.nightText || "", tempMax: numberOrNull(day.high), tempMin: numberOrNull(day.low), precipProb: null },
  }) : "";
  return { ok: true, source: "中央气象台", line, tomorrowLine, afterMidnightLine };
}

export async function buildWeatherLine(opt, { fetchImpl = fetch } = {}) {
  const errors = [];
  try { return await fetchOpenMeteoWeather(opt, { fetchImpl }); } catch (err) { errors.push("Open-Meteo: " + String(err && err.message || err)); }
  if (String((opt && opt.name) || "").trim()) {
    try { return await fetchCmaWeather(opt, { fetchImpl }); } catch (err) { errors.push("中央气象台: " + String(err && err.message || err)); }
  }
  return { ok: false, line: "", source: "", error: errors.join("；") };
}
