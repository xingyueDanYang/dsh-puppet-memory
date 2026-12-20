# 版本历史

- **0.73.4（2026-12-19，本地实验，未发布）**：**「最近消息」不再拿日记里的提及充数（丹阳更正口径）**。最近消息只记「和本人在聊天软件 / 其他平台上的直接互动」；插件目前没有外部聊天记录来源，所以 `profile.recentMessages` 留空数组（UI 显示 —）。`lastMention`（最近提到）照旧扫日记 turn 原文按主名+别名取最新一条（只取 1 条够了）。browse 28/28。 另加 **人物触发冷却**：同一个人 6 小时内只弹一次【关系提示】，`cfg.relationCue.cooldownHours` 可调（0=不冷却）；状态写 `state/relation-cue-cooldown.json`，只在实际注入时落盘；relation-cue 16/16。
- **0.73.3（2026-12-19，正式版）**：**修人物卡标题变成 `[object Object]`**。0.72.0 改标题时括号写错：`h(div, props, 名字) + 日期` 先把 React 元素和字符串相加，人物卡标题与日期整串成了对象串。修成 `h(div, props, 名字 + 日期 + 旧书标记)`；其它字段显示不变。browse 加静态回归（28 项），全量 151/151。
- **0.73.2（2026-12-19，正式版）**：**文档合并（不碰运行代码）**。根目录六本 → `docs/` 三本：`手册.md`=全功能说明+前辈经验；`维护与抢修.md`=维护与发版+维护清单+抢修卡；`验收台账.md`=B测待办+A测修补目录。新增 `docs/README.md` 索引；README、package files、tools/tables、preflight 引用同步。README「现在有什么」标注：0.69 经验卡只写 1 条没实际用上、0.70 视觉触发已关（本机 enabled=false）。
- **0.73.1（2026-12-19，本机实验，未发布）**：**补 0.72.6 的 resumedPlan 仍是按轮重算的 bug**。`const resumedPlan = !cardPlan.has(...)` 第一轮 true，之后 cardPlan 已 set，下一轮又 false → phaseTurn=2 时 secondTurn 再把「我的经历」发了一次（「小狐狸检查出来的修了吧」那条的 prompt 真出现）。把 resumed 存进 plan（`plan.resumed`），后续轮次持续为 true；`resumedPlan = plan.resumed === true`。全量 151/151。
- **0.73.0（2026-12-19，本机实验，未发布）**：**按小狐狸复审修 P1/P2/P3**。①P1-1：relation 更新时从 old 带回 personCard/noCue/noCueReason/appearance/cardName/detail/person/ledger → 改雪风文不再丢 noCue；②P1-2：撤 guide top8 候选（会漏最新、guide 不自动重建），改 `buildMentionScanContext` 一次读全部 diary turn 倒序扫，一次 ctx 共用；实测 14 人 83ms（旧 guide 165ms）；③P2-1：读 assistantFull/userFull 再 fallback；④P2-2：带回 oldBook/oldBookAt/oldBookUntil；⑤P2-3：who 改通用「我 / 用户」；⑥P3-1/2：buildRelationCue 加 Intl.Segmenter 词边界 + 大小写不敏感（Seedance/ChatGPT/千千万万不再误触发，qwen/claude/moss 可触发），P3-4 随 guide 撤掉而消失。新 test/personcard-0730.mjs 7项；relation-cue 11项；全量 151/151。
- **0.72.6（2026-12-19，本机实验，未发布）**：**0.72.4/0.72.5 还漏的那一半**。热载发生在压缩后的 `phaseTurn=1` 同一轮（isNew=false）：`lastCardsTurn`/`lastSelfTurn` 也是内存表、已归零 → `fullTurn` 又为真 → 13:07/13:08 两次直接又发了三卡+我的经历。修：`resumedPlan && !isNewUserTurn && phaseTurn>0` 时把 `lastCardsTurn`、`lastSelfTurn` 补记为当前 phase（同轮已发）。这是 sameTurnDone 守卫续接。全量150/150。
- **0.72.5（2026-12-19，本机实验，未发布）**：**补 0.72.4 漏的一半**。0.72.4 只给 `secondTurn` 加了 resumedPlan 门，但热载恰在 phaseTurn=1 时：`plan.turn` 续成1 → `justStarted` 仍为 true → 又把「首轮三卡」发了一次（本轮真的发生/看到）。0.72.5 把 `justStarted` 也改成 `plan.turn===1 && !resumedPlan`。全量150/150。
- **0.72.4（2026-12-19，本机实验，未发布）**：**修「人设/我的经历循环注入」**。根因：① `cardPlan.turn` 只在内存，热载后从0开始 → 被当作会话首轮（三卡全量）→ 下一轮被当作第2轮（我的经历）→ `lastRawCardHashes`/`lastSelfHash` 也丢，重置；② 自动压缩 phaseTurn=0→1 会设计性地重发一轮全量。修：热载/重启后 `plan.turn` 从持久 `phaseTurn` 续上（不再从0重数）；`resumedPlan` 时不走「第2轮」self 分支（否则当前 phase=1 热载后下一轮仍会补我的经历）。
  诊断证据：diag 12:49Z self=1508；12:51Z rules+core+state=1642（phaseTurn20 但 plan.turn1）；12:55Z self 再发；13:04Z 压缩后 phaseTurn1 再全量3787（=设计，每个压缩周期一次）。注：`persona=19` 是每轮都发的 personaHint 一行（100/100+鼓励词），不是完整人设全文；personaRestMessage null。
  全量150/150。
- **0.72.3（2026-12-19，本机实验，未发布）**：**0.72.1/0.72.2 复核修的 2 件事**。① `personCardTerms` 的括注拆分把「二创角色」当成了大肥鱼的触发词（说“二创角色”也出关系提示）——过滤描述性括注（二创角色/拟人/作者的角色）；主名和别名仍照旧。② social.js 还留着「person list 默认 50」的旧说明，与实际不传 limit 返回全部不一致 → 改为不传=全部。另核查：雪风 noCue 生效、其他 13 人触发、related 7 条(露米5/千问2)非空、modified7 张、people14 无截断、oldbook172/voided0。relation-cue9/9，browse27/27，全量150/150。
- **0.72.2（2026-12-19，本机实验，未发布）**：**雪风人物卡关闭触发**。两个雪风：DSH 值班本名（雪风／雪风大人，我）vs 碧蓝航线雪风（台词/设定来源）。给人物「雪风」行标 `noCue:true`，`relationCuePersons` 跳过 noCue：`buildRelationCue("雪风大人在吗")=""`，小狐狸/克劳德仍正常；人物卡仍在（people14），只是不触发。relation-cue 7/7；browse27/27；全量150/150。备份 snapshot-20261219124553。
- **0.72.1（2026-12-19，本机实验，未发布）**：**人物卡补 9 相关 / 10 修改 + 提速 + 无上限**。①「相关」= profile.related，链接同 subject 的「联系」wiki 档案（id/title/hash/ts）；详情仍并入 details。②「修改」= profile.modified {at,hash}：有上一版 hash 的 7 张主档已从改前备份回填；以后 relation 内容 hash 变了自动记 old hash + ts。③最近提到/最近消息改「guide 候选 → diary 原文确认 → 必要时全量兜底」，guide keywords 大小写不敏感；14 人 197→158ms，guid 一次读。④触发 relationCuePersons 改成只认 personCard:true 的主名+别名（不再拿 tags 子条/meaning 全文），14 张都触发；老 relation-cue 测试更新。⑤ 取消人物数量上限：browsePeopleItems 不再按 limit 截断；memory_social kind=person list 不传 limit=全部。browse27/27，relation-cue6/6，全量150/150。
- **0.72.0（2026-12-19，本机实验，未发布）**：**人物卡 8 字段**。`browseItems("people")` 的每条 `profile`：name（通用名，括号前缀）、relation（从 meaning 提 `亲疏：`，直连雪风不冠名）、intro（meaning）、lastMention（日记 turn 原文里最近一条含人名/别名的片段，**插件抽**）、appearance、details（person linked 子条 + subject 匹配的 wiki）、recentMessages（最近 3 条 mention，带 ts/who/text/hash）、aliases。前端人物卡把字段分行显示（`white-space:pre-wrap`）、标题用 profile.name，别名不显示（仅触发）。日记扫描从新到旧，最多3条，215ms/14人。另记：`小狐狸-详细内容（二创圈叫法）` 丹阳 2026-12-19 口述（未核）hash cebaa3d3be5dec25。browse 27/27；全量 150/150。
- **0.71.9（2026-12-19，本机实验，未发布）**：**旧书覆盖全部被删记忆**。原来 0.71.8 旧书只收 64 条无主人公；余下 108 条（relations62 / notes35 / wiki1 / sayings1 / memo9）也标 `oldBook`，到期同为 2027-03-19。`browseOldBookItems`/`sweepOldBook` 扩到全部 BROWSE_TYPES 层。以后每次 `void`/browseVoid/voidRecord 都自动盖 `oldBookAt/oldBookUntil`（90天）；unvoid 各路径均清字段。UI：去掉已屏蔽按钮（现在全在旧书；已屏蔽 0）；屏蔽提示改「进旧书，3个月可找回」。实测旧书172，已屏蔽0。oldbook 测试 10/10；全量150/150。
- **0.71.8（2026-12-19，本机实验，未发布）**：① tab 改名：关系→**人物**、认识页→**联系**（只改 label/id 不变）。② 新「**旧书**」tab：把 64 条无主人公清理出来的标废关系（原 void reason=认识页主人公分类）放进旧书，`oldBookUntil` 到期 2027-03-19（90天）。`browseItems("oldbook")` 只列 `voided && oldBookUntil`；普通「已屏蔽」排除旧书，计数 172→已屏蔽108 + 旧书64。③ 到期自动删：`sweepOldBook()` 在 pre-step 与打开旧书时跑，删除已过期且仍 void 的旧书行。④ 「找回」= 原 browseRestore；unvoid 时清 oldBookAt/oldBookUntil，防再删。新 `test/oldbook-0719.mjs` 8 项；全量 150/150。
- **2026-12-19 认识页按主人公清理（数据，0.71.7 之后）**：两个子代理把 87 条认识页（80 条关系 intro + 7 条 wiki）全部分类。64 条无主人公 → 标废（relation）；3 条挂现有主档（大肥鱼 1、千问2 wiki）；20 条归入 7 个新人物档案：雪风 8、露米 5、丹阳 2、Grok 2、MOSS 1、DeepSeek Harness 拟人 1、GPT娘 1。新建 5 个主档、Grok/GPT娘升主档。结果：关系 14 张人物卡，认识页 7 条 wiki（露米5+千问2），介绍 intros 0，relations 32 有效。备份 snapshot-20261219112058。
- **0.71.7（2026-12-19，本机实验，未发布）**：**只留两个入口——关系 / 认识页**。0.71.5 的「介绍」tab 删掉（TYPES 里移除 intros），其 80 条非人物（75 topic + 4 unclear + 龙娘）并入「认识页」：`browseItems("wiki")` 现在把 `wiki.jsonl` 7 条+ intro 80 条合成同一个列表，共 87；intro 行 `subtype:"intro"`，counts.wiki=87。关系仍=7 张人物卡；`all` 不变。browse 23 项；全量 149/149。
- **0.71.6（2026-12-19，本机实验，未发布）**：**删掉自动抽取的宠物记录**。丹阳说太乱：`deep/records.jsonl` 24→6，删光 18 条 `source=自动抽取`（17 条 `attr=宠物`，1 条 `设定|饮食` 噪声），6 条手写记录保留。并把 `AUTO_RECORD_ATTR` 的「宠物」规则摘掉（以后不再自动抽宠；手写 `pets:` 宠物关系不动）。测试里用宠物当例子的两处改走「饮食」。全量 149/149。
- **0.71.5（2026-12-19，本机实验，未发布）**：**关系 / 介绍拆开**。丹阳问「怎么关系里还剩这么多」：91 = 7 人物主档 + 4 关联子条 + 75 topic + 4 unclear + 龙娘系列 1。0.71.4 虽把 8→7 人物卡，但「关系」tab 仍读 relations 全量。0.71.5：`browseItems("relations")` 改走 `browsePeopleItems`（关系 = 7 张人物卡）；新增 `browseIntroItems` 与「介绍」tab 收非人物 80 条（75 topic + 4 unclear + 龙娘），没删；「全部」仍含 91 relations。顺手修：UI 传 voided=1 时，人物/介绍列表会把已屏蔽条目混进来——现两个 helper 都永远跳过 e.voided。`browse` 22 项；全量 149/149。
- **0.71.4（2026-12-19，本机实验，未发布）**：**四条优化**。① digest 盲区：pre-step 的 `lastInjected` 指纹在 self 块前算、不含 `selfText/userBg`，只改经历会被「内容未变」挡回；现在先做无副作用的 self 预览（wantSelf/selfText/userBg）纳入 digest 与早退条件，过门后才写 lastSelfHash/lastSelfTurn。② 每日改卡提醒：`dailyReviewDates()` 用 05:00 换日，`buildDailyReviewCue()` 在每天第一次新用户消息且昨天没有「昨日大概」experience 时注入【记忆·每日改卡】；`state/daily-review.json.lastPromptedDate` 同日不重复，提醒有昨日 entry 就免。③ `memory_write` 新增可选 `brief`（≤120 字，超长拒；relation/user/experience 落盘）；`顺手取回` 读显式 brief，relation 自动补 keyword＋aliases（不重复已出现的）。④ 经历显示 ≥2700/3000 字时自我卡末尾提醒「快满了」先整合。新增 `test/daily-review-0719.mjs` 5 项；`self-display-0712` 6 项、`inject-recall` 20 项；全量 149/149。
- **2026-12-19 关系旧账清理（按子代理只读审核）**：7 张人物主档按审核重写（大肥鱼、小狐狸、Ornn、克劳德、千问、豆包、weijie-5）；「龙娘（作者的角色）」撤下人物卡并更正为《龙娘三视图》系列（GPT 娘、Image 2 娘、Codex 娘三只，不是单独一个人）；小狐狸去掉 GLM 别名。26 条 stale 标废（117→91 条有效），75 条 topic 与 4 条 unclear 保留当介绍。

