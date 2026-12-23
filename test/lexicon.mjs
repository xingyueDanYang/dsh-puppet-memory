import assert from "node:assert/strict";
import { foldText, expandVariants, expandQueryText, parseLexiconLines, mergeGroups, SEED_GROUPS } from "../lib/lexicon.js";

let n = 0;
const ok = (name, cond, extra = "") => { n++; if (!cond) { console.error("✗ " + name, extra); process.exitCode = 1; } else console.log("✓ " + name); };

// 写法表现在按文件放（deep/lexicon/*.jsonl），代码里不塞词；这里用 fixture 当表
const G = [
  ["木偶记忆", "木偶", "dsh-puppet-memory"],
  ["大肥鱼", "鲸鱼娘", "胖头鱼"],
  ["Ornn", "奥恩"],
];

ok("代码里不带词", Array.isArray(SEED_GROUPS) && SEED_GROUPS.length === 0, JSON.stringify(SEED_GROUPS));

// 词形
ok("全角转半角", foldText("Ｏｒｎｎ") === "ornn", foldText("Ｏｒｎｎ"));
ok("大小写归一", foldText("OrNn") === "ornn");
ok("繁体转简体", foldText("記憶") === "记忆", foldText("記憶"));
ok("繁体长句", foldText("靈樞的記憶") === "灵枢的记忆", foldText("靈樞的記憶"));
ok("干净（两字词不靠整词表）", foldText("乾淨") === "干净", foldText("乾淨"));
ok("全角标点归一（NFKC）", foldText("a，b") === "a,b", foldText("a，b"));

// 写法扩展
const v1 = expandVariants("奥恩那个题库", G);
ok("中文别名命中英文", v1.includes("ornn"), JSON.stringify(v1));
ok("原写法不重复给出", !v1.includes("奥恩"), JSON.stringify(v1));
const v2 = expandVariants("dsh-puppet-memory 的注入", G);
ok("仓库名命中中文", v2.includes("木偶记忆"), JSON.stringify(v2));
ok("无关句不扩展", expandVariants("今天天气不错", G).length === 0);
ok("胖头鱼扩展到大肥鱼", expandQueryText("胖头鱼", G).includes("大肥鱼"));

// 表解析
const extra = parseLexiconLines([
  JSON.stringify({ variants: ["星露谷", "星露谷物语"] }),
  "坏行 {",
  JSON.stringify({ variants: ["只有一个"] }),
]);
ok("解析自定义组", extra.length === 1 && extra[0].length === 2, JSON.stringify(extra));
ok("合并去重", mergeGroups(G, extra).length === G.length + 1);
ok("同词不重复加组", mergeGroups(G, [["木偶"]]).length === G.length);
// 两个文件写了同一件事：并成一组，后一组的独有写法不能丢（小狐狸 2026-12-08 审出）
const union = mergeGroups([], [["大肥鱼", "鲸鱼娘"], ["大肥鱼", "胖头鱼"]]);
ok("跨文件同组并成一组合并", union.length === 1 && ["大肥鱼", "鲸鱼娘", "胖头鱼"].every((w) => union[0].includes(w)), JSON.stringify(union));
ok("同组多写法不重复", (() => { const v = expandVariants("木偶记忆和 dsh-puppet-memory", G); return new Set(v).size === v.length; })());

console.log(n + " 项");
