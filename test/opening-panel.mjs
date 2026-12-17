// 幕表面板开关（2026-11-24）：view 结构 + autoRecord=false 时自动登记判据返 false
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-opening-panel-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "deep", "deep/workbook", "array", "state", "config"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");
fs.writeFileSync(path.join(TMP, "deep", "opening-table.jsonl"), [
  JSON.stringify({ label: "生日", lunar: "09-16", repeat: "yearly" }),
  JSON.stringify({ label: "12/2 发布", date: "2026-12-02" }),
].join("\n") + "\n", "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const arc = await import(new URL("../opening-autorecord.js", import.meta.url).href);
const { openingAutoRecordView, readOpeningRows } = mod;
const { shouldAutoRecord } = arc;

let pass = 0;
const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? `（${extra}）` : "")); };

try {
  // 1) 默认（没写配置）→ 开、enabled、count 数对得上幕表行数
  const v1 = openingAutoRecordView();
  ok("view.ok 为 true", v1.ok === true, String(v1.ok));
  ok("默认 autoRecord=true", v1.autoRecord === true, String(v1.autoRecord));
  ok("默认 enabled=true", v1.enabled === true, String(v1.enabled));
  ok("count 等于幕表行数", v1.count === readOpeningRows().length, `${v1.count} vs ${readOpeningRows().length}`);
  ok("view 键为 ok/autoRecord/enabled/weatherEnabled/weatherName/count", Object.keys(v1).sort().join(",") === "autoRecord,count,enabled,ok,weatherEnabled,weatherName", Object.keys(v1).join(","));
  ok("默认 weatherEnabled=false", v1.weatherEnabled === false, String(v1.weatherEnabled));
  const vw = openingAutoRecordView({ weather: { enabled: true, name: "示例市" } });
  ok("weather.enabled 反映到 view", vw.weatherEnabled === true && vw.weatherName === "示例市", JSON.stringify({ enabled: vw.weatherEnabled, name: vw.weatherName }));

  // 2) 配置关掉 → view 反映 false
  const v2 = openingAutoRecordView({ opening: { autoRecord: false } });
  ok("配置关 → view.autoRecord=false", v2.autoRecord === false, String(v2.autoRecord));

  // 3) 自动登记判据跟着开关走（判据本身不动，只读配置）
  ok("autoRecord=false → shouldAutoRecord=false", shouldAutoRecord({ opening: { autoRecord: false } }) === false);
  ok("autoRecord=true → shouldAutoRecord=true", shouldAutoRecord({ opening: { autoRecord: true } }) === true);
  ok("缺配置 → 默认 true", shouldAutoRecord({}) === true);
  ok("opening 缺 autoRecord 字段 → 仍为 true", shouldAutoRecord({ opening: { enabled: true } }) === true);
  ok("opening.enabled=false → false", shouldAutoRecord({ opening: { enabled: false } }) === false);
} catch (err) {
  fails.push("异常：" + (err && err.message ? err.message : String(err)));
}

if (fails.length) {
  console.error("✗ opening-panel：" + pass + " 通过，" + fails.length + " 失败");
  for (const f of fails) console.error("  - " + f);
  process.exit(1);
}
console.log("✓ opening-panel：" + pass + " 项全部通过");