- **0.71.3（2026-12-19，本机实验，未发布）**：**关系页修复 + 人物视图（一人一条）**。① 记忆「关系」tab 之前永远为空：`BROWSE_TYPES.relations` 还在读旧字段 person/text，而实际是 keyword/meaning；改回并按别名补 meta（常言 title 也补 keyword）。② 新增「人物」tab：`browsePeopleItems()` 只取 `personCard:true` 的主档，把 `person` 指向该主档的关系条合成一张卡（大肥鱼主档含 3 条相关）；现 8 张人物卡、种子：大肥鱼、小狐狸、Ornn、克劳德、千问、豆包、龙娘、weijie-5。③ 给这 8 条主档标 personCard、给大肥鱼 3 条及克劳德 1 条标 person（另存备份）。④ `test/browse.mjs` 21 项、全量 148/148。
- **0.71.2（2026-12-18，本机实验，未发布）**：**修 0.71.1 被小狐狸审出的 3 个 bug**。① 旧 config 的 `self.inject.maxChars:400` 一次性迁到 3000（`maxCharsMigrated:true`；迁过后用户自己再设 400 不动）；②【用户背景】改看「这轮该不该发自我卡」`selfWanted`，不再依赖 `selfText` 有内容——没有 experience 时也照发；③ `self-layer.injectText` 遇单条超长不再 `break` 空卡：跳过它，后面短的照常显示；全部超长时把第一条截到预算内。`selfDefaults.maxChars` 同步 400→3000。新增 `test/self-display-0712.mjs` 4 项，`test/config-migration.mjs` +5 项、`test/self-layer.mjs` +2 项；全量 148/148。
- **0.71.1（2026-12-18，本机实验，未发布）**：**自我卡的「我的经历」显示上限 3000 字（只显示 experience）**。① `memory_self` 新增 `kind:"experience"`；pre-step 的自我卡只注入 `kind=experience` 的条目（上限 3000，`self.inject.maxChars` 默认 400→3000，pre-step 硬顶 600→3000，`self-layer.injectText` 默认 3000），旧的 style/habit/fact/lesson/state 照旧存在 `self.jsonl`，**能查但不显示**；② 已有 41 条暂不删除，把其中能算经历的整合成 experience 条目后接上；③ 不新增工具、不改旧数据。`test/self-layer.mjs` 35 项、全量 147/147。
- **0.71.0（2026-12-18，本机实验，未发布）**：**输出判断（改道，shadow 先行）**。① `ctx.on("llm/stream")` 只听主对话正文（purpose 未写或为 assistant；其它辅助调用直通），不新工具；② **shadow 默认**：回答原样流给界面，同时攒 text，流完把正文做 `searchMemory(...layer:"experience",charFallback:false)` + ≥2 非纯数字共有词守卫，只写 `state/output-judge-log.jsonl`，不改回答；③ `outputJudge.mode:"apply"`：无 tool-call 的主回答整条先收下，有候选才用同一 provider/model 做一次 `purpose:"experience-review"` 的短复核（JSON verdict；不会递归）；判 apply 才在 finish 前追加新 text block「〔经验复核｜候选经验，不是定论〕… #hash」，失败一律原样放行；④ 新增 `output-judge.js` / `docs/输出判断.md` / `test/output-judge.mjs`（10 项，全套 147/147）；⑤ 本机配置 `visionTrigger.enabled=false` 关掉 0.70.0 输入视觉触发，`outputJudge.enabled=true, mode:"shadow"`。apply 和真实视频仍未验。
- **0.70.0（2026-12-18，本机实验，未发布）**：**视觉触发小实验——图片先用 OCR 的文字搜经验卡，无字才描述画面再搜**。① `agent/pre-step` 取最后一条用户消息里的 image block（不是从文本扫 sha），最多 2 张；② 先走 Windows 自带 OCR（`tools/win-ocr.ps1`），去汉字间空格后 `searchMemory` 的 `experience` 层；有效字不足 8 才用当前会话路由做一次 40–120 字画面描述（`ctx.llm.stream`，purpose `memory-vision`，maxTokens 160，15s）；③ 命中注入【记忆·图触发（自动检索）】并注明是候选；没命中列带 `visual` 的卡让模型对照图判断，否则只给一句手动检索提示；④ `memory_write` 经验卡新增可选 `visual`（≤120 字看图条件）；⑤ 命中前要求至少 2 个非纯数字共有词（防 537 字 OCR 里只撞到「12」「18」也算命中）；⑥ 新增 `vision-trigger.js`、`tools/win-ocr.ps1`、`docs/视觉触发.md`、`test/vision-trigger.mjs`（19 项）；⑦ 修 `state.lastUserText`：纯图无字的消息现在算新用户发言；⑧ 不增工具、不改旧数据；只做图片，没做视频触发/图像向量/自动写卡。全量 `node test-all.mjs` **146/146**。真图验收暴露 pre-step 直接读 `ctx.llm` 报 `cannot get property "llm" without inject`，改 `ctx.get("llm")`；同图复测 OCR 41 有效字未命中、落 visual 候选，待下一条带图新消息验 pre-step。第二张真图仍空转：`decision.messages` 末尾的 runtime-context user 消息让图像扫描提前返回；改 `imageAttachmentsOfLastUser` 跳过无图消息、pre-step 用 payload `messages`，并加回归测试（19 项，全套 146/146）。
- **0.69.0（2026-12-18，本机实验，未发布）**：**经验层（experiences）：把「什么情境下怎么判断」压成一张小卡**。① 新增 `deep/experiences.jsonl`（v2 为 `facts/experiences.jsonl`），沿用 `memory_write layer=experience` / `memory_read mode=search layer=experience`，不增工具、不改旧数据；② 四格 `situation → judgment → basis → boundary`，加 `triggers`（≤6 个、每个≤24 字）与 `maturity`（candidate/confirmed），复用 `state/proof`，`supersedes` 可让旧卡读时结束；全文≤500 字，可按 `hash` 原地改；③ `experience` 进检索（`layer=all`、`kind=experience` 也收），`triggers` 命中会进「顺手取回」；`memory_admin status` 报数量；④ 新增 `docs/经验层.md` 与 `test/experience.mjs`（31 项）。不自动从日记提炼、不常驻注入、不加使用计数。
- **0.68.0（2026-12-17，正式版）**：**每日天气提醒——开幕表首轮「今日天气」+ 晚安「明日天气」**。① 每天第一次会话首轮多一行「今日天气」；晚上 18:00–04:59 说「晚安 / 明天见 / 先睡了 / 拜拜」等道别话时补一行「晚安天气」明日预报（共用 `weather.enabled`，默认关；`weather.goodnight=false` 可单独关）；设置页「记忆设置 → 开幕表 → 天气提醒」开关（`save-weather`）即时生效。② Open-Meteo 为主（当前/体感/高低温/降水概率/风/湿度），失败降中央气象台（无降水概率）；`weather.name` 可用地理编码，或配置 lat/lon。③ 每天只显示一次，结果和失败都缓存（失败当天不反复请求）；seen 延后到真正注入提交（空 pre-step 不消费）；日界 5 点（00:00–04:59 算前一晚，00:30 的晚安取明天）。④ 新增 `weather.js` 与 3 套离线测试（weather 10 项 / weather-night 18 项 / weather-gate 7 项）；不增工具、不改长期记忆数据。⑤ 删掉过时的「例句-大肥鱼说话.md」并从 `files` 移除；单测/说明里的真实地名、坐标和本机路径改占位符；`docs/计划-标签条目.md` 补 12-15 的试跑记录。
- **0.67.1（2026-12-14，正式版）**：**修正 DSH 版本声明**。0.67.0 的 `package.json` `engines.dsh` 仍是 `>=0.2.2-0`，但 0.67.0 已改用 DSH 0.3 接口（`agent/created`、`ctx.tools.getAll`），0.2.x 已无法工作；改为 `>=0.3.0-0`（覆盖 0.3.0 预发布如 0.3.0-rc.2，明确不再收 0.2.x）。同步 README/全功能说明/维护清单/验收目录；只改兼容声明与文档，不改运行代码。
- **0.67.0（2026-12-14，正式版）**：**DSH 0.3 兼容修复 + 工具说明瘦身 + 名片并入关系层 + 标签条目 CLI 预览**。① DSH 0.3.0 兼容：改用 `agent/created`、`ctx.tools.getAll`；DSH 0.3.0-rc.2 重启验证（18 个工具注册、首轮注入正常）。② 重写 19 个 `memory_*` 工具的描述与参数说明：14,220→11,226 字（-21.1%），参数结构、枚举、逻辑未变；`tools_toggle` 说明同步压缩。③ 删除「重要的人·名片」：大肥鱼（二创角色，原 2 条重复）/Ornn（原 2 条重复）/小狐狸共 3 条去重并入 `behavior/relations.jsonl`；原 `people.jsonl` 备份后删除；`memory_social` 只剩 `person/group/circle`，`people.js`/`test/people.mjs` 删除。④ 标签条目 P1（**预览、未完成**）：新增 `tools/timeline.mjs`（add/append/link/query/day/tags/validate）、v1 schema 与 `test/timeline.mjs` 42 项；手工加了 3 条启动标签（`~/.dsh/memory/deep/timeline.jsonl`）；backfill/rebuild、自动骨架、向量/35B、memory_read 集成未做。⑤ 文档：删《给人类的说明书》，《使用手册》并入《全功能说明》，补《计划-标签条目》与技能入口。⑥ 其他：DSH 0.3 兼容后工具开关读取 `ctx.tools.getAll`（原 `definitions` 在 0.3 不可用）。
- **0.66.0（2026-12-13，正式版）**：**工具合并三批（27 → 19）+ 取代记双时间轴 + 检索提速**。① **社交合并**：`memory_people`（重要的人·名片）/ `memory_person`（多人记忆·人）/ `memory_group`（群档案 + 可见性）/ `memory_circle`（圈子印象）合并为 `memory_social`，按 `kind=people|person|group|circle` 分发；其余参数取四个工具现有参数的并集（`action` / `name` / `nickname` / `aliases` / `card` / `relation` / `level` / `id` / `platformIds` / `groupIds` / `groupId` / `summary` / `replied` / `result` / `culture` / `scope` / `visible` / `text` / `source` / `shared` / `impression` / `tone` / `taboos` / `related` / `identity-*` / `visibility-*` 的 `keep` / `absorb` / `candidateId` / `group` / `note` / `limit` / `enabled` / `includeDisabled` 等）。`person` 仍带 `identity-*` 前缀、`group` 仍带 `visibility-*` 前缀（`memory_identity` / `memory_visibility` 两个历史转发工具保持原样）；`visibility-list` 的分区筛选新增 `visible` 参数，旧调用把 `kind` 当分区筛选的写法也继续可用。旧四个工具名从工具表删除，不保留别名；四个旧 action 的行为、返回文案、写盘格式一字未改（实现原样抽成可复用函数，新工具只做 `kind` 校验与分发）。工具数 27 → 24（`index.js` 23 + `social.js` 1），`test/tool-contract.mjs` 的数量断言同步改 24 并补「旧名不再注册」检查；`test/social-acceptance.mjs` 的 9 处调用改走新入口。② **运维合并**：三个运维工具 `memory_stats`（规模 / 自检）/ `memory_control`（开关 / 注入 / 摘要 / 顺手取回）/ `memory_text`（字数 / 重复）合并为 `memory_admin`，`action` 取三者并集（`status`（默认，原 `memory_stats` 的 status）/ `doctor` / `enable` / `disable` / `summary` / `summarize` / `inject` / `recall` / `text`）；`text` 带 `text` 或 `times` 时按原 repeat，否则按原 stats，其余 action 的实现与返回文案一字未改（原样抽成内部函数，新工具只做 action 分发）。旧三个工具名从工具表删除，不保留别名；工具数再减 2（24 → 22），`test/tool-contract.mjs` 的数量断言同步改 22 并补「旧名不再注册」与 action 并集检查，`test/text-tool.mjs` / `test/doctor.mjs` / `test/auto-summary-integration.mjs` 等调用改走新入口。③ **读取合并**：四个读取类工具 `memory_search`（跨层检索）/ `memory_locate`（定位原文）/ `memory_pickup`（确定性读回）/ `memory_recall`（读归档会话）合并为 `memory_read`，`mode` 必填（`search` / `locate` / `pickup` / `recall`），其余参数取四者并集、按 mode 分发；旧四个工具名从工具表删除，不保留别名；四个 mode 的实现原样抽成内部函数，行为、返回文案、检索逻辑一字未改（只把提示里的旧工具名改成 `memory_read mode=…`）。工具数再减 3（22 → 19），`test/tool-contract.mjs` 的数量断言同步改 19 并补「旧名不再注册」、mode 必填与四组参数并集检查；④ **取代记双时间轴**（丹阳 2026-12-12 定）：`memory_write` 新增 `invalidFrom`（旧值在现实中从哪天起不算数，YYYY-MM-DD 或 ISO）与 `changeKind`（改口 / 推迟 / 取消 / 翻篇）；取代时新条记这两个字段，旧条整行留档进 `deep/superseded.jsonl` 并写 `invalidFrom` 与 `invalidFromDefaulted`（没给失效日就按登记日算并标默认）。查到已结束的条目显示「2026-11-15 起失效」（按本机时区换算——直接切 ISO 在 +08 会差一天）；版本列表显示「旧版 · 改口 · 2026-10-04 起失效」。乱给日期或 changeKind 直接拒写，不静默丢。
  ⑤ **检索索引增量重建**（#2e65abbb）：原来任何一次写入都触发全量重建（实测 10 万条 717ms、30 万条 2.3s、常驻 513MB），现在按文件比 size/mtime，只重算变了的那个文件、没变的沿用上次的文档对象，词频表跟着增删（删掉的文件会把词频扣回）。10 万条下改小文件（笔记/日记/待办）503ms → 41ms；关系表仍在改动时全量重解析——我们整文件重写，要再快得改追加写。新增 `test/search-index-incremental.mjs`（8 项）。
  ⑥ **检索打分删掉年龄权重**（丹阳 2026-12-12 定）：去掉「7 天内 +1」的年龄加分与笔记/指南的年龄折扣；同一批题实测分数无差异，只影响排序，代码少一块。
  ⑦ **主体聚合拆分**：`subjectIndex` 一层建索引，匹配与取块共用，原来每轮扫两遍关系文件，现在一遍；行为等价。
  全量测试 `node test-all.mjs` 141/141 全绿。
