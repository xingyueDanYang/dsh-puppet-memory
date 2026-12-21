// opening-panel（2026-12-21）：幕表「自动登记」已删，面板只剩天气开关读数。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-opening-panel-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state", "config"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { openingPanelView, defaultConfig } = mod;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

try {
  const v1 = openingPanelView();
  ok("view.ok 为 true", v1.ok === true, String(v1.ok));
  ok("默认 weatherEnabled=false", v1.weatherEnabled === false, String(v1.weatherEnabled));
  ok("view 只剩 ok/weatherEnabled/weatherName", Object.keys(v1).sort().join(",") === "ok,weatherEnabled,weatherName", Object.keys(v1).join(","));
  const vw = openingPanelView({ weather: { enabled: true, name: "示例市" } });
  ok("weather.enabled 反映到 view", vw.weatherEnabled === true && vw.weatherName === "示例市", JSON.stringify({ enabled: vw.weatherEnabled, name: vw.weatherName }));
  const op = defaultConfig().opening;
  ok("默认配置没有 autoRecord", !("autoRecord" in op), JSON.stringify(op));
  ok("默认配置没有 blockPatterns", !("blockPatterns" in op), JSON.stringify(op));
  ok("旧自动登记导出已删", mod.openingAutoRecordView === undefined && mod.updateOpeningAutoRecord === undefined && mod.openingLimitsOf === undefined);
  const before = mod.readOpeningRows().length;
  mod.writeMemory({ layer: "note", text: "明天上午九点去医院复查血糖" });
  ok("写记忆不再自动进开幕表", mod.readOpeningRows().length === before, `${before} → ${mod.readOpeningRows().length}`);
} catch (err) {
  fails.push("异常：" + (err && err.stack ? err.stack : String(err)));
}

if (fails.length) {
  console.error("✗ opening-panel：" + pass + " 通过，" + fails.length + " 失败");
  for (const f of fails) console.error("  - " + f);
  process.exit(1);
}
console.log("✓ opening-panel：" + pass + " 项全部通过");
