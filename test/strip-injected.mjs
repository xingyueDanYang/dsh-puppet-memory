// 2027-01-01：取词器/提词器删除后，它里面被通用逻辑用到的 stripInjected 拆到 lib/strip-injected.js，这里给它留回归测试。
import { stripInjected } from "../lib/strip-injected.js";
let pass = 0;
const fails = [];
const ok = (n, c, e = "") => (c ? (pass += 1) : fails.push(n + (e ? `（${e}）` : "")));
ok("剥 system-reminder + puppet 块只留他说的话", stripInjected("<system-reminder>a</system-reminder>\n<puppet_cue>x</puppet_cue>他在吗") === "他在吗");
ok("整条中文抬头注入 → 空", stripInjected("【记忆·取回】abc") === "");
ok("工具目录不算他说的话", stripInjected("hi <available_tools>tools</available_tools> there") === "hi there");
ok("截断到一半的块尾巴也去掉", stripInjected("前文 <system-reminder>未闭合 abc") === "前文");
ok("普通文字只收空格", stripInjected("  plain   text ") === "plain text");
if (fails.length) { console.log(`✗ strip-injected：${pass} 通过，${fails.length} 失败`); for (const f of fails) console.log("  - " + f); process.exit(1); }
console.log(`✓ strip-injected：${pass} 项全部通过`);