- **0.65.0（2026-12-11，正式版）**：**同槽冲突先问、取代留档、笔记可改可删**。① relation/user/saying 写同 keyword 但值不同时先不写，回一条「同槽冲突 #hash」并给 **改 / 取代 / 保留** 三选一（`conflict=改|取代|保留`）；值相同、只补标签/备注时不打扰。② 选「取代」时旧条整行追加进 `deep/superseded.jsonl`（带 `supersededBy` 与时间），supersedes 链不再只有一串查不到的 hash；user 层也补记 supersedes。③ 笔记（临时使用的小纸条）支持按 `hash` 原地改，`memory_forget action=delete` 可真删并归档到 `behavior/archive/deleted-notes-*.jsonl`；笔记不当历史条目，改/删都不产生版本。④ 整个笔记文件退出「顺手取回」：不再按标签做强弱提示（笔记要看全文，半截提示反而还得自己再翻），仍可用 memory_search / memory_locate 取。⑤ 笔记默认不再进注入（【最近笔记】整块关掉，绝大多数用不上；要旧行为在 config.json 写 inject.notes=true），要看直接读 notes.jsonl 或检索。⑥ 发版前经小狐狸（GLM）只读审计，修了 6 处：改回旧值把自己写进 supersedes、带 hash 绕过冲突、1.5万/15万 被标点归一误判、冲突拒写时副册/幕表先落盘、留档失败仍覆盖、删笔记不清 guide/cold。test/conflict-note.mjs 加到 26 项。⑦ **空闲自动整理（零模型）**：每回合结束后挂一个 30 分钟的空闲定时器，到点没有新消息就整理一次——只碰上次水位之后的新条目（每层各自水位与预算，默认每轮 50 条），相似度 ≥0.9 的并进旧条；原行先整行归档进 `behavior/archive/consolidated-*.jsonl`，归档失败就跳过不合并；图片/音频/冷指针等字段补到目标条，被并掉的行同步从 `guide.jsonl` 清掉；全程不调模型，统计写 `deep/consolidation-log.jsonl`、水位存 `state/consolidation.json`，摘要下次首轮只亮一次；开关 `idleConsolidate.enabled`（默认开）。⑧ **工具三档**（`tools_toggle`）：`basic` 收起命中「不用前缀」的工具（B站/视频/音频/图库/表情/图像生成等，本机实测 49 个），且**不再按使用记录提升**——用过了也还在收起组，临时要用走 `open`，`chat` 全收、`work` 全放，另加 `catalog` 按组列一行、`open names=…` 单独挑开；调用记录写 `~/.dsh/tools-toggle-usage.json`（含 `run_code` 里的内嵌调用），模式存 `~/.dsh/tools-toggle.json`，重启后自动恢复。⑨ **长条目召回改成头 100 + 尾 100**（原来只截前 200/240）：结论常在末尾，只截前面会把结论切掉；注入与 `memory_recall` 共用同一把裁刀。
- **0.64.0（2026-12-10）**：**日记存全文、压缩可追溯、摘要从头重建**。① 日记每回合存全文（默认 20 万字/回合，0=不截断；旧默认配置自动迁移）；② 新增压缩日记（`kind=compaction`，带第几次、`seqFrom–seqTo`、压缩前最后一条与分界文案），注入提示也带真实会话与门牌；③ 摘要改为从原始回合重建（旧摘要不进输入），条目带 `anchors/where/clues`，「线索（未核）」单独存、不混进事实；④ `memory_write` 五层没出处就存「无出处（自述）」，更新时保留旧出处；⑤ 交接只截本会话，没有会话 id 直接拒绝；⑥ 工具说明整理（26 条，总量 15,078→13,725 字符）与文档错漏修正（打包隐私、安装指令设置页、工具数/默认值等）。
  - ① 日记全文：`writeTurnDiary` 每回合存全文，`diary.maxChars` 默认 200000（0=不截断）；旧默认 `fullText:false + 8000` 自动迁移。
  - ② 压缩日记：`writeCompactionDiary` 写 `kind=compaction`，带 nth/seqFrom/seqTo/beforeHash/turnsBefore 与「第 N 次压缩分界」；注入文案带真实 session 与 seqFrom–seqTo。
  - ③ 摘要重建：`sessionTurns/summaryWindowOf/summaryInputAnchored`，从原始回合窗口重建，旧摘要不进输入；条目带 `anchors`（编号→hash/where）与 `clues`；「线索（未核）」只进 clues，不留在正文。
  - ④ 出处默认：`sourceOrSelf` 用于 relation/user/memo/note/saying，没写出处存「无出处（自述）」；更新时保留旧出处；展示跳过该标记；带图片/音频的条目没给出处时，也给资产登记一条「无出处（自述）」。
  - ⑤ 交接按会话：`recentDiaryExcerpt(sessionId)` 只截本会话；`sendHandoff` 无会话 id 直接拒绝。
  - ⑥ 工具与文档：26 条工具说明整理（总量 15,078→13,725）；`package.json` 的 docs 改为显式 7 篇（排除不对外的一篇）；安装指令设置页、工具数、默认值、备份路径等按代码校正。

- **0.63.0（2026-12-09）**：**补十二处：活日记入口、asOf 计数口径、SQLite 退场、多人记忆默认开、工具开关并入、值班台拆成组件、版本页撤掉、开关组件兜底与测试、卡片出处不占预算、笔记按年龄打折、v2 路径收口、迁移脚本修补**。
  ① **活日记入口闸**（`hasAgreementCue`）：只有像约定的句子才进活日记候选——规矩线索词 + 你我/祈使开头，题库分析类用词排除；采集处调用，测试 19 项。
  ② **asOf 挡掉计数**：只数「本来会命中」的条目，不再把整库晚于时点的全算进去（同一时间窗实测从一万多条降到几百条）。
  ③ **SQLite 检索引擎整条移除**（丹阳 2026-12-08 定）：实测 asOf 下结果与计数都与全量扫不一致、预热后又慢一倍多；`searchindex.js`、sqlite 分支、`search.engine` 开关、两个引擎测试一并删除，检索只走全量扫（测试 136→134 套）。
  ④ **多人记忆默认开**（`social.js`）：关系读取与记录都跑稳了，`social.enabled` / `recordEvents` 默认改成 true——识别出场景就注入档案并记一条事件；不想用可在 config.json 设回 false。
  ⑤ **工具开关并入**（丹阳 2026-12-09 定）：原 `dsh-tools-toggle` 整块搬进木偶记忆（`tools-toggle.js`），工具名仍是 `tools_toggle`；开着时能收起/挑开包括木偶记忆在内的一切全局工具，关掉时木偶记忆照常工作——它是同一个包里的第二个组件（`dsh-puppet-memory/toggle`），有独立开关：关掉它记忆照常工作，关掉记忆也不影响它。对应地，profile 里的 `dsh-tools-toggle` 摘除，补丁层里那条多余的单独插入也清掉。
  ⑥ **「插件更新」页整块撤掉**（丹阳 2026-12-09 定）：版本与更新改由 DSH 自己的插件页显示，跟大多数插件一致；设置页第五个 tab 改名「备份」，只留压缩与备份。后端一并清掉：`update-check.js`、`update-* ` 三个接口、`updateRequestIsLoopback` 与两个测试全部删除（丹阳「清掉吧」）；config.json 里旧的 `update` 字段不再被读。发版口径另定：只晚上发。
  ⑦ **开关组件补兜底与测试**（小狐狸 2026-12-09 审出来的两条）：拆成独立组件后由 cordis 直接调 `apply`，注册失败不再无声——记一条 `[tools-toggle] 注册失败` 的 error 日志并原样抛出，让宿主把组件标成失败；新增 `test/tools-toggle-contract.mjs`（13 项，含失败路径），接进 `npm test`。
  ⑧ **值班台拆成独立组件**（丹阳 2026-12-09 定）：值班台从主插件里搬出来，成为同一包里的第三个组件（`dsh-puppet-memory/duty`，代码 `duty.js`），路由也归它自己挂（`/dsh-puppet-memory-duty`）。**默认开**；不要的人在 profile 的 `cordis.patch.yml` 里给 `dsh-puppet-memory-duty` 写 `disabled: true` 就整块关掉——关掉后那条路由根本不存在，面板和侧栏行也不注册（客户端先探一次路由，探不到就一行都不出现）。顺手删掉 **QQ 观察器那一列**（观察器 2026-11-22 已下线，`~/.dsh/qq-watch` 不再更新），面板现在只剩「B站值班」一条心跳。主插件的 `?action=duty-board` 与 `dutyBoardData()` 随之删除。连带把记忆设置里那张「省 token（观察器）」卡和它的两个接口（`?action=qq-watch` 的读写、`qqWatchView` / `readQqWatchSettings` / `writeQqWatchSettings`）一起删掉——观察器 2026-11-22 就下线了，卡没有读者；`~/.dsh/qq-watch/settings.json` 本身没动，要复活观察器直接手改 JSON（测试 132 → 131 套）。
  ⑨ **卡片出处不占注入预算**（`cards.js`）：三张卡的 `〔出处：…〕`／`〔来源：…〕`／行尾 `｜来源：…` 注入前剥掉、不计字数；`memory_core` 的 set／append／get 都按剥后正文算，另给「含出处总长 ≤ 硬上限×2」的兜底。
  ⑩ **笔记／引导按年龄打折**：检索排序对 `notes` 与 `guide` 乘时间系数（≤90 天 1、≤180 天 0.9、≤365 天 0.8、≤1095 天 0.6、更久 0.4）；事实层与 `since/until/asOf` 范围查询不打折；`config.search.ageDecay.enabled=false` 可关。
  ⑪ **v2 路径收口补完**（六层审计 P0）：`resolveGuideDoc` 改用 `toPhysicalPath`（原来 v2 下静默返回 null）、`state/` 十处走 `PATHS.stateDir`、云备份补收 v2 的 `hooks/` 根（否则漏备 8 个文件，含钩子唯一事实源）。
  ⑫ **迁移脚本修四处 + 审查补丁**：`--reverse` 非 jsonl 死代码改成按 mtime 拷回、`--rollback` 删前核对 sha、日志增量写、conflicts 计入退出码；另补「老日志无 sha 不删」「复制失败删残件」「日志写失败即停」「路径越界不删」「追加前补换行」。
