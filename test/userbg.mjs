// 0.62（2026-12-08）：用户背景——展示段进上下文（≤1000 字），全文段一个字都不进
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-userbg-"));
fs.mkdirSync(path.join(TMP, "behavior"), { recursive: true });

const { readUserBackground, renderUserBackgroundBlock, userBgPathOf, USER_BG_DISPLAY_MAX } = await import(
  new URL("../lib/userbg.js", import.meta.url).href
);

let pass = 0;
const fails = [];
function ok(name, cond, extra = "") {
  if (cond) pass += 1;
  else fails.push(name + (extra ? `（${extra}）` : ""));
}

try {
  // ---- 1. 没有文件：不注入、不报错 ----
  const none = readUserBackground(TMP);
  ok("无文件不报错", none.ok === true && none.exists === false);
  ok("无文件不注入", renderUserBackgroundBlock(TMP) === "");
  ok("v1 路径 behavior/user-background.md", userBgPathOf(TMP).replace(/\\/g, "/").endsWith("/behavior/user-background.md"));

  // ---- 2. 有标记：只注入展示段 ----
  const file = path.join(TMP, "behavior", "user-background.md");
  fs.writeFileSync(
    file,
    [
      "# 丹阳",
      "<!-- 展示段 -->",
      "- 夜里干活，白天补觉",
      "- 讨厌被夸多了，先否认再认",
      "<!-- /展示段 -->",
      "<!-- 全文段 -->",
      "- 2019 年在某厂做后端，后来转产品",
      "- 母亲每年九月复查，别忘提醒",
      "<!-- /全文段 -->",
    ].join("\n"),
  );
  const got = readUserBackground(TMP);
  ok("展示段读到两行", got.display.includes("夜里干活") && got.display.includes("讨厌被夸"), got.display);
  ok("展示段不含全文段内容", !got.display.includes("某厂"), got.display);
  ok("全文段读到了", got.full.includes("某厂") && got.full.includes("复查"), got.full);
  ok("标记本身不进正文", !got.display.includes("<!--"), got.display);
  const block = renderUserBackgroundBlock(TMP);
  ok("注入块带标题", block.startsWith("【用户背景】"), block.split("\n")[0]);
  ok("注入块有展示段内容", block.includes("夜里干活"));
  ok("注入块没有全文段（关键红线）", !block.includes("某厂") && !block.includes("复查"), block);
  ok("注入块没有标记残留", !block.includes("<!--"));

  // ---- 3. 超 1000 字：截断并说明 ----
  fs.writeFileSync(
    file,
    ["<!-- 展示段 -->", "观".repeat(USER_BG_DISPLAY_MAX + 300), "<!-- /展示段 -->", "<!-- 全文段 -->", "素材", "<!-- /全文段 -->"].join("\n"),
  );
  const long = renderUserBackgroundBlock(TMP, { maxChars: USER_BG_DISPLAY_MAX });
  ok("超长时截断", long.includes("…"), String(long.length));
  ok("超长时标明原字数", /展示段 \d+ 字/.test(long), long.slice(0, 80));
  ok("截断后不超预算（含标题）", long.replace(/^【用户背景】[^\n]*\n/, "").length <= USER_BG_DISPLAY_MAX + 1, String(long.length));

  // ---- 3.5 标记后面带说明（2026-12-08 实测踩到：死板正则整篇匹配不上，全文段被当成展示段灌进去）----
  fs.writeFileSync(
    file,
    ["<!-- 展示段（≤1000 字，挂在自我卡那一轮注入） -->", "- 只有这行该进上下文", "<!-- /展示段 -->", "<!-- 全文段（不注入） -->", "- 这行一个字都不该进", "<!-- /全文段 -->"].join("\n"),
  );
  const noted = readUserBackground(TMP);
  ok("带说明的标记也能分段", noted.display.includes("只有这行") && !noted.display.includes("一个字都不该进"), noted.display);
  ok("带说明时 full 读得到", noted.full.includes("一个字都不该进"), noted.full);
  const notedBlock = renderUserBackgroundBlock(TMP);
  ok("带说明时注入块不含全文段", !notedBlock.includes("一个字都不该进"), notedBlock);

  // ---- 4. 没有标记：整篇当展示段（限量），不猜 ----
  fs.writeFileSync(file, "# 旧格式\n- 只有一段，没写标记");
  const legacy = readUserBackground(TMP);
  ok("无标记整篇当展示段", legacy.display.includes("只有一段") && legacy.full === "", legacy.display);
  ok("无标记也能注入", renderUserBackgroundBlock(TMP).includes("只有一段"));

  // ---- 5. v2 布局落 core/ ----
  const TMP2 = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-puppet-userbg-v2-"));
  fs.writeFileSync(path.join(TMP2, "config.json"), JSON.stringify({ layout: "v2" }));
  const p2 = userBgPathOf(TMP2).replace(/\\/g, "/");
  ok("v2 落 core/user-background.md", p2.endsWith("/core/user-background.md"), p2);
} catch (err) {
  fails.push("抛异常：" + (err && err.message ? err.message : String(err)));
}

console.log(`userbg: ${pass} 通过 / ${fails.length} 失败`);
for (const f of fails) console.log("  ✗ " + f);
process.exit(fails.length ? 1 : 0);
