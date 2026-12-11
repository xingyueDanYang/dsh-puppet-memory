// 2026-12-11：长条目召回头尾各 100 字（结论常在末尾）
const mod = await import(new URL("../index.js", import.meta.url).href);
const { clipHeadTail } = mod;
let pass = 0;
const fails = [];
const ok = (n, c, x = "") => (c ? (pass += 1) : fails.push(n + (x ? "（" + x + "）" : "")));

const short = "短句不截";
ok("短句原样", clipHeadTail(short) === short);

const head = "开".repeat(100);
const mid = "中".repeat(300);
const tail = "尾".repeat(100);
const out = clipHeadTail(head + mid + tail);
ok("保留开头 100", out.startsWith(head));
ok("保留结尾 100", out.endsWith(tail));
ok("中间被省略", out.includes("…") && out.length <= 202, String(out.length));
ok("结论在末尾能看见", out.includes("尾尾尾"));

const whitespace = "开头" + "\n\n" + "结尾";
ok("空白压成单空格", clipHeadTail(whitespace) === "开头 结尾", clipHeadTail(whitespace));

if (fails.length) { console.log("通过 " + pass + " 项，失败 " + fails.length + " 项"); for (const x of fails) console.log("  ✗ " + x); process.exit(1); }
console.log("通过 " + pass + " 项，失败 0 项");
console.log("全部通过");