- **0.62.0（2026-12-08）**：**待办看得见、时间不再说谎、说法能对上**。
  ① **待办区**（`memory_todo`）：记「还没做的事」，首轮注入必现、每条带 hash，`done`/`drop` 划掉；待办不再塞进核心卡或自我层（那里看不见）。
  ② **召回按「那一刻」截断**（`asOf`）：候选必须满足 `record_time <= logical_time`，超出的直接丢、不降权；结果里报「时间窗挡掉 N 条」，非法日期明确报错。
  ③ **用户背景**（`behavior/user-background.md`）：从长期观察聚合「作息/家里的事/工作与人/身体/偏好与雷区」，只注入展示段，原文仍在文件里。
  ④ **重要的人·名片**（`memory_people`）：每人一张卡 + 事实；亲疏分 close/know——随口提到只给一句，本人在说话才给整卡。
  ⑤ **词形归一 + 写法表**：NFKC 全半角、繁→简、大小写归一；写法表**按文件**放 `deep/lexicon/*.jsonl`（一行一组），查询侧扩展走**两段式**：原词命中 ≥3 条就不扩展，扩展独有的命中 ×0.85 并标「（写法匹配）」；单表 >2MB 跳过；两个文件写同一件事时并成一组、不丢写法。
  ⑥ **人设卡补一条**：读帖子/文章先认说话人——作者的「我」写成第三人称并留出处；数字和成绩先问是谁测的、在不在榜。
- **0.61.0（2026-12-06）**：**六层目录 + 知识可写 + 代称表**。
  ① **v2 六层布局**：`layout.js` 提供 core/work/hooks/facts/files/raw 映射，逻辑路径仍是 v1 形状（`behavior/…`、`deep/…`），只换物理位置；默认 v1，`config.layout` 手动切。配套迁移/反向合并脚本在发版仓库，不进 npm 包。
  ② **知识指针可写**：`memory_write` 新增 `knowledge:{term,conclusion,aliases,library,doc,source}`，同 term 覆盖更新；`knowledge.js` 的读写都改走 layout（原来硬编码 `deep/`，v2 下会读冻结副本）。
  ③ **术语代称表**：`facts/lexicon.jsonl`（speaker/says/means），`memory_search` 先查表再检索，命中给提示；**按当前说话人隔离**（`social.lastScene` 定位，认不出就不扩）。
  ④ **事实候选扫描**：turn-stopping 里零模型扫用户原话（15 条 cue + 小说/稿子过滤），命中只写候选池 `fact-candidates.jsonl`，不走 writeGuard；cue 表按子代理对 7398 行日记的体检结果收敛。
  ⑤ **社交事件接线**：`social.recordEvents` 现在真的会写（有 scene 才记，同一句不重复）；启动时打一行「准入检查：宿主提供/未提供 requestRejection」。
- **0.60.0（2026-12-06）**：**六处修补：编号能取回、门牌不再失真、发言人可插拔**。
  ① **ref 编号永久有效**：原来钩子编号每天重编，隔天 `memory_locate ref=N1` 直接报「已过期」。现在注入行尾带短 hash（`- N42 ｜ 标题 ｜ 482字 ｜ #74c0f488`），编号只要 hash 还在库里就一直可用；`deep/hooks.json` 按真实条目重建（本机 32 → 485 条，0 个孤儿）。
  ② **门牌不再失真**：插件重启后 `seenEvents` 归 0，会把整段历史当一轮写进日记，门牌变成 `#0-22306` 这种假位置。改成按会话持久化 `state/turn-cursor.json`（lastSeq），重启只处理 seq 更大的事件；升级后第一轮只补游标、不写日记。
  ③ **日记记真实长度**：turn 行新增 `lenU`/`lenA`（截断前的原始长度）。原来 assistant 一律截在 401，「字数多=在干活」这个信号被抹平了。
  ④ **发言人可插拔（平台无关）**：`records.speaker`（kinds / fields）或用户自写一份 `state/speaker-map.json`（`{"qq":"source.speaker","*":"source.from"}`），QQ / 微信 / 钉钉的字段差异交给配置，不用改代码。取不到就不写 `from`，行为与旧版一致；拿到时他是记录册的第一主词候选（正文里没出现他名字也能记）。
  ⑤ **记录册能按 hash 定位**：`deep` 检索目标补上 `records.jsonl`；取回时显示「主词｜副词｜状态」，不再报「全文 0 字」。
  ⑥ **guide 重建不再清别人的 link**：新 link 标 `src:"guide"`，重建只替换自己生成的（旧数据没有 src，按原语义处理）。
- **0.59.2（2026-12-05）**：**记录册从「规则抽了就信」改成「规则只给线索，判断交给模型」**。
  ① 自动抽取的条目一律标 `certainty=未确认` + `source_kind=inferred`，**检索时永远降级**（只当线索，不进正文）；手写/确认过的照常进正文。
  ② 主词准入收紧：非中文/含代码标识符/常见非人名（重启、记录册、候选池…）不许当主词——之前真实库里抽出过 `CP｜宠物｜（4 项跳过）`、`memory_record ｜ 饮食` 这类。
  ③ 属性搜索从「整段文本」改成「主词所在小句 → 同句邻句」，邻句里出现我/你/他/她或别的主词就不借（挡「高姐今天没来，隔壁的猫趴我腿上」被配成 高姐｜宠物）。
  ④ 属性值清洗：去首尾标点、拒收纯英文/半句/Markdown 残片；自动抽取跳过假设句与否定句（`modality`）。
  ⑤ 记录册补三个维度：`layer`（self/third：这是我的事还是别人的事）、`modality`（fact/hypothetical/negated）、`source_kind`（沿用既有枚举）；渲染时带〔推断〕〔听说〕这类标记。
  ⑥ 一轮最多写 4 条记录（原 2 条，`config.records.autoMax` 可调，上限 8）。
  工程侧：新增 `test/records-layer.mjs`（21 项）、`test/auto-record-admission.mjs`（4 项），全量 **124/124** 通过。
- **0.59.1（2026-12-05）**：**修一个会丢东西的漏洞**——用户发来的图只存在宿主的 `~/.dsh/attachments`（那是滚动清理的临时区），插件从不主动存，于是「昨天的榜图今天就没了」。
  现在 `agent/pre-step` 会从用户消息里抓 64 位 sha，命中原图就复制到 `assets/inbox/<日期>/<sha><ext>`，再往 `assets/inbox/index.jsonl` 追加一行（时间/sha/路径/类型/会话）。**只留痕，不写记忆条目、不进检索**——几百张也不污染记忆；重要的再用 `memory_write images=` 从 inbox 挂到具体条目。
  默认开，`config.attachments.inbox = false` 可关。类型按文件头嗅探（沿用 `sniffAssetExt`），同 sha 不重复存。

- **0.59.0（2026-12-05）**：**深度回想长出「模糊记忆」**——记不清原句也能找回来。
  ① **乱字回忆**：字都在、顺序不对也算命中（判据是「同一段里凑齐 + 跨度 ≤ max(12, 字数×4)」，跨度限制防假命中）；
  ② **同音字**：`pinyin-map.json` 只收本机专名用字（495 字 / 127 同音组），不是全量拼音字典——错字集中在人名、梗、术语上，普通字不展开；
  ③ 两者都只在原样匹配失败时兜底，结果里标「乱序命中」，原样命中永远排前面。
  另改四件事：
  ④ **检索全空不再沉默**——用户像在问过去的事（「上次/之前/记得/什么时候」或问句）而一条都没命中时，注入一句「没翻到，别编」，请对方补关键词；普通陈述仍然一个字都不加。
  ⑤ **注入标注材料来历**——`state=heard` 标「（听说，未核对）」，`auto-summary` 标「（自动摘要，非原话）」，判断错了能回溯来源。
  ⑥ **自检告警换了层**——压缩后自检以前写进便签（把「未办事项」搅成告警堆），改记 `behavior/events.jsonl`；历史那条已标废。
  ⑦ **日记上限 240→400、三卡默认预算 600/400/800**（文档三份同步）。
  工程侧：新增 `npm run test:all`（跑全 121 个测试文件）——之前 `npm test` 只链了 5 个，导致 0.58.0 加了 `memory_text` 而 `tool-contract` 一直红着没人发现；本次连带修好 `tool-contract`（24→25）与 `cloudbackup`（默认目录第三档叫 `memory-cloud`，不带 dsh- 前缀）两条陈旧断言。
- **0.58.0（2026-12-04）**：**记录册长出了链**——主词命中不再只报「还有 N 条只提到主词」，直接把该主词的整条链带出来（最多 4 条，带出处和 hash）。之前等于告诉模型「有东西但我不给你」。
  同时补三样：
  ① **记录册自动抽取**（零模型）：每轮日记写完，用属性正则从对话里抽「主词｜饮食/体重/生日/钱/住处/宠物｜状态」，主词取自记录册 + 关系册人名（`dueEntities`）；每条带 `session` + `where` 门牌，能跳回原文；同一句不重写。
  ② **空闲回想**：这轮没勾起别的回忆、用户说的又是寒暄（≤16 字或「下班了/早/晚安」这类）时，补一条旧片段 + 近期约定（幕表前后 7 天内的，最多 3 条），总长 ≤220 字。`config.recall.idle`，默认关。
  ③ **memory_text 工具**：`action=stats` 查字数（默认**上一轮**，写作文后不用自己数；`range=session` 查整场）；`action=repeat` 把一段话重复 N 遍（默认 3，上限 50，重要的事说三遍不用自己拼）。
  另修测试与实现不一致：`backup-lock` 断言还写着「同一秒跳过」，而实现（3569 行）是有意「撞名加序号、绝不覆盖」，改成验证不覆盖。

