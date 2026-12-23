// 2026-12-06：书签标废层——废除的条目不许和正常的混在一起
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-lorevoid-"));
fs.mkdirSync(path.join(TMP, "deep"), { recursive: true });
const { createLorebook } = await import(new URL("../lib/lorebook.js", import.meta.url).href);
const lb = createLorebook({ dir: TMP });
let pass = 0; const fails = [];
const ok = (n, c, e = "") => { if (c) pass += 1; else fails.push(n + (e ? `（${e}）` : "")); };

const a = lb.add({ name: "压缩后自检", keywords: "压缩,自检", content: "R-15 已废除" });
const b = lb.add({ name: "发布台账", keywords: "发布,发版", content: "每发一次记一次" });
ok("两条都加进去了", a.ok && b.ok);

const r = lb.update({ id: a.row.id, voided: true, voidReason: "R-15 已于 2026-12-05 废除" });
ok("标废成功", r.ok && r.row.voided === true, JSON.stringify(r.row?.voided));
ok("标废自动停用", r.row.enabled === false);
ok("留下理由与日期", Boolean(r.row.voidReason) && Boolean(r.row.voidedAt));

const normal = lb.list();
ok("常规列表里没有它", !normal.some((x) => x.name === "压缩后自检"));
ok("常规列表里还有正常的", normal.some((x) => x.name === "发布台账"));
const withDisabled = lb.list({ includeDisabled: true });
ok("只开 includeDisabled 也不出", !withDisabled.some((x) => x.name === "压缩后自检"));
const withVoided = lb.list({ includeVoided: true });
ok("includeVoided 才看得到", withVoided.some((x) => x.name === "压缩后自检"));

ok("注入不命中（关键词命中也不给）", lb.pick("压缩 自检").every((h) => h.r.name !== "压缩后自检"));
ok("占名额不计它", lb.counts().active === 1, String(lb.counts().active));
ok("同名可以重新加（旧的是废的）", lb.add({ name: "压缩后自检", keywords: "压缩", content: "新的一条" }).ok === true);
ok("撤销标废后回到常规列表", (() => { lb.update({ id: a.row.id, voided: false }); return lb.list().some((x) => x.name === "压缩后自检"); })());

if (fails.length) { console.log(`✗ ${fails.length} 项未过：\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`✓ 书签标废 ${pass} 项全过`);