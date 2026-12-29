// 2026-12-29：图片比对（image-match.js）单测——假 hashImpl，不碰 Pillow / 不碰真实记忆。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-image-match-"));
for (const d of ["assets", "behavior"]) fs.mkdirSync(path.join(TMP, d), { recursive: true });
const J = (o) => JSON.stringify(o);
const shaA = "a".repeat(64), shaB = "b".repeat(64), shaC = "c".repeat(64), shaD = "d".repeat(64);
const A = "鲸鱼娘-三视图-形象基准-aaaa.jpg", B = "苹果派插画-bbbb.jpg", C = "无关图-cccc.jpg", D = "香蕉图-dddd.jpg";
fs.writeFileSync(path.join(TMP, "assets", "index.json"), J({ version: 2, images: {
  [A]: { name: A, sha256: shaA, bytes: 111 }, [B]: { name: B, sha256: shaB, bytes: 222 },
  [C]: { name: C, sha256: shaC, bytes: 333 }, [D]: { name: D, sha256: shaD, bytes: 444 } } }), "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "notes.jsonl"), [
  { kind: "note", hash: "n0a0a0a0a0a0a0a0", text: "鲸鱼娘的三视图：正面、侧面、背面，作为形象最高基准。", images: [{ ref: "assets/" + A, name: A }] },
  { kind: "note", hash: "n0b0b0b0b0b0b0b0", text: "苹果派插画：蓝发女仆端着苹果派。", images: [{ ref: "assets/" + B, name: B }] },
].map(J).join("\n") + "\n", "utf8");
fs.writeFileSync(path.join(TMP, "behavior", "sources.jsonl"), [
  { kind: "source", asset: A, author: "ZipZipPipe", platform: "pixiv", url: "https://www.pixiv.net/artworks/148186519", type: "image" },
].map(J).join("\n") + "\n", "utf8");

const sm = await import("../image-match.js");
let pass = 0; const fails = [];
const ok = (name, cond, extra = "") => { if (cond) pass += 1; else fails.push(name + (extra ? "（" + extra + "）" : "")); };

const cat = sm.buildImageCatalog(TMP);
ok("catalog：4 张资产，bySha 4 张", cat.count === 4 && cat.bySha.size === 4, String(cat.count));
ok("catalog：笔记按 images ref 挂到资产，出处按 asset 挂上", cat.assets.get(A).notes.length === 1 && cat.assets.get(A).sources.length === 1 && cat.assets.get(A).sources[0].author === "ZipZipPipe");
ok("hammingHex：1 位差 = 1，全反 = 64", sm.hammingHex("0000000000000000", "0000000000000001") === 1 && sm.hammingHex("0000000000000000", "ffffffffffffffff") === 64);

// 假 hashImpl：按文件名的尾段识别资产；incoming 文件名里带 dims/dhash
const assetRows = {
  [A]: { ok: true, width: 1000, height: 1000, dhash: "ffffffffffffffff" },
  [B]: { ok: true, width: 1530, height: 2741, dhash: "0000000000000001" },
  [C]: { ok: true, width: 1530, height: 2741, dhash: "ffffffffffffffff" },
  [D]: { ok: true, width: 1000, height: 1000, dhash: "0000000000000000" },
};
let hashCalls = 0;
const hashImpl = async (paths) => { hashCalls += 1; return paths.map((p) => {
  const base = String(p).split(/[\\/]/).pop();
  if (base === A) return { ...assetRows[A], path: p };
  if (base === B) return { ...assetRows[B], path: p };
  if (base === C) return { ...assetRows[C], path: p };
  if (base === D) return { ...assetRows[D], path: p };
  const m = /incoming-(\d+)x(\d+)-([0-9a-f]{16})\.jpg/.exec(base);
  if (m) return { ok: true, path: p, width: Number(m[1]), height: Number(m[2]), dhash: m[3] };
  return { ok: false, path: p, error: "unknown" };
}); };
const cfg = { enabled: true };
const img = (sha, name) => ({ attachmentId: "sha256:" + sha, path: "/tmp/" + name });

// 1) sha256 完全命中：不调 hash、带说明与出处
hashCalls = 0;
const r1 = await sm.matchIncomingImages({ memDir: TMP, images: [img(shaA, A)], cfg, hashImpl });
ok("sha 命中：出块、同一份文件、资产名", Boolean(r1 && r1.text && r1.text.includes("同一份文件（sha256 命中）") && r1.text.includes(A)), String(r1 && r1.text).slice(0, 160));
ok("sha 命中：带出关联笔记正文 + 8 位 hash + 出处", r1.text.includes("鲸鱼娘的三视图") && r1.text.includes("#n0a0a0a") && r1.text.includes("ZipZipPipe") && r1.text.includes("pixiv"), r1.text.slice(0, 300));
ok("sha 命中：不调 hashImpl", hashCalls === 0, "calls=" + hashCalls);