- **0.57.0（2026-12-02）**：**每日随机回忆**（`config.dailyRecall`，默认关）——每天随机捞一条「上下文里没有的」旧片段自己冒出来一次。池子只收 `auto-summary` 和「不带工具调用」的纯对话轮；7 天内的不抽、抽过的 hash 不再抽、一天最多 perDay 条。记账走两阶段：build 只挑不落盘，过完注入门才 commit。
  另修 5 个「功能静默失效」（都是「跑起来没报错、实际没生效」）：
  ① 约定到点播报的正文永远拼不进去——`buildPromiseDueInjection` 在同一行被调用两次，第一次就把 hash 写进 `promise-due-seen.json`，第二次返回空串；
  ② 开幕表首轮构建即写 `opening-seen.json` 并删一次性行，随后文本被首轮清空 → 当天提醒全丢（补 `!cardsOnly`）；
  ③ 流程提醒的 `cfgLive is not defined` 累计 512 次（try 内 `let`、try 外引用），改成调用处现读配置；
  ④ 内容指纹补上 `dailyRecallText` / `sayingText`（之前这两个块变了也触发不了注入）；
  ⑤ `due` / `handoff` / `lost_detail` 的副作用改成延后提交（`deferSideEffect` + `commitPendingSideEffects`），不再「先消费、后被门挡掉」。

- **0.52.5（2026-11-27，正式版）**：面板重排——「观察器」改名「记忆查看」并做成 **AI 记住的** 清单页（认识页/记录/事件/笔记/关系/常言/便签，可搜、可标废）；观察器的省 token 设置与取词器/提词器一并搬进「功能开关」；备份并入「插件更新 / 备份」；自动摘要压缩**只留对话**——工具过程不再逐轮塞进摘要输入，改在末尾统一记一行「工具记录：这段用过 a、b、c（调用细节已丢）」；`engines.dsh` 定为 **>=0.2.2-0**（0.2.2 及其预发布都算进来；宿主 0.2.2-rc.5 能过，写 >=0.2.2 反而会被判不兼容）；0.2.3 是实验版，正式版装不上我们的插件）；准入检查保持「宿主有就用、没有就回落」；事件命中时标签改「最近进展」（不再复用关系册的「最近往来」）；认识页正文自带日期时不再重复日期；说明书补「认识页 / 事件册 / 宠物关系」三节。
- **0.52.4（2026-11-26，正式版）**：新增 **wiki 式认识页**（`memory_write({wiki:[{subject,text,source}]})`：按主体成页、每句带出处、支持 [[双链]]，jsonl 进检索、md 供人读）；记录册支持**改口识别与多版本标注**（「改口；先前：X」/「后改；先前：X」）；自动摘要的**模型路由支持直连 OpenAI 兼容端点**（`autoSummary.model = {provider, model, baseUrl}`；本地 llama.cpp / Ollama 直接调，失败自动回退宿主模型）；新增**宠物关系**（`memory_write({pets:[{name,owner,kind?,source?}]})`：宠物↔主人双向写进记录册，能按宠物名查主人、按主人查宠物）；新增**事件册**（`memory_write({events:[…]})`：主题历程，主册 `behavior/events.jsonl` 摘要 + 副册 `behavior/cold/event-<主题>.md` 时间线，只追加、每条带出处，进检索）；`doctor` 剩余空间改**分盘报**（记忆盘 / 快照盘各一行，原来只测记忆盘却把结论说成「记忆和快照都在这块盘上」）；README 补「关于贡献者统计」说明（两条提交作者字段填错，非该作者贡献）。
- **0.52.3（2026-11-25，正式版）**：面板接口补来源校验（Host/Origin）；`memory_locate` 支持方向取证（before/after + 自动判方向）与同关键词多版本；笔记可绑 `tools` 按会话可用工具注入；**关系往来分册**（主册摘要 + 副册逐条带出处，只追加）；**工作日志**（`memory_write worklog` 写 `behavior/worklog/日期.md`，不进检索）；**钩子注入**（`recall.hooks`，长条目一行 + `memory_locate ref` 分页展开）。
- **0.52.2（2026-11-24，正式版）**：工具从 29 个压到 **24 个**——`memory_void`→`memory_forget action=void`、`memory_cue`→`memory_guide cue-*`、`memory_identity`→`memory_person identity-*`、`memory_visibility`→`memory_group visibility-*`、`memory_source`→`memory_image source-*`；面板「弱命中提示」按钮改成「报个数/不报个数」，插件更新页新增「本版发布」行（配合发版 24 小时冷却）；修 `buildStats` 两处口径（核心卡不再写「每步注入」；状态卡按 rawState 判存在性，弱档也报字数）；六项测试断言按现行行为重写，全套 94 个测试全绿。
- **0.52.1（2026-11-23，正式版）**：npm 元数据修正——`package.json` 补 `repository` / `homepage` / `bugs` 三段（`git+https://github.com/xingyueDanYang/dsh-puppet-memory.git`、仓库 README 锚点、issues 地址）。DSH 市场靠 npm 包里的 `repository` 关联 GitHub 仓库，缺字段会让市场卡片没有版本号与下载数（只显示作者和「已安装」）。
  代码零改动：这一版只动 `package.json`（版本号 0.52.0 → 0.52.1 也在这里改）、`README.md` 与两份说明书各一两行，外加把 CHANGELOG 顶部两条「未发版」改标成 0.52.0 并补上本行。同一 tag 区间里另有一条只动验收文档的提交（`b149751`，补 0.52.0 的 A-97～A-100 四条），不进 npm 包。提交 `a457517`；README 与两份说明书具体改动，细节未留档。
- **0.52.0（2026-11-23，正式版）**：约定到点播报（`promise-due.js` + 关系条目 `due` 字段 + 到点注入原话）；写入守卫关掉近似合并（`writeGuard.dedupe=false`，阈值同时抬到 0.90）——实测 200 条不同内容被并成 16 条、评测 6581 轮历史只落 493 条，约定被吞，合并应在分片之后做、不在写入侧；新增冷数据层 `behavior/cold/`——低频正文外置成文件，按需读、不注入、不挂关系层，初始化时自动建目录，关系行渲染不引用冷数据（曾试过挂指针，按「邮件不用天天看」撤回）。


> 从 README 拆出（2026-11-22）。最新的几版仍在 README 顶部；这里放全量历史。

- **0.47.0（2026-11-19，实验版）**：整版不加新页面、不加新工具，全是「记忆各块之间的联动」加「自我改进」。
  ① 联动：核心卡**内容变了**也当轮给人设卡全文并把计数归零（以前只有缺卡/被截断才算不完整）；`memory_facts accept` 的事实点名「重要的人」时，同一条事实同时落到他的 facts，回执多一句提示；建名片时关系层已有该人就加一条「另见关系条目：「关键词」」（只加一次）；状态卡迁进自我层存储（`kind=state`，带三方对账/镜像/索引，`core-state.md` 留作回退，注入节奏不变）；开幕表自检每天点出「重复条目」与 note 里写着已换/已完成的条目。
  ② 自我改进：审计覆盖「与核心卡/规则卡重合、对立、近似重复、180 天未动」四类，只点名不改数据；候选池在回合结束时从我自己的话里捞「下次/教训/别再…」进 `deep/self-candidates.jsonl`（30 天过期），下次开工只给一行「待确认 N 条」，不自动写自我层。
  ③ 召回与人设提示：关系条目「A×B / A与B」任一方被提到即命中（不再要求整串关键词），命中时多给一句 ≤26 字摘要；`personaHint` 默认关，设置页「记忆设置 → 人设提示」可切三种模式（关 / 定期提醒 / 提醒+鼓励词），只反映人设卡在上下文里是否完整。
  依据：tag `v0.47.0` 的发布说明；`persona-hint.js` / `self-promote.js` 落在提交 `548a568`（提交信息写作 0.48.0），tag 自身落在 `d939689`（0.46.0 的提交）上，提交边界没理清，逐文件细节未留档。
- **0.46.0（2026-11-18）**：**「插件更新」检查**（只查不装）。独立设置页「插件更新」：当前版本 / 最新版 / 自动检查开关 / 间隔 1–30 天 / 上次检查时间 / 上次错误 / 「立即检查」。Host 侧固定访问 `api.github.com/repos/xingyueDanYang/dsh-puppet-memory/releases/latest`，校验稳定版标签（`v0.46.0` 这种，`-rc`/`-beta` 一律拒绝）、Release 链接必须在本仓库、响应 ≤64KB、超时 8 秒；**不下载任何文件**。失败只记 `lastError` + 5 分钟冷却，**不推进 `lastCheckedAt`**（一次网络抖动不该把下次检查推到 7 天后）。状态在 `config.json` 的 `update` 段。
- **0.45.0（2026-11-18）**：**「重要的人」**（影响面〔新增〕〔默认〕）。20 个活跃名额，每人「名片（≤120 字）+ 事实预算（800 字）」；提到名字/别名时注入名片与最近 2 条事实（一次 ≤2 人、≤300 字、同一人 5 轮内不重复）；90 天不提自动冷宫、冷宫不占名额、再提也不注入（关系仍在，检索走普通路径）；名片没建的人只留一句「还没建名片」的待补提示，不假装认识。新工具 `memory_people`（list / add / fact / shelve / restore）。设计界线：**机制只给事实，分寸归人设**。
- **0.44.1（2026-11-18，修复版）**：**修 0.44.0 的注入刷屏**（影响面〔默认〕〔成本〕）。一次注入合并成一条消息（界面上一条消息只对应一个「上下文注入」条目）；注入触发源从「每个 step」改成「每条新的用户消息」，PTC 同一回合的后续步骤直接跳过（拿不到用户消息且已注入过）；`coreDigest`/`coreStateDigest`/`rulesDigest` 三个未定义变量改成 `sha1(实际文本)`；用户文本提取剥掉 `<system-reminder>` 等框架噪声；规则行带 `〔绑定：x〕` 的只在对应工具在场时注入。0.44.0 已在两端标废。
- **0.44.0（2026-11-18）**：**工具按需展开**（影响面〔接口〕〔成本〕）。常驻 10 个工具、排队 21 个，`tools_switch action=on pkg=memory-tail` 当场展开（PTC 热注册，不用重启）；`tools_switch` 取代旧的 `tools_load` 并被删，实验残留 `probe_register`/`probe_echo` 一并清掉；`MEMORY_TOOLSET=full` 可回到全部常驻。常驻工具描述 8790 → 2753 字符。
- **0.43.0（2026-11-17）**：备份面板新增「工作文件」（`config.backup.work`，**默认关**）。开了以后**只在手动备份时**把指定目录整个复制成备份目录下的 `work-<时间>/`——**不进记忆快照、不跟 30 天轮转**（工作文件是 GB 级的，跟记忆一起滚会把盘吃光），自己按 `keepArchives`（默认 10 份）轮转；上限默认 20GB，超了整体跳过（不做半份）；目录不存在 / 目标在源里 / 指错盘只会跳过并报原因。`memory_backup` 加 `work:true` 可临时带一次。默认关、自动备份永不带 → 不用的人一行不受影响。
- **0.42.8（2026-11-17）**：热修。0.42.7 把四张卡改成"平时只给弱提示"之后，**新会话第一轮也只走了弱分支**——模型要等到第 5 轮才第一次见到核心卡全文，等于新会话开局没记忆。现在第一轮按"刚压缩过"处理：四张卡强补充、补充层补人设/关系/笔记（不带日记），第二轮起才进入弱提示节奏。无配置变化。
- **0.42.7（2026-11-17）**：**把「记忆每轮倒一遍」这件事按住**。要点：
  ①~~四张卡分强弱补~~（**2026-11-22 已废**，代码删除，旧做法留档在 `docs/三卡注入设计史.md`）：当时是压缩后各补一次全文，平时按缺失比例、核心卡/自我层每 5 轮、规则卡每 10 轮、状态卡每 20 轮判断。现在统一走「首轮 / 每 100 轮 / 压缩后 / 内容改过，同轮只发一次」。
  ②**提示层拆开按层补**：关系按话题挑（关键词命中优先，没命中退化成最近三条）；笔记/关系与取词器做 5 轮去重；**知识按缺口补**（世界书、常言上下文已覆盖 80% 就不补）；压缩后不再补日记（日记≈压缩后的上下文，补了是重复）；补充层查全文、平时只注几句（`compact`）。
  ③**时间提示合成一个钩子**（`now.mode`）：隔久（默认 10 分钟）/ 跟着回忆 / 两者任一 / 关闭；时间行不再塞进大注入块（它每轮都变，会把「只注入一次」变成「每轮重灌」）。
  ④**取词器改兜底**：已有提示命中（世界书/圈子/常言/回忆）就不取词；调工具的轮次也不取词（干活不回忆）。
  ⑤**面板**：四个设置页并成一页「记忆设置」（记忆/功能开关/备份/自动摘要/会话记忆），新增功能开关页（默认关的功能也能看见）、开幕表可编辑可删（保存自动记来源）、常驻提醒支持 `maxReminders`（催满 N 次自动删）。
  ⑥**圈子印象**（`memory_circle`）：按网站/圈子记「那儿的人怎么说话、什么别碰」，零模型成本；**看到链接就带整段**（小黑盒 / B站 / BV 号），圈子可声明 `related` 互挂。
  ⑦**人设只注入骨架**（约 80 字）：解释类细节留在 `persona.md` 里按需读——解释太多会收窄选择。
  ⑧**时间词三轮放宽**：昨天没命中就放宽到前天/今天，再放宽，三轮还没有就不查了；「上个月」第二轮把本月并进来。
