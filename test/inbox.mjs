// 2026-12-05：附件收件箱——用户发来的图先落盘，别等讨论完就没了
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-inbox-"));
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-inbox-home-"));
process.env.DSH_MEMORY_DIR = TMP;
process.env.DSH_HOME = HOME;
for (const d of ["behavior", "deep", "array", "state", "assets"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
fs.writeFileSync(path.join(TMP, "config.json"), JSON.stringify({ enabled: true }), "utf8");

// 造一张真 PNG 头，让 sniffAssetExt 认得出
const SHA = "a".repeat(32) + "b".repeat(32);
const objDir = path.join(HOME, "attachments", "v1", "objects", SHA.slice(0, 2));
fs.mkdirSync(objDir, { recursive: true });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(24)]);
fs.writeFileSync(path.join(objDir, SHA), PNG);

const mod = await import(new URL("../index.js", import.meta.url).href);
const { archiveAttachments } = mod;
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

try {
  const text = `Image "a.png" (sha256:${SHA}); request preview 790x927px.`;
  const r1 = archiveAttachments(text, { session: "s1" });
  ok("抓到并存入 1 个", r1.added.length === 1, JSON.stringify(r1.added.map((x) => x.file)));
  const row = r1.added[0] || {};
  ok("按魔数认成 image/png", row.type === "image" && /\.png$/.test(String(row.file)), String(row.file));
  ok("文件真的落到 assets/inbox 下", fs.existsSync(path.join(TMP, String(row.file))), String(row.file));

  const r2 = archiveAttachments(text, { session: "s1" });
  ok("同一张图不重复存", r2.added.length === 0 && r2.skipped === 1, JSON.stringify(r2));

  const r3 = archiveAttachments("sha256:" + "c".repeat(64) + "", {});
  ok("宿主没有的 sha 直接跳过", r3.added.length === 0 && r3.skipped === 0, JSON.stringify(r3));

  const r4 = archiveAttachments("没有附件的普通消息", {});
  ok("普通消息不报错也不写", r4.added.length === 0 && r4.errors.length === 0);

  const idx = fs.readFileSync(path.join(TMP, "assets", "inbox", "index.jsonl"), "utf8").trim().split("\n");
  ok("索引只有一行", idx.length === 1, String(idx.length));
} catch (e) { fails.push("异常：" + (e && e.message)); }
fs.rmSync(TMP, { recursive: true, force: true });
fs.rmSync(HOME, { recursive: true, force: true });
console.log(`通过 ${pass} 项，失败 ${fails.length} 项`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
console.log("全部通过");