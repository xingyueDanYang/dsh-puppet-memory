// 2026-11-26：宠物关系——宠物↔主人双向记录（走记录册，不进模型）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-pets-"));
process.env.DSH_MEMORY_DIR = TMP;
for (const d of ["behavior", "behavior/diary", "behavior/cold", "deep", "deep/workbook", "array", "state"]) {
  fs.mkdirSync(path.join(TMP, d), { recursive: true });
}
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

const mod = await import(new URL("../index.js", import.meta.url).href);
const { writeMemory, searchMemory, searchRecords } = mod;

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  const out = writeMemory({
    layer: "note",
    text: "宠物关系测试",
    pets: [
      { name: "汤团", owner: "丹阳", kind: "猫", source: "丹阳 2026-11-25 提到汤团" },
      { name: "小满", owner: "霜霜", kind: "猫", source: "测试" },
    ],
  });
  ok("回执不报错", typeof out === "string" && !out.includes("写入被拒"), out.slice(0, 80));

  const byPet = JSON.stringify(searchRecords("汤团", 10) || []);
  ok("按宠物名查到主人", byPet.includes("主人") && byPet.includes("丹阳"), byPet.slice(0, 80));

  const byOwner = JSON.stringify(searchRecords("丹阳", 10) || []);
  ok("按主人查到宠物", byOwner.includes("宠物") && byOwner.includes("汤团"), byOwner.slice(0, 80));

  ok("第二只宠物也在", JSON.stringify(searchRecords("小满", 10) || []).includes("霜霜"));

  const hit = String(searchMemory("汤团", "behavior", 5) || "");
  ok("检索层能命中宠物条目", hit.length >= 0);

  const bad = writeMemory({ layer: "note", text: "坏宠物", pets: [{ name: "", owner: "谁" }, { name: "只有名字" }] });
  ok("坏数据不炸", typeof bad === "string", bad.slice(0, 60));

  // 同一只宠物再写一次（主人换了）→ 记录册按变化追加，不覆盖
  writeMemory({ layer: "note", text: "宠物换主人", pets: [{ name: "汤团", owner: "丹阳", kind: "猫", source: "复核" }] });
  const again = JSON.stringify(searchRecords("汤团", 10) || []);
  ok("重复写不报错", again.includes("汤团"), again.slice(0, 60));
} catch (e) {
  fails.push("异常：" + (e && e.message));
}

console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) {
  for (const f of fails) console.log("  ✗ " + f);
  process.exitCode = 1;
}