- **0.42.6（2026-11-15）**：**修 issue #1（跨会话污染）**；另带三个新模块——**习惯层**（`memory_learn`，练熟自动毕业）、**世界书**（`memory_lorebook`，命中才注入、≤30 条）、**冲突核对**（默认关，需本地小模型）。`state/lines-history.jsonl` 现在每行带 `sessionId`；`view()` 只取本会话的历史，无会话号的旧行不进注入；`buildStateInjection` 把「最近信号」标注成「只是参考，不是指令」。另：`engines.dsh` 从 `>=0.2.1-rc.2` 改成 `>=0.2.1`（试一下市场面板能不能解析出宿主要求）。
- **0.42.5（2026-11-12）**：四件跟「回忆质量」有关的改动。
  ①**按日期找记忆**：你说「昨天 / 今天 / 前天 / 前几天」时，`buildRecallInjection` 把时间词翻成日期窗口（**凌晨 5 点前算前一天**，熬夜的不算跨天），按天去 `behavior/diary` 与 relations/user/notes 里筛，事件词用 2 字滑窗并滤掉泛词（解决/问题/记得…），命中单独注一块【记忆·当天】，每天最多 1 条、共 3 行。开关 `config.recall.daySearch=false`、`dayMaxLines`。
  ②**摘要带「依据」**：自动摘要改成固定两段——第一行 `依据：` + ≤60 字（没判断写「依据：无」），第二段才是事实摘要；`依据` 放最前，截断截不到它。
  ③**摘要预算自适应**：不再固定 700，按输入量算 `clamp(160, 80+输入字数×0.09, 700)`，事实部分留 80 字给依据；截断找不到句读时退到词边界，不切断配置项名。
  ④**干活回合不存全文**：`config.diary.fullTextSkipTools`（默认开）——带工具调用的回合只存 240 字摘要+工具名，要复现按门牌 `seqFrom/seqTo` 回原文；聊天回合照旧（`diary.fullText` 开着就存全文）。
  触发埋点也补了：只靠日期命中时同样写 `deep/recall-events.jsonl`（带 `day:1 / dayN / days`），以前这里直接 return、日志漏记。
- **0.40.1（2026-11-02）**：**开幕表补两个「那天不存在」的情况**。①农历腊月三十遇上小月（腊月只有 29 天）：按**提前**处理（廿九），并在提醒里写明原因；顺带修了一个更隐蔽的问题——换算表按农历年索引，腊月三十会落到次年的阳历，原来只查「今年/明年」两个阳历年，导致那一整年**静默没有提醒**，现在查前/当/后三个农历年。②阳历 2 月 29 日遇上非闰年：提前到 2-28 并注明「今年没有 2 月 29」。新增 `tools/gen-lunar-map.py` 生成换算表（值是 `{date, kind, lunarDay, note}`，小月自动提前）。测试 31 项（opening-table），全量 60 套无回归。
- **0.40.0（2026-11-02）**：四件新东西，都默认不打扰。
  ①**记忆授权索引（`memory_grants`，只读 observe 档）**：四条确定性判据——`read` 永远允许、`inject` 看是否标废、`cite` 必须有出处（`source`）、`share` 还要求原文照抄且不是听说。先把「每条记忆允许我做什么」算出来记进 `deep/grants.jsonl`，**只算不拦**；`shadow` 原设计把「本该拒绝」的动作记进 `deep/grants-shadow.jsonl`；**这个写入从未接线**，所以文件恒不存在（2026-11-20 核实，状态板 S10 已标 closed）。真库首跑：2880 条里 `cite` 放行 4%、`share` 0.4%、没出处 96%。
  ②**开幕表（`memory_opening`）**：特殊日子与一次性提醒单独一条通道，**每天第一次打开 DSH 读一次**（同一天不重复，跨天恢复）。农历生日按 `deep/opening-lunar-map.json` 换算、**一次只补下一年**（走过那一年再补）；一次性提醒提前 7 天预告、当天提示、提示过销账，错过最多留 30 天补一句（**0.51 起提前量收到 1 天**，只提今天和明天；且只销掉实际显示的条目）。行带 `hash`+`source`，所以事后也搜得到出处。
  ③**检索字面兜底（`config.search.charFallback`，默认关）**：BM25 一个二元组都不重合时（问「住几楼」、原文写「住四楼」），按**单字 IDF 覆盖率**再挑最多 4 条**追加在结果末尾**（插队会顶掉真命中，实测修 4 坏 4）。公开示例 108 题：检索命中 93→103，端到端通过 84→89（82.4%）。
  ④**guide 去重与指针解析**：`deep/guide.jsonl` 是「线索→条目」的派生索引，过去同一条会重复返回（实测一条重复 9 次），现在按 `entry.hash` 去重、优先留真条目；命中的指针行会按 `file`+`hash` 把真条目读出来再渲染，读不到就原样返回。真库清理掉 179 条失效指针。
  测试 59 套全绿（新增 `grants` 30 / `opening-table` 26 / `guide-dedupe` 7 / `search-charbk` 7），工具数 28→29。
- **0.39.0（2026-10-31）**：**取词器 + 提词器（B-94，两步两分）**，默认关（`config.cueprompt.enabled`），开着时每回合可能多一次小模型调用。取词器只管取：从你这句话取二字词，按 **事件总结 → 重要库 → 常规检索 → 常规为空回扫重要** 出候选（每回合最多 7 条；事件最多占 2 条、要两个词重合——防「回忆过的更容易再被回忆」）；提词器只管判：小模型判断这批候选里哪条和你这句话是同一件事，置信度 <0.5 不出提示、0.5–0.7 带「我不太确定」。判定分三种：确认 +1（两次确认升重要，放 `deep/important.jsonl`，常规检索不再检索它）；反对只记 `objections`，并且**当场翻原文和门牌核对**；否认记失败并进记错表（30 天），回原文确认后自动撤销。每次回忆落一条事件（按月分片 + 月索引），事件带一句**总结**和溯源（`summaryBy`: `ai`=我的一步 / `both`=双方确认）。新增工具 `memory_cue`。
  ②**云盘加密备份**：`memory_backup` 加 `mode=cloud`，把记忆库打成一个加密包（`PMB2` = tar → deflate → AES-256-GCM / PBKDF2 20 万轮）写进百度网盘同步目录，客户端开着就自动上传；包旁生成 `.sha256`、`.manifest.json`、`backup-ledger.jsonl` 和 **`恢复说明.txt`**（纯文本、不含密码，内嵌 17 行独立解密脚本——只剩 txt 和包也能自己解开）。密码不落盘（只读参数或 `DSH_MEMORY_BACKUP_PASS`）；默认只留最近 3 个包；命令行 `tools/cloud-backup.mjs` / 恢复 `tools/cloud-restore.mjs`（先校 sha256、只解到独立目录）；Windows 双击版 `tools/cloud-backup.cmd`。
  ③**规则册绑定插件**：规则行末写 `〔绑定：bili〕`（多个用逗号，按工具名前缀匹配），对应工具没启用时这条不进 `memory_rules` 的 list/search，`all=true` 强制全看；拿不到工具表时按「全可见」处理，不静默吞规则。已用：P-09 → `bili`、R-01 → `qq`。
  ④**工具使用规则**：容易出事的工具在描述里带「使用规则」——`memory_write`（不编造、没证据标 heard）、`memory_void`（作废要理由、不可逆）、`memory_forget`（能屏蔽就别删）、`memory_clear`（他叫才清）、`memory_backup`（密码不落盘、恢复先解独立目录）。测试 52 套全绿（`cueprompt` / `inject-cue` / `rules` 35 / `cloudbackup` 46 等）。
- **0.38.0-dev（2026-10-29，内容并入 0.39.0）**：**到期提醒（B-86，默认关）**——只做「欠着的事」一种：条目带 `until` 到期就自动推一条汇总，零模型调用、复用 B-74 的时间字段，不加新数据格式；**SQLite 派生索引（B-70，默认不切）**——真源仍是 JSONL，索引可整份删掉重放、按文件签名增量重建，`config.search.engine=scan|sqlite`；本机 7344 条实测 scan 5.03 ms / sqlite 46.51 ms（慢 9 倍），所以默认仍是 `scan`，代码留作备用。
- **0.37.1（2026-10-28）**：**热修**——`memory_rules` 在 0.37.0 里注册失败（漏了宿主要求的 `output { schema, render }` 声明），工具表里根本没有它。补上声明，并新增 `test/tool-contract.mjs`（17 项）：照宿主的校验规则检查每个工具都声明了 `output`、参数是 object schema、`output.render` 用空值也不抛；负测验过——去掉声明立刻变红。工具数 26 保持不变，只是 0.37.0 里第 26 个没装上。
- **0.37.0（2026-10-28）**：**检索能按时间和状态筛、规则册能查、注入三改**（不改数据格式，旧数据零迁移）。
  ①**检索查询参数（B-76③）**：`memory_search` 加 `since`/`until`/`status`/`kind`/`layers`——按时间窗、按三态（做过/没做成/听说）、按多层组合筛；`kind=rule` 直接查规则册；空结果会说清是哪个过滤条件挡的。
  ②**规则册数据化（B-77）**：`deep/workbook/10-规则册.md` 解析成 `deep/rules.jsonl`（md 仍是唯一源，改了自动重建），新增 `memory_rules` 工具（list/get/search，默认只列生效）；重复编号会报错，不猜。
  ③**注入带「现在」（B-87）**：每步注入开头给 `【现在】YYYY-MM-DD HH:mm 周X（时区）`，日记行带「X 天前」——相对时间有对照物；拿不到时间就省略这一行，不瞎写。
  ④**事件触发取记忆（B-84）**：消息命中 relations/user/notes 里的关键词时，附最多 3 条一句话要点（总 ≤300 字，零模型调用）；不命中时一个字都不加。
  ⑤**交接纸条（B-88）**：`memory_handoff` 里 open 的交接会在首步注入——只读不标记（取走仍归 `pull`），超过 7 天的按 stale 不注入。
- **0.36.0（2026-10-27）**：**检索换 BM25 + 原文归档 + 冷门标签卡**（三件都不改数据格式，旧数据零迁移）。
  ①**检索换 BM25（B-76）**：原来「命中词数 × 2」的排序换成 BM25（中文按字二元组、词频 × idf × 长度归一化），并加一层可重建的派生索引（按文件大小/时间失效）。同一套 40 条评测：纯同义改写 recall@5/@20 从 **0%/5% → 50%/70%**，现实口语从 **65%/90% → 95%/100%**；单次检索 **26.5 ms → 3.3 ms**。标签扩散实测无收益（还降 B 组），**没有**加。
  ②**原文归档（B-61 第一段）**：新增 `memory_archive_session`，把人挑中的会话原文（多帧 zstd）整份拷进 `assets/raw-sessions/`，拷完校验 sha256、写索引（id/时间/大小/sha256/来源 cwd）；`memory_recall` 在宿主文件缺失时自动回落到副本——宿主清了原文还读得回来。
  ③**冷门标签卡（B-78）**：标签词表外不再静默丢弃，改成「自定义标签」（每条 ≤3 个、每个 ≤8 字、只归一不做语义合并），超限会报出来；新增 `memory_tags` 看冷门标签卡（自定义且用得少的那批＋一句释义＋代表 hash）。用法约定：同一个问题连搜三次都不相关才读卡。
  ④**顺手修的**：`useCount` 加分（死代码、正反馈种子）删掉；`memory_search` 加 `minScore`；`array/sessions.jsonl` 的 `sessionFile` 空列回填 130 行；`memory_stats` 补原文归档一行；B-63 文档里「事件册」的措辞更正（尚未实现）。
