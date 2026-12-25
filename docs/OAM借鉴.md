# OAM 借鉴（2026-12-25）

读的是 rocke2020/open-agent-memory（不装）。蒸馏稿在 scratch/oam/DISTILL.md（工作目录下）；这里只记落进木偶记忆的。

## 落了的三条

### 1) 词法位置权重（fts_rank_weights）
- `lexicalFieldTextsOf(entry)`：title=keyword/name/title/aliases；head=brief/summary/what。
- `fieldBonusOf(doc, qTokens, index)`：命中 title 的词按 idf 加 1.0 倍、head 加 0.4 倍；body 仍是原 BM25。
- 加在 `bm25ScoreOf` 之后，不改原 BM25 的分数。没有这些字段的 diary/dialogue 没影响。
- 只改 `searchMemory` 的候选排序；tag / cue / 扩展词照旧。

### 2) 来源门控（partial_match_gate=user_fact_exchange）
- 只在 `layer=all` 的 search 里生效（显式 layer=dialogue 直查不过门）。
- 对话（kind=dialogue/turn 且同时有 user、assistant 两个字符串字段）若只命中 assistant 那一侧：
  - 同一轮 user 侧也命中 → 留；
  - 或本次 search 有一个非对话层（user/relation/saying/note/experience…）命中 → 留；
  - 都不满足 → 不列，返回里注「来源门控挡了 N 条」。
- 只有 text 字段的老 turn 不在此列（它没有 assistant 侧）。

### 3) 三档预算（recall.level）
- `config.recall.level`：`fast` / `normal` / `deep`，默认 `normal` = 与之前完全一样。
- 在本来的 `minStrong` / `maxLines` 上再偏：fast：门槛 +1、条数 -1；deep：门槛 -1、条数 +2（封顶 6）。
- `memory_admin action=recall level=deep|normal|fast`（也可仍用 minStrong/maxLines）。
- `recallView()` 带 level；面板未加下拉（仍可通过 admin/配置文件改）。
- 这档只管「顺手取回」的阈值和条数，不是 8k/12k/16k 的上下文预算。

## 没动的
- **第2条 fact_source_bodies=required**：丹阳 12-24 已划掉——原文不删但不默认带；不学。
- **第5条 学习资格**：我们现在没有「自动从对话/摘要抽事实并自动回写记忆」的管道（memory_facts 只是候选，要人 accept），所以没有能拦的自动学习入口，这次不动。
- **第6条 引用编号≠ID**：本来就满足——结果行带 `#hash`、文件:行号，要点速览的序号只是引用号。

## 验证
- `node test/oam-lessons.mjs`：10 项（字段加权排序 / 来源门控三态 / level 三档 / view）。
- 全量 `node tools/test-all.mjs`：166/166。

## 没验证的
- 未用真实全库 8428+ 条测「字段加权后排序质量」；只用测试里的双条目验证。
- 来源门控是否会在真实聊天误杀「只记得助手说过什么」的搜法——要观察。可显式 layer=dialogue 直查。