// 2) sha 不在，但同宽高 + dHash 差 1 → 画面指纹相近，取 B
const r2 = await sm.matchIncomingImages({ memDir: TMP, images: [img("e".repeat(64), "incoming-1530x2741-0000000000000000.jpg")], cfg, hashImpl });
ok("dHash 命中：画面指纹相近（差 1/64）→ B", Boolean(r2 && r2.text.includes("画面指纹相近") && r2.text.includes("差 1/64") && r2.text.includes(B)), String(r2 && r2.text).slice(0, 260));
ok("dHash 命中：只带最像的 B（不混 C），带 B 的说明", r2.text.includes("苹果派插画") && !r2.text.includes(C), r2.text.slice(0, 300));
ok("dHash 命中：写明只是相近、不是哈希证明", r2.text.includes("不是哈希证明") && r2.text.includes("先核对"));

// 3) 同宽高但都不像 → 没找到，写最近差多少
const r3 = await sm.matchIncomingImages({ memDir: TMP, images: [img("f".repeat(64), "incoming-1530x2741-0f0f0f0f0f0f0f0f.jpg")], cfg, hashImpl });
ok("dHash 不过线：没找到相同的，不出「画面指纹相近」", Boolean(r3 && r3.text.includes("没找到相同的") && !r3.text.includes("画面指纹相近") && r3.text.includes("候选 2 张") && r3.text.includes("不算同一张")), String(r3 && r3.text).slice(0, 260));
ok("dHash 不过线：提示别硬认", r3.text.includes("别硬认"));

// 4) 没有同宽高候选 → 没找到（候选 0 张）
const r4 = await sm.matchIncomingImages({ memDir: TMP, images: [img("1".repeat(64), "incoming-123x456-0000000000000000.jpg")], cfg, hashImpl });
ok("无同宽高候选：没找到（候选 0 张）", Boolean(r4 && r4.text.includes("没找到相同的") && r4.text.includes("候选 0 张")), String(r4 && r4.text).slice(0, 200));

// 5) 阈值可调：maxHamming=0 时差 1 位就不过
const r5 = await sm.matchIncomingImages({ memDir: TMP, images: [img("e".repeat(64), "incoming-1530x2741-0000000000000000.jpg")], cfg: { enabled: true, maxHamming: 0 }, hashImpl });
ok("maxHamming=0：差 1 位不算命中", r5 && r5.text.includes("没找到相同的") && !r5.text.includes("画面指纹相近"));

// 6) 关掉开关 → null
ok("enabled=false → null", (await sm.matchIncomingImages({ memDir: TMP, images: [img(shaA, A)], cfg: { enabled: false }, hashImpl })) === null);

// 7) 多图：第 1 张 sha 命中，第 2 张 dHash 命中
const r7 = await sm.matchIncomingImages({ memDir: TMP, images: [img(shaA, A), img("e".repeat(64), "incoming-1530x2741-0000000000000000.jpg")], cfg, hashImpl });
ok("两张图分别出结果（第 1 张 sha、第 2 张 dHash）", r7.text.includes("第 1 张：同一份文件") && r7.text.includes("第 2 张：画面指纹相近") && r7.text.includes(B), r7.text.slice(0, 260));

// 8) 字数上限：整块被截断
const r8 = await sm.matchIncomingImages({ memDir: TMP, images: [img(shaA, A)], cfg: { enabled: true, maxBlockChars: 60 }, hashImpl });
ok("maxBlockChars：整块截到上限 + …", r8.text.length === 61 && r8.text.endsWith("…"), String(r8.text.length));

// 9) 读不出来的图 → 说明没比，不崩
const r9 = await sm.matchIncomingImages({ memDir: TMP, images: [{ attachmentId: "sha256:" + "9".repeat(64), path: "/tmp/unknown.bin" }], cfg, hashImpl });
ok("读不出来的图：写「图片读不出来，没比」", Boolean(r9 && r9.text && r9.text.includes("图片读不出来，没比")), String(r9 && r9.text).slice(0, 180));

// 10) 带图说明也在 relations / sayings 里：sayings 的 meaning 文本要能被挂到资产说明
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
fs.writeFileSync(path.join(TMP, "deep", "sayings.jsonl"), J({ kind: "saying", hash: "s0c0c0c0c0c0c0c0", keyword: "测试说法", meaning: "两代形象说明：V4pro 是日系插画版。", images: [{ ref: "assets/" + B, name: B }] }) + "\n", "utf8");
const cat2 = sm.buildImageCatalog(TMP);
ok("catalog：deep/sayings.jsonl 的带图说明（meaning）也挂到资产", cat2.assets.get(B).notes.some((n) => n.text.includes("V4pro 是日系插画版")) && cat2.assets.get(B).notes.length >= 2, JSON.stringify(cat2.assets.get(B).notes.map((n) => n.text.slice(0, 20))));

if (fails.length) { console.error("✗ image-match：" + pass + " 通过，" + fails.length + " 失败"); for (const f of fails) console.error("  - " + f); process.exit(1); }
console.log("✓ image-match：" + pass + " 项全部通过");
fs.rmSync(TMP, { recursive: true, force: true });