- **0.35.0（2026-10-26）**：**标废 + 别名 + 导出档案**（一批发，不拆版本）。
  ①**标废（B-55）**：新增 `memory_void` / `unvoid`，`reason` 必填。标了废的条目**不进注入、默认不进检索**（要看得带 `includeVoided`），但原文和作废原因都留着，`memory_locate` 查得到、随时能恢复；**绝不物理删除**。用意：淘汰不是删除，是「降级且留账」。
  ②**写入侧别名（B-60）**：`memory_write` 加 `aliases`（最多 8 个、每个 ≤16 字），把「同一件事的其他叫法」一起存进去，之后搜哪个说法都能命中；更新已有条目时别名取并集。这条是评测逼出来的——纯同义改写的问法，纯词法检索的 recall@5 只有 0–25%，光调权重救不了。
  ③**导出档案（B-66）**：新增 `memory_export`，往 `~/.dsh/memory-exports/export-<时间>/` 写两份：`档案.md`（人读：三张卡、各层条目带 hash/日期/标签/标废原因、最近日记、手册、会话索引）与 `data.json`（机器读，`formatVersion: 1`）。**只读**，不写任何记忆文件。用途：换机器、交给人接手、给下一代模型重算——数据比代码活得久。
  ④**日记全文可选（A-75）**：`config.diary.fullText` 打开后，回合日记除 240 字摘要外再存 `userFull` / `assistantFull`。**加字段不替换**——注入与检索仍只读短字段，所以开全文不会让上下文变长。默认关（隐私面会放大）。
  ⑤**`engines.dsh`（B-51）**：声明 `>=0.2.1-rc.2`，市场卡片不再显示「宿主要求未知」。
  ⑥**修掉三处旧账**：`array/sessions.jsonl` 的 `sessionFile` 一列此前全是空串（定位会话文件时把 `session-` 前缀拼了两遍，A-70）；新装用户的默认人设模板写着我们自己的称呼（A-71）；包内文档里的本机路径与「脱敏检查」两条从来没生效过的正则（A-72）。
  ⑦值班台底部加「省 token」卡：观察间隔 / 回话间隔（各 1–30 分钟）、峰时减半、脚本级跳过规则——**这些改的是本机 QQ 观察器**（`~/.dsh/qq-watch/settings.json`，观察器是单独的本机脚本，不在本插件包内），没跑观察器的人这张卡只会写一份用不上的配置文件。
  **你会感觉到什么变化**：标废过的条目从注入和默认检索里消失（数据还在）；检索的新鲜度权重下调了（新写的条目不再压过真正相关的老条目）；同义问法比以前容易搜到（靠写入时存的别名）；其余行为不变。升级不需要迁移，`config.json` 缺 `diary` 段会补默认值。测试 31 套、预检 21 项。
- **0.34.0（2026-10-25）**：**写入守卫 + 要点层**（B-52，取样市场后的两个缺口）。①**写入守卫**：乱码（含替换字符 `�`、`锟斤拷` 一类错编序列、`Ã¢`/`â€` 这类被当 Latin-1 解过的 UTF-8）、超长粘贴、把 `<puppet_memory>` 或 `【核心记忆】` 这类**注入块整段复制进记忆**，一律拒收并返回可读原因（不抛异常，让模型改文案而不是让脏数据进库）；便签与笔记的**近似重复**自动合并进旧条目（字符二元组 Jaccard ≥ 0.82，或长度接近且包含度 ≥ 0.9 时认），合并时标签取并集、只有新文本多两成以上才替换正文；人设文件整行去重（以前同一行写两遍会真的出现两遍）。配置 `writeGuard.enabled / dedupe / dedupeThreshold / maxChars`，默认开，可按层调上限（relation/saying 1200、user 800、memo 4000、note 8000、persona 1200、diary 4000）。②**要点层**：`memory_search` 顶部先给最多 3 条「要点 + hash」速览，扫一眼就知道要不要读原文；要点是**抽取式**——取第一句、去掉标记与层前缀、≤60 字，不调模型、不花 token、不额外存字段。配置 `brief.enabled / prependHits / maxChars`，关掉就直接退回老格式。新增 `test/write-guard.mjs`（23 项）与 `test/brief.mjs`（17 项），24 套测试全过。老数据一个字不用动，`config.json` 缺这两段会自动补默认值。
- **0.33.1（2026-10-25，已发布）**：**只有文档**——把两份人话文档合并成一份（老 `怎么用-给大肥鱼.md` 的实用段落并进《给人类的说明书》后删除），删掉停在 0.28.0 的 `便签.txt`；《全功能说明》更新到本版（补记忆三态、核心卡三份、一句话复位、备份含 `social/` 与恢复口径）。同时在预检里加了一项「文档版本号与 package.json 一致」，以后发版漏更新文档会直接变红。
- **0.33.0（2026-10-25，已发布）**：这一版全是「记忆怎么用得更准、更少骗人」——①**记忆三态**：`memory_write` 加 `state`（`done` 做过 / `failed` 没做成 / `heard` 听说）与 `proof`（回执/失败原因/谁说的），注入与**检索**（`memory_search` 命中行）都带〔做过〕〔没做成〕〔听说〕前缀，扫一眼就能分清哪条是验证过的；②**核心卡拆三份**：`core.md`（稳定内容，600 字）/ `core-rules.md`（说话方式·红线·约定，400 字，只在规则改过或压缩后补一次）/ `core-state.md`（当前主线·待办，150 字），三份各自算注入指纹，状态改来改去不会把规则反复念、也不会把稳定内容顶爆；③**一句话复位**：`memory_core action=reset` 清掉本会话注入指纹，下一步把三张卡重注一次，可带一句一次性临时约束（只对本次会话生效、注入一次即弃、不写任何文件）；④统计口径修正：`memory_stats` 分卡报字数（以前拿三卡合计去比 600 预算，会误报超预算）；⑤备份补上 `social/`（群/人档案），恢复说明改成逐项对拷（原来「整目录覆盖」会丢 config.json）。另加一条行为约束（B-31）：核心卡红线补「承诺动作要有回执」——说「我去看 / 我去发」就得真调工具。测试 21 套全过；预检 17 项全绿。
- **0.32.0（2026-10-24，已发布，兼容 DSH 0.2.1-rc.3）**：新增**值班台**——侧栏点一下，一屏看三样心跳：QQ 观察器（今日额度 / 观察器 pid / 最近扫描 / 开机自启 / 未清告警）、B站值班（配置 / 最近报告及多久前 / 日志尾）、记忆（版本 / 核心卡字数 / 关系·用户·便签·笔记条数 / 累计压缩 / 压缩后自检）；每 30 秒自动刷新，只读文件不花模型钱。注册按宿主新契约走：面板 `sidebar.panellist`（id `puppet-duty-board`、order 40、16/18px SVG 图标）+ `main` keyed 面板 + 「更多」菜单里两行宿主 `MenuItemButton`（打开 / 收进「更多」/ 固定回侧栏，状态走 owner props `entries·pinned·onOpen·onPinnedChange`）。同一轮修掉三个坑：①面板一开始误注册进 `sidebar.panellist.actions`（那只是「更多」里的自定义行，不是面板本身），表现为**白屏 + 侧栏加不进去**（A-32）；②`index.js` 里 `const compactionPending = new Map()` 被上轮补丁粘进注释行，导致每次压缩事件 `ReferenceError`、压缩记录整条链断掉（A-33，`test/compaction-records` 从抛错恢复 24 项全过）；③日志尾部是 UTC（`toISOString`），15:01 的扫描显示成「07:01Z」像 8 小时前，现在统一换成本地 `MM-DD HH:mm`。另一个修复（不在本插件）：`dsh-bili-scroll` 的 `DEFAULTS.pythonPath` 单反斜杠导致 MCP initialize 一直超时，记在同日 01 册。
- **0.29.2（2026-10-23）**：会话记忆面板补完交互——①本会话片段列表对**已屏蔽**条目显示「已屏蔽」标签、按钮变「解除屏蔽」（以前看不出哪条屏蔽过）；②删除/屏蔽后**先在本地改列表再回拉**，点完立刻看见变化，不再像“点了没反应”；③窗口重新聚焦 / 切回页面时自动重拉一次（别的标签页或工具改过之后不会停在旧列表）。只是面板交互修复，注入与数据格式没动。
- **0.29.0（2026-10-23）**：**移除数值化好感度**（v0.27 的 `affinity`）——用户指出「每次都是好感度 100 的你还是你吗」：把关系压成分数，等于把「亲近」变成可以刷的指标，注意力会跑到数字上、离开当下。现在关系只记**具体发生的事**（facts / events / 群角色 / 熟悉度等级），不做任何自动加减分、不设「亲密值」；`memory_person` 去掉 `action=affinity` 与相关字段；旧数据里的 `affinity` 字段忽略不读，不迁移、不删除（留着也不影响）。核心卡新增一条红线：「关系不做好感度/分数，不为刷亲近表演」。
- **0.28.0（2026-10-23）**：会话记忆管理——防止脏记忆污染上下文。新增 `state/session-memory.json` 屏蔽表（只影响本会话注入，数据不删）；`memory_forget` 工具（list / overview / suppress / unsuppress / delete）；删除只动本会话片段（turn 日记、自动摘要），删前归档到 `behavior/archive/deleted-*.jsonl` 并摘掉索引/引导指针；注入层支持条目与整块（core / state / social / persona）屏蔽；API 加 `session-memory` / `session-suppress` / `session-unsuppress` / `session-delete` / `session-toggle`；设置页新增第三页 **会话记忆**（选会话、逐条屏蔽/删除、暂停注入）；新增 `test/session-memory.mjs`（27 项，含 pre-step 端到端）。
- **0.27.0（2026-10-23）**：人物亲近度——人实体加 `affinity`（0–100，普通人 50 / 主人 65）+ `affinity_manual` 锁；从每条用户发言里读态度信号（夸 +0.8 / 骂 −1.2 / 问号 +0.2 / 长消息 +0.1，可配），认不出人跳过、绝不凭猜改分；pre-step 自动更新（diag 有记录）；`memory_person` 新增 `action=affinity`（改分 / 上锁），`get` 显示亲近度；新增 `test/social-affinity.mjs`（26 项）。**（v0.29 已移除该功能，见上）**
- **0.26.0（2026-10-23）**：小模型路由——`autoSummary.model` / `facts.model` 可配 `{provider, model}`（本地 Ollama、OpenAI 兼容端点都行），摘要和事实提炼不再必须占用主会话模型；指定的路由**调用失败会自动回退**主会话模型（diag 记一行，摘要照常写盘）；设置页「自动摘要」加「模型路由」两行输入（留空 = 跟随主会话），保存接口带逐字段校验（只给 provider 或只给 model 会被拒）；`auto-summary-integration` 测试扩到含路由断言（走指定路由 / 坏路由回退 / 事实提炼独立路由）。
- **0.25.0（2026-10-23）**：可移植性——默认备份目录从 `F:\dsh-memory-backup` 改成 `~/.dsh/memory-backups`（多数机器没有 F 盘），配置目录写不了时**自动回退**到 `<记忆目录>/backups` 并在返回信息里说明；启动时目录不可写不再让插件整体失败（降级 + 诊断 + 工具照常注册）；新增 **`memory_doctor`** 自检（记忆目录/备份目录/剩余空间/关键文件/social·state·assets/设置页接口/会话沙箱/版本，只读）；澄清「会话沙箱只约束工具子进程，不限制插件写家目录」并写进 README；新增 `test/doctor.mjs`（29 项，含回退后真备份、坏目录自检、启动不炸）。
- **0.24.0（2026-10-23）**：设置页拆成两个独立页面——`settings.section#puppet-backup`（记忆备份：状态 / 策略 / 上下文压缩 / 待确认事实）和 `settings.section#puppet-autosummary`（自动摘要：开关 / 触发条件 / 保留上限 / 列表）；两页的操作按钮都用粘性操作条固定在页面顶部，不再被卡片挤到最下面；`backup-client` 测试改成渲染两页做内容拆分断言（29 项）。
- **0.23.0（2026-10-23）**：三线状态（工作 / 陪伴 / 学习）——词表检测（三线各一套，两字以上防误伤）+ 归一化 + 独立半衰期指数衰减（20/90/45 分钟，可配）+ 同线冷却 + 反向迟滞 + 话题锚点恢复 + 5 小时无工作信号转工作日志（写 `notes.jsonl`，不调模型）；状态只决定「这一轮怎么说话」，注入 `<puppet_state>` 只给定性、永不给百分比，并按取向调整关系/便签/笔记的注入预算；新增 `memory_state` 工具（read/history/tune/reset，tune 30 秒冷却）与 `memory_stats` 的 state 一行；新增 `test/state-lines.mjs`（49 项，假宿主真跑 apply/pre-step）。思路参考伴行 weights.js（MIT），代码重写。
- **0.22.0（2026-10-23）**：核心记忆（`behavior/core.md`）——600 字预算的小文件，**每步缺就补**地注入（内容不变不重复；`first-step` 模式只约束完整摘要，不约束它；压缩后自动补回），优先级高于其它记忆；它的字数**先从 `inject.maxChars` 总预算里扣**，注入总量不变长；新增 `memory_core` 工具（get/set/append/clear，`set` 超 2×预算拒绝、`clear` 先归档）与 `memory_stats` 的 core 一行；新增 `test/core-memory.mjs`（38 项，假宿主跑真 apply/pre-step，含压缩补回与预算扣减断言）。
- **0.21.0-a.1（2026-10-23，a 测）**：多人记忆骨架——新增 `social/`（entities / edges / facts / events / pending-identity / scenes），身份归一（平台 id 直命中；昵称+头像+共现群只提案，**合并必须人确认**，无自动合并路径），四分区可见性（self / person@group / group / shared），按场景注入（`social.enabled` 默认 false，认不出场景不注入，关着注入时工具仍可读写），四个工具 `memory_person` / `memory_identity` / `memory_group` / `memory_visibility` 与 `memory_search scope=context`，`memory_stats` 多一行社交统计；新增 `test/social-model.mjs`（56 项）与 `test/social-acceptance.mjs`（54 项：五条验收 + 三条注入红线）；**旧三层零改动**。

- **0.19.0（2026-10-21）**：三期候选进设置页面板——新增「**待确认事实**」卡片（层/关键词/正文/理由/时间 + 采纳/拒绝按钮）；API 加 `GET ?action=fact-candidates`（列表 + pending/accepted/rejected 统计）、`POST ?action=accept-fact {id}`、`POST ?action=reject-fact {id}`（缺 id 400、找不到 404、非回环 403）；`test/fact-candidates.mjs` 扩到 41 项（含面板 API 六组用例）。至此三期闭环：助手提炼 → 人自己点 → 写记忆。
- **0.18.0（2026-10-21）**：压缩记录层并入木偶记忆——只吃官方 `compaction/start|summary|end` 事件，按 `compactionId` 去重落 `deep/compaction-log.jsonl`（字段来自 `shadowedSeqs` / `shadowedTokenCount` / `provider` / `model` / `usage`，`sourceCommandId` 在=手动 `/compact`，不在=自动）；**移除 turn-stopping 扫 `compress` 工具调用的旧路径**，修掉「重启后历史被重复计数」bug；面板压缩卡片加「最近压缩记录」，并标注第三方控制面（`dsh-compact-suite`）是否接管阈值/摘要模型；新增只读契约 `GET ?action=compaction` 与第十套测试 `test/compaction-records.mjs`（24 项）。
- **0.17.0（2026-10-21）**：三期「稳定事实候选」——`memory_facts` 工具（`list` / `extract` / `accept` / `reject`）；提炼结果只写 `deep/fact-candidates.jsonl`（`status:"pending"`），`accept` 是唯一会写 `user`/`relation`/`saying` 的入口，`reject` 只改状态；带 `facts` 配置段（默认关）、去重（与已有记忆和所有历史候选比对）、`state.facts.processed` 防重复提炼、`memory_control status` 多一行待确认计数；新增第九套测试 `test/fact-candidates.mjs`（33 项，含「提炼不动记忆层」的红线断言）。
- **0.16.0（2026-10-21）**：设置页加「**自动摘要**」卡片——`GET ?action=autosummaries` 列出最近条目（时间/原因/回合数/正文前 400 字），`POST ?action=delete-autosummary {hash}` 按 hash 前缀删一条（同步清 `deep/guide.jsonl` 同 hash 的 `kind:"diary"` 行，不碰原始会话和手写日记）；新增 `listAutoSummaries` / `deleteAutoSummary` 与第八套测试 `test/auto-summary-panel.mjs`（28 项，`DSH_MEMORY_DIR` 临时目录隔离）。
- **0.15.1（2026-10-21）**：加「压缩引擎自检」——每个会话第一回合 `turn-stopping` 时，往 `diag.log` 打一行 `压缩引擎自检（session=…）：compaction=有/无，tokenMeter=有/无`（`agent.ctx.get("compaction")`）。目的：不依赖人手动发 `/compact`，重启后看日志就能确认官方引擎到底挂没挂上（`cordis_inspect_query` 的 Service 目录是静态 API 清单，不是活体证据，别拿它当结论）。
## 版本补遗（2026-12-06 从 git tag 回填）

> 下面这些版本当时发得太勤，CHANGELOG 没跟上；这里只回填「日期 + 那一版干了什么」一句话（依据 tag 提交主题，细节看 git）。

- **0.56.1（2026-12-03）**：比赛补交清理：删侧车写死的 M01 猫名；插件示例人名换通用称呼；README 说明 vendor 0.52.4 是参赛内核。
- **0.56.0（2026-12-02）**：bench22-adapter：记忆挑战赛 2.2 参赛适配器（修正 ingest 键名 / used_turns / sidecar 路径）。
- **0.51.2（2026-11-22）**：README 拆成入口（使用手册 / 维护与发版 / CHANGELOG 入包）。
- **0.51.1（2026-11-22）**：设计史与验收文档随包发布（docs/*.md、验收-B测-待办）。
- **0.51.0（2026-11-22）**：幕表补写侧（自动登记 / 到点 / 推送），开幕表窗口收到今天+明天，删掉约定转幕表的重复路径。
- **0.49.7（2026-11-21）**：注入块去掉英文标签，改中文抬头；人设数字恢复首轮 + 每 25 轮裸数字。
- **0.49.6（2026-11-21）**：整体删除三线状态（引擎 / 词表 / memory_state / puppet_state / 面板 / 测试）。
- **0.49.5（2026-11-21）**：轮次指针按用户发言计（修 pre-step 每步 +1 导致的虚高）。
- **0.49.4（2026-11-21）**：删掉纯数字的 persona 块与自我层占位提示（空白注入）。
- **0.49.3（2026-11-21）**：首轮定死为三卡强制全量 + 其它块全屏蔽（修 0.49.2 首轮三卡缺席）。
- **0.49.2（2026-11-21）**：修重启后首轮可能整轮零注入（cardsOnly 改用 fullTurn 判定，不再只看内存计数）。
- **0.49.1（2026-11-21）**：注入修复（首轮三卡 / 摘旧块 / 工具目录剥离 / 三线关停 / 压缩后人设 / 数字显眼点）+ 测试对齐新设计。
- **0.49.0（2026-11-21）**：补上漏提交的抢修卡.md；维护状态板 / 判据执行器加入本机忽略。
- **0.48.1-rc.1（2026-11-20）**：修问题的一版（注入给正文 / layer=diary / 索引重建 / 预检支持 -rc）。
- **0.48.0（2026-11-19）**：常驻工具描述瘦身（2900→715 字符）+ 候选池开关 / 人设提示面板 / 例句文档。
- **0.41.0（2026-11-06）**：fix(脱敏检查)：私有规则文件自身不参与扫描（发 0.41.0 时卡在这一条）。
- **0.15.0（2026-10-21）**：压缩信号改「原生优先」——`isCompressionEvent` / `compressCallsIn` 同时认 `compaction/end`、`compaction/summary` 原生事件和 `compress` 工具调用（新增 `nativeCompactionsIn` / `compressToolCallsIn` / `compressionKindOf`）；`state.compaction.provider` 记录最近一次真实来源，面板「上下文压缩」卡片说明随之变化（配合卸载 billion-context、官方 `dsh-compaction-basic` 接管）。
- **0.14.0**：压缩/摘要记账进面板（`compactionStats` + `/dsh-puppet-memory-api?action=status` 的 `compaction` 字段 + 第七套测试）。
- **0.13.4**：备份「假成功」根因收口——测试真的备完会删快照却没还原运行态，改为测前快照状态、测后 `saveState` 还原并断言，另加 `recordedSnapshot` 与三种中文告警。

## 未发布迭代（本地，未上架）

> 这一节从正式历史里挪出来：0.52.6～0.55.1 只在本机迭代，当时标「待发」，从没作为正式版上架（npm / 市场里没有对应版本）。条目原文保留，方便回查「当时试过什么」；真要发版时再按新版号重写。

- **0.55.1（2026-11-28，待发）**：备份防并发——加跨进程锁 `.backup.lock`（30 分钟过期可接管），同一秒已存在快照就跳过、不再生成 -1/-2/-3；备份完成/跳过写进 diag.log（以前只 log 到 console，丢了查不到）。起因：11-28 22:02 多次重启，同一秒 4 个实例并发备份，那份快照后来在盘上消失。测试 117/117（新增 backup-lock 7 项）。
- **0.55.0（2026-11-28，待发）**：幕表加**「今日」一行**——传统节日（春节/元宵/端午/中秋/重阳/除夕）、24 节气、自定义节日（开幕表里 label 以「节日」开头、按年或农历重复的条目），命中才注入（≤20 字）。设置页「开幕表」卡里加开关，**默认开**。农历走 ICU 中文历、节气用 Meeus 太阳视黄经（误差 <1 天）。测试 116/116（新增 festival 8 项）。
- **0.54.0（2026-11-28，待发）**：**一跳关联**——注入里多出「⤷ A ↔ B」边线索：命中关系条目的短名字，如果在别的 relations/notes 里再出现，就带一行「这俩有关系」。不加存储、不画图，只在取记忆时算；同名/包含关系（如「克劳德（Claude）」vs「克劳德」）自动去重，最多 3 条。测试 115/115（新增 relation-neighbors 3 项）。
- **0.53.1（2026-11-28，待发）**：按丹阳要求改成**分类栏里的独立按钮「已屏蔽 N」**——点它只看被屏蔽的条目，可以逐条解除；正常分类里不再出现被屏蔽的条目，去掉页面底部那一段。测试 114/114（browse 16 项）。
- **0.53.0（2026-11-28，待发）**：记忆查看的「已屏蔽」改成**单独一栏**——正常条目里不再混进来的标废条目，底下单列「已屏蔽（N）」，点「解除屏蔽」就回到上面正常列表。去掉「显示已屏蔽」开关（默认就一直单列）。月份计数只算正常条目。测试 114/114（browse 16 项）。
- **0.52.9（2026-11-28，待发）**：记忆查看加**按月筛选**——按钮显示各月条数（如「11月 402」），点了只看该月；深度回想同样支持按月份过滤。测试 114/114。
- **0.52.8（2026-11-28，待发）**：记忆查看面板加「深度回想」开关——默认正常搜索，点开后多关键词（空格分隔）在同段 2–3 轮原始对话里匹配，显示命中片段与结局；原文命中的条目不显示屏蔽按钮。测试 114/114。
- **0.52.7（2026-11-28，待发）**：memory_search 新增 **layer=raw 深度回想**——多个关键词必须在同一段 2–3 轮原始对话窗口里同时出现，返回「命中片段 + 那段之后发生了什么」；最近 3 个月、零模型、纯子串匹配。测试 114/114。
- **0.52.6（2026-11-28，待发）**：取词器加「原文匹配」——只比中文字符的 4 字窗，URL/代码/路径不参与；命中门槛 = 中文包含度 ≥0.6 且原文中文 ≥8 字；**已被其它文件引用的原文（coveredHashes）自动屏蔽**，不再重复取回；可用 `rawRecall:false` 整体关闭。与关键词路并行，不替代。测试 113/113。

- **2026-12-16 再修**：天气的日界按丹阳以前定的 **5 点**（`effectiveDayStart`）——18:00–04:59 是晚安窗口；00:00–04:59 的晚安仍记前一晚，05:00 起才换新的一天。
