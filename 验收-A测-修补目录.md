# A 测 · 修补目录（只增不删）
> **对外发布版**：已按 B-18 去掉内部痕迹——具体 commit 号、本机 `.bak-<日期>` 路径、账号/消息 id/群号都已脱敏；「现象 / 修法 / 怎么验 / 回滚」四列保持原样，修补史本身照发。


> 规矩：**已修的问题不写进 B 测手册，但必须留在这里**。留目录是为了万一改错了能返工——删掉它，等于把回滚依据也删了。
> 每条都写清「怎么验」和「怎么回滚」；只写"已修复"三个字的不算条目。

## 0.29.2（2026-10-23）

> **影响面列（2026-10-25 加，学自沈飞对苏-27 的规矩：成熟设计任何原始修改都要慎之又慎）**：
> 每条修补先判影响面，再决定验证强度——
> 〔数据〕动了存储/字段/落盘格式 → 备份→迁移→能读旧格式→回滚不丢；
> 〔接口〕动了工具、参数、返回、注册槽位 → 老调用方兼容性；
> 〔默认〕动了默认开关/注入节奏 → 变更说明单列；
> 〔无〕文档、注释、内部重构 → 常规验证。
> 现有条目的影响面是按内容**回填**的（不是当初就标），判错以实际改动为准；**新条目必须自己填**。

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-59 | 2026-10-25 12:0x：扫码登录被腾讯拒绝（提示快速登录需要额外验证），但**同一账号在手机上能正常使用**——说明封的不是账号，是这台机器上的客户端（注入式 NapCat 被标记）。此前按「账号风控」处理，方向偏了 | 〔无〕 | ①不再重试：清掉 QQ/NapCat 进程，`PAUSE.json` 延到 2026-10-28 12:00（观察器/看门狗/qq-boot/计划任务全部不动登录）；②处置顺序写进抢修卡 E 节第 9 条：先查手机 QQ 的「登录设备管理」，删掉可疑 PC 记录、下次登录时手机点允许；还不行就停，别反复扫；长期仍拒再考虑换客户端或换号 | PAUSE 生效期间 `qq-boot` 直接打印「已暂停…本次不拉起 NapCat」；进程表中无 QQ/NapCat；抢修卡三份副本 md5 一致；判断依据写死为「手机能正常用 = 账号没问题 = 别往换号方向折腾」 | 删 `PAUSE.json` 即恢复尝试；抢修卡改动可用 git/回滚包取回 |
| A-58 | B-08「会话记忆面板 17 项真机点击验收」一直挂着，清单是 **0.30 布局**时代写的（`点击验收清单-0.30.md`），而面板此后改过多轮，清单里的「三块分组 / 一行一件事」等描述早已对不上；再按它点一遍等于验一个不存在的界面 | 〔无〕 | **作废该项**（用户 2026-10-25 11:3x 选「作废」）：删掉 `点击验收清单-0.30.md`，从 B 测待办里移除 B-08 行，并把 B-09 的依赖从「B-03、B-08」改成「B-03」。理由：该面板自 0.30 起就在日常使用，期间的修补（A-01 / A-02 / A-16 等）都是点着它发现的，实质验收已覆盖 | B 测待办里已无 B-08 行；`点击验收清单-0.30.md` 已删（需要时从 git 历史取回）；B-09 依赖只剩 B-03；仓库与 Gitee 已同步 | `git revert` 该提交可恢复清单与 B-08 行 |
| A-57 | 包里同时有两份「人话文档」：`给人类的说明书.md`（0.33 重写版）和 `怎么用-给大肥鱼.md`（0.29.1 老版，安装方式还是「二选一」）。两份讲的装法不一致，读者不知道该信哪个——这是同一类问题第三次出现（前两次分别是说明书与 README、A 目录与对外语气） | 〔无〕 | **合并后删掉老文档**：①老文档里说明书缺的内容并进说明书——默认事项表补「三线状态」一行、FAQ 补「觉得它太吵」、新增「七、数据在哪、单个功能怎么关」（配置开关表 + 数据位置表），原「边界/命令行」两节顺延为八/九并同步交叉引用；②删除 `怎么用-给大肥鱼.md`，从 `package.json` 的 `files` 移除；③README 与说明书里对该文件的引用一并清掉；④外置副本（`~/.dsh` 与桌面）同步 | ①说明书九节结构完整（一装 / 二看到什么 / 三默认 / 四日常 / 五常见问题 / 六出问题找谁 / 七数据与开关 / 八边界 / 九命令行）；②三份副本 md5 一致；③`package.json files` 已无老文档；④profile 副本同步且旧文件已删；⑤仓库与两个远端（GitHub / Gitee）都已推送（`c0e03d6`）。**注意**：0.33.0 的发布资产里仍是旧的两份文档，这次合并要等下一个版本（0.33.1）才进包 | `git revert` 该提交即可恢复老文档与其引用 |
| A-56 | A-55 的停机开关**只堵住了两个入口**：观察器和看门狗认 `PAUSE.json`，但拉起 NapCat 还有第三条路——计划任务 `DSH-QQ-Boot-30min`（每 30 分钟，跑启动目录里的 `dsh-qq-boot.cmd`）和 `DSH-QQ-Boot-logon`（登录时），它们直接调 `qq-boot.mjs`，**不认 PAUSE**。结果停机期间 QQ 又被自动拉起一次（2026-10-25 11:18 boot.log 可见），风控冷却白停 | 〔无〕 | 把 PAUSE 检查加到**最底层入口** `qq-boot.mjs` 的 `main()` 开头：PAUSE 有效时打印「已暂停…本次不拉起 NapCat」并直接返回。这样无论谁调用（计划任务 / 登录任务 / 人手动 / 看门狗），都拉不起来；观察器与看门狗原有的检查保留作双保险 | **实测**：PAUSE 有效时手动跑 `node qq-boot.mjs`，输出「已暂停（设备风控冷却，用户定 12:00 再登录），恢复时间：2026-10-25T12:00:00+08:00——本次不拉起 NapCat」，进程表里没有新增 QQ/NapCat；`node --check` 通过；停机期间被拉起的那套进程已清理 | 删掉 `qq-boot.mjs` 里读 PAUSE 的那段即回到「不看停机标记」的旧行为（不推荐，30 分钟任务会继续拉） |
| A-55 | 2026-10-25 00:46 扫码登录成功，**01:43 就失效**（不到一小时），NapCat 自动弹新二维码，观察器连续失败 50 次。用户判断是**腾讯设备风控**。风险在于：观察器每失败到阈值就会自动拉起 NapCat（=再试一次登录）、看门狗也会拉 `qq-boot`，**反复重登只会让风控更重**——需要一套「整体停机」的开关 | 〔无〕 | 两个脚本都认 `~/.dsh/qq-watch/PAUSE.json`：①`qq-watch.mjs` 主循环先读它，存在且未过期就只写心跳、不扫描、不重启 NapCat（每 10 分钟记一条日志）；②`watchdog.mjs` 开头读它，存在就只跑技能检查、不巡检不拉 boot。文件格式 `{"until":"<ISO>","reason":"..."}`，到 `until` 自动失效（不用记得来删） | **实测**：写入 `until=2026-10-25T12:00+08:00` 后，看门狗输出「已暂停（腾讯设备风控…），本次不巡检、不拉 qq-boot」，观察器进程已停（`watch.log` 最后一条停在 01:54:41），NapCat/QQ 进程全清，`OneBot` 不再被反复重试；两个脚本 `node --check` 均通过。**未实测**：`until` 到点后自动失效是否让流程恢复（要等到 12:00） | 删 `PAUSE.json` 即恢复正常巡检；删掉两个脚本里读 PAUSE 的那几行即回到「没有停机开关」 |
| A-54 | 发版/提 PR 的几个脚本里**硬编码着明文 GitHub token**（`ghp_...`）：`release-gh-0.32.0.mjs`、`submit-market-pr.mjs`、`update-market-entry.mjs`、`trigger-market-ci.mjs` 各一份，改一次要改四处，泄露一次就全丢 | 〔无〕 | 新增 `<本机路径>`：`readGhToken(explicit?)` 依次取「显式参数 → `GH_TOKEN` 环境变量 → `~/.dsh/gh-token.txt` 的第一行非空」，都没有就抛出带处置说明的错误。四个脚本改成 `import { readGhToken }` 后调用，脚本内不再出现任何真 token（`submit-market-pr`/`update-market-entry` 仍支持命令行传 token，走显式参数那条） | ①`grep ghp_FQPU...` 扫整个 release 目录 → 无命中；②五个文件 `node --check` 全过；③实跑 `submit-market-pr.mjs --dry-run`：能正常读到 token 并完成前置检查（upstream main sha、条目文件、仓库年龄 1.82d 达标），证明读取链路通；④token 现存于 `~/.dsh/gh-token.txt`（单行，不进仓库、不进 release 目录） | 把 token 写回脚本即回到旧行为（不推荐）；`_gh-token.mjs` 可单独删（四个脚本会随之报错） |
| A-53 | 用户 2026-10-25 告知「**每周一** 3 点路由器会自动重启一次」——那几分钟断网会让观察器连续失败、发「⚠️ 连续失败 N 次」私聊，恢复后再发一条「✅ 已恢复」。半夜两点多说这两句等于叫人起床，而且是**预期内**的事，不该当故障 | 〔默认〕 | `bridge/qq-watch.mjs` 加静默窗口：①`WATCH_QUIET_WINDOWS`（默认 `1 03:00-03:20`＝**只在每周一凌晨**；格式 `星期 时:分-时:分`，ISO 1=周一…7=周日，省略星期＝每天，可逗号分隔多个）内的扫描失败只记日志——不落 `alert.json`、不发私聊、**不重启 NapCat**（网络断着重启没用，还可能把登录态弄掉）；②整段失败都发生在窗口里时，恢复也不发通知（`quietEpisode` 标记）；③窗口逻辑支持跨零点区间 | **逻辑自测**：周一 03:05 / 03:19 判为静默，周一 03:25、周二 03:05、周一 15:00 都不静默；`node --check` 通过。**实跑**：观察器已重启（pid 3556），心跳 00:54:34、`scans:2 failures:0`，语料继续增长。**未实测**：真正等到凌晨 3 点路由器重启那一下（要等下一个周三），届时看 `watch.log` 是否只有「静默窗口内，只记日志」而没有告警 | 删掉 `inQuietWindow` 相关几行、或把 `WATCH_QUIET_WINDOWS` 设成空串即回到「任何失败都告警」 |
| A-52 | 2026-10-25 00:3x QQ 掉线，`qq-boot` 跑了三次都没起来：OneBot 3000 不监听、WebUI 一度也不通。直接跑 `start-napcat.bat` 看日志才看清：**快速登录「登录态已失效」→ 自动走密码回退 → 需要验证码 `ti.qq.com/safe/tools/captcha/sms-verify-login`**，而那条路早在 A-23 就验过是死路（桌面浏览器空白 SPA、没有短信选项）。也就是说 `<凭证文件>` 又把启动带进了这条死胡同 | 〔无〕 | 把 `run/<凭证文件>` 改名成 `<凭证文件>`（保留文件，不删），重启 NapCat → 日志出现 `[login.env] not found, will fallback to QR login`，二维码存到 `run/cache/qrcode.png`，WebUI 也能看大图；扫码即在线。抢修卡 E 节补第 6 条写清这个现象与处置（三份副本同步） | **实测**：改名重启后日志出现 fallback 提示并生成二维码；手机扫码后 `get_status` = online/good、`get_login_info` 返回小号账号与昵称；`send_private_msg` 返回消息 id（已脱敏，排除假在线）；观察器 `failures` 从 50 归零、心跳恢复，并自动发出「✅ 观察器恢复了（之前连续失败 50 次）」告警 | 把 `<凭证文件>` 改回 `<凭证文件>` 即恢复旧的「先试密码」行为（不推荐，会再撞短信验证） |
| A-51 | A-44 在「记忆备份」设置页底部加的那行「说明书放在插件目录之外…」，用户 2026-10-25 看完说「这句说明书描述可以不用了」——设置页是干活的地方，这种固定不变的说明放这里只占位置 | 〔无〕 | 删掉 client.js 里那行 `h(NOTE, …)`（连同注释改成「为什么撤掉」），设置页恢复成只有备份策略/状态/压缩/待确认事实四块。外置说明书本身不动（A-44 的外置部分、A-50 的演练都还成立，只是不在 UI 里重复指路） | `node --check client.js` 通过；`grep` 确认已无那行 NOTE（只剩说明为什么撤的注释）；profile 副本 md5 与源码一致。**生效待下次重启**；重启后打开 设置→记忆备份，页面底部不应再有那段灰色说明 | `git revert` 该提交（回到 A-44 那版，页底重新出现那行说明） |
| A-50 | **B-40 演练实测**：把 `profiles/desktop/node_modules/dsh-puppet-memory` 改名，模拟「插件装坏、目录读不到」，只凭外置说明书操作。三步里「查日志位置」「重装」都通，但**「恢复备份」这一步文档写错了**，还顺带查出备份本身有缺口：①说明书说「用最新 snapshot-* 目录覆盖回 ~\.dsh\memory」——快照结构不是镜像，`config.json` 在 `config/` 子目录里、`runtime.json` 对应 `state/runtime.json`，整目录盖回去等于**丢配置**；②备份压根没包含 `social/`（群/人档案），旧快照里也没有，恢复后多人记忆整层消失，而 `memory_stats` 的「备份内容」也没提它 | 〔数据〕 | ①`backupNow` 补 `social/`（`socialPaths(MEM_DIR).dir` 存在才拷），`memory_stats` 的备份内容按实际是否存在列出 `social/`；②说明书第六节改成**逐项对拷表**（behavior/deep/array/assets/social → 同名目录；`config\config.json` → `memory\config.json`；`config\runtime.json` → `state\runtime.json`），并写明「别整目录盖」；抢修卡第 3 条同步改成同样口径（三份副本都改） | **演练实测**：改名后只读外置说明书 → ①抢修卡与 `qq-watch/watch.log` 都在（查日志这步成立）；②最新快照 `snapshot-20261024064501`（78MB）里 `behavior/core.md`、`config/config.json`、`config/runtime.json` 齐全；③源码目录 `<本机路径>` 在，按说明书第 1 步复制回去后 md5 一致、preflight 17/17、坏目录已删。**修补验证**：`test/backup-api.mjs` 49 项全过（新增「快照含 social/」），其余 20 套全过；说明书三份、抢修卡三份 md5 各自一致 | `git revert` 该提交；说明书/抢修卡从 git 历史或回滚包取回旧版 |
| A-49 | 旧图标是「深蓝圆徽章 + 斜切夜海 + 一条无帆小船」，24/32 尺寸下船基本看不见，占着视觉位置却没有辨识度（B-42，2026-10-24 用户：「把船删了，标志留着，反正也不明显」） | 〔数据〕 | 换成 v5 的 **B5 版**：深蓝圆徽章 + 细线外环，内容是「上半荷叶边（女仆）+ 下半齿轮（人工智能）」的米白徽记，中间留空露深蓝底；去掉船与海面。`icon.png` 用 512×512 RGBA 替换，profile 副本同步；README「图标」一节重写（不再描述船，写清徽记寓意、三个候选与选型理由） | ①`icon.png` 512×512 RGBA，与 `assets/icon-draft-v5/icon-B5-512.png` 字节一致、profile 副本 md5 一致；②`package.json` 的 `files` 仍包含 `icon.png`（会随包发布）；③小尺寸 24/32/64 由 B5 生成本地可查（`assets/icon-draft-v5/`）；④preflight 通过（当时 npm 网络抖动 16/17，其余全绿，与本次改动无关）。**待肉眼确认**：插件列表里的图标是否已换成新版（需宿主重启后加载） | `git revert`；旧图标在 git 历史里，`git checkout <commit> -- icon.png` 可还原 |
| A-48 | `memory_stats` 说「behavior/core.md: 619/600 字」，看着核心卡超预算了——实际三份文件是 310 / 187 / 116，**每张都没超**。根因：A-36/A-37 把核心卡拆成三份后，统计那行仍拿 `coreInjection().length`（三张卡合起来的长度）去比 `core.budget`（600），口径错了，报表在骗人 | 〔数据〕 | `buildStats` 改成分开报：`behavior/core.md` 只报 `coreText.length/600`，另加两行 `behavior/core-rules.md: N/400`、`behavior/core-state.md: N/150`（各自超预算才标「已截断」）。不动注入逻辑，只改报表 | `test/core-memory.mjs` **83 项全过**（新增 2 项：核心卡那行报的是它自己的字数、规则卡与状态卡各有一行）；其余 20 套全过；真实记忆统计应为 310/600 + 187/400 + 116/150 | `git revert` 该提交（回到只报一行、且用合计长度的旧版） |
| A-47 | 行为跑偏了只能靠用户打一大段话纠正，或者干脆重开会话清空上下文——没有「一句话把助手拉回来」的口子（B-47，2026-10-24 从别人的角色卡里借来的手法：那边的【锚定】【复位】【重载】就是干这个的） | 〔接口〕 | `memory_core` 加 `action=reset`：①清本会话四个注入指纹（core / rules / core-state / 三线状态）和整体摘要指纹，下一步三张卡全部重注一次；②`text` 可选，作为**一次性临时约束**：下一步以 `<puppet_reset>` 块注入一次即删，不写任何文件、不影响其它会话；③工具 schema 与描述同步（action 枚举加 reset，text 说明补 reset 用途）。只动内存里的指纹表，文件一个字节都不改 | `test/core-memory.mjs` **81 项全过**（新增 10 项：无会话时明确拒绝、复位前三张卡不重复注入、复位后核心卡与规则卡重新注入、不带 text 时没有 `<puppet_reset>` 块、带 text 时回执带上它、临时约束只注入一次、第二次不再注入、临时约束没写进任何核心卡文件）；其余 20 套测试全过；profile 副本 md5 与源码一致；preflight 17/17。**生效待下次重启**（宿主启动时装配插件） | `git revert` 该提交；或删掉 memory_core 里的 reset 分支与 pre-step 的 resetNote 几行，即回到「没有复位」的旧行为 |
| A-01 | 会话记忆页里被屏蔽的条目没有「已屏蔽」标记，看起来跟正常条目一样 | 〔接口〕 | `client.js` 渲染时按 `suppressedSet.has(it.hash)` 打标签，按钮切成「解除屏蔽」 | 点「屏蔽」→条目标签变橙、按钮变「解除屏蔽」 | `git revert` 该提交 |
| A-02 | 点「删掉」后条目还留在列表里，像点了没反应 | 〔无〕 | 先本地乐观删除，再 `await load()`；另加 `focus` / `visibilitychange` 重拉 | 点删掉→立刻消失；切走再切回→不残留 | `git revert` 该提交 |
| A-03 | （服务端）怀疑删除接口本身没生效 | 〔接口〕 | 查过：注入测试会话→GET 可见→POST `session-delete` 返回 `{ok:true}`→GET 为空；响应 `Cache-Control: no-store` | 同上 | 无改动，仅结论 |

## 0.30.0-dev（2026-10-23，本地未发布）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-04 | 面板只看绝对时间，判断不出片段新旧 | 〔接口〕 | 加 `relTime()`：刚刚/N 分钟/N 小时/N 天，悬停看绝对时间 | 清单 #2 | `git checkout client.js`（改前副本见 profile 副本） |
| A-05 | 片段多了找不到，列表还是旧→新，最新的在底下 | 〔无〕 | 加搜索框（文字/hash）+「新的在前/旧的在前」切换 | 清单 #3/#4/#5 | 同上 |
| A-06 | 长条目只有 110px 高的小滚动框，看不全 | 〔无〕 | 加「展开 / 收起」，展开时去掉 max-height | 清单 #7 | 同上 |
| A-07 | 点「删掉」一下就删，误点代价大 | 〔无〕 | 二次确认：第一次点变「确认删除？」，5 秒不点自动还原 | 清单 #12 | 同上 |
| A-08 | 整块屏蔽只能手写 `core/state/social/persona`，页面上点不到 | 〔数据〕 | 加整块屏蔽按钮，中文名 + key 双显示，已屏蔽的显示为红色可点解除 | 清单 #10/#11 | 同上 |
| A-09 | 屏蔽列表混着整块和 hash，读不懂 | 〔无〕 | 拆成「整块」「片段」两组，整块显示中文名 | 清单 #10 | 同上 |
| A-10 | 到 100 条上限没有任何提示，以为数据丢了 | 〔数据〕 | 顶部加「最近一条」时间 + 上限提示 | 清单 #1 | 同上 |
| A-11 | QQ 长消息被按 45 字硬切，一句说明被劈成两条 | 〔无〕 | 新 `bridge/split.mjs`：按段落切、单条上限 300、超长才按句切、URL 单独成条 | 发一段含链接的长文看切法 | `git checkout bridge/split.mjs bridge/qq-watch.mjs`（观察器需重启） |
| A-12 | QQ 每次重启都要扫码 | 〔无〕 | `start-napcat.bat` 改为读 `run/<凭证文件>`（`ACCOUNT` / `NAPCAT_QUICK_PASSWORD`），没文件则退回扫码；原脚本已另存备份（按日期命名） | 重启后看日志 `[login.env] loaded`；**密码登录路径尚未实锤验证** | 恢复那份按日期命名的备份 |
| A-13 | 观察器断了 2 小时没人知道 | 〔无〕 | 加失败告警（≥8 次写 `alert.json` + 私聊主人，2 小时最多一条）+ 恢复告警 | 断线时看 `alert.json` 与主人私聊 | 改回 `qq-watch.mjs` 旧版 |

## 0.30.0-dev · 开源过程（2026-10-23）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-46 | A-45 补了 AI 入口文档，但「下次发版还记得检查它」靠的是记性——而这个包历史上已经因为「文件没进 `files`」掉过一次坑（发了但包里没有）。用户 2026-10-24：「加上」 | 〔无〕 | `preflight.mjs` 加第 17 项：①在插件目录里找 `AI-*.md` / `AGENTS.md` 这类 agent 入口文档，没有就红；②有 `package.json` 的 `files` 列表时，逐个确认入口文档在列表里——**没收录等于发出去的包里没有它**，这是最容易漏的一环；③没写 `files` 时视为全发，给提示不报错。顺带把三处写死「15 项」的文档（两个技能 + 抢修卡三份副本）更新成 17 项并写明新增的两项是什么 | **正测**：preflight 17/17（`✅ AI 入口文档：AI-安装指令.md`）。**负测**：临时把 `AI-安装指令.md` 从 `files` 里删掉 → 该行立刻变 `❌ …没进 package.json 的 files：AI-安装指令.md——发出去的包里不会有它`；`git checkout` 还原后 profile 副本 md5 一致、preflight 回到 17/17。**未覆盖**：`files` 没写 / 目录里一份入口文档都没有，这两条分支只做了代码自检 | `git revert` 不了（preflight 在 `<本机路径>`，不在插件仓库里）；把第 7 节那段删掉即回到 16 项 |
| A-45 | 说明书默认「你自己动手装」，但用户 2026-10-24 点破真实情况：「其实我们大部分是懒货，直接把压缩包给 ai，让自己装」——按旧文档写的装法，多数人根本不会读；而且接手的 AI 没人给指令，容易装错 profile / 多套一层 / 不重启就宣称装好了 | 〔数据〕 | 新增 `AI-安装指令.md`（读者是 agent）：①先确认 profile（有多个必须问用户，不许猜）②有旧版先改名再复制 ③复制到位并强调「不许再套一层」+ md5 三件对齐 ④**不要自己杀进程**，等用户重启 ⑤重启后自己跑 `memory_doctor`/`memory_stats` 自证 ⑥四类失败的现象对照表 ⑦红线：不动 `~/.dsh/memory`、不覆盖 config.json、不碰会话原文。说明书第一节改成三种方式，**方式 A = 把压缩包丢给 AI**（放第一位），原三步降为方式 B，命令行指到第八节；`package.json` 的 `files` 纳入该文件；README 顶部说明「读它的是 agent 不是人」 | ①`AI-安装指令.md` 已进包（`files` 校验为 true）；②说明书三份副本 md5 一致（插件目录 / `~/.dsh` / 桌面）；③profile 副本 package.json/README/说明书同步，preflight **16/16**；④内容自检：六节齐（确认前置 / 复制 / 重启 / 自证 / 失败对照 / 红线），每个失败现象都给可执行修法 | `git revert` 该提交；删 `AI-安装指令.md` 即回到「只给人写」的旧版 |
| A-44 | B-40 要求的另一半：说明书外置了，但插件里没有任何地方告诉用户「说明书在哪」——用户得先想到去 `~/.dsh` 翻，等于还是靠记性 | 〔无〕 | 「记忆备份」设置页底部加一行说明：外置路径（`<本机路径><用户名>\.dsh\给人类的说明书.md` + 桌面副本），并指向 `DSH-抢修卡.md`（DSH 整体坏掉时看它）。改动只在 `client.js`，纯文本，不动逻辑 | `node --check client.js` 通过；profile 副本 md5 与源码一致。**生效与肉眼确认待重启**：重启后打开 设置→记忆备份，页面最底部应看到这一行 | `git revert` 该提交（回到没有这行说明的旧版） |
| A-43 | 技能里写死了一堆绝对路径（内置 node 路径、插件目录、`~/.dsh/qq-watch`、`F:` 备份盘）。DSH 一升级、插件一改名、目录一挪位，技能就从「有用」变成「误导」——而且它照样躺在技能目录里被当成可靠知识照做，**比没有这个技能更糟**（用户 2026-10-24 定：「过时，自动失效和告警」） | 〔接口〕 | 新增 `~/.dsh/skills/_tools/skill-lint.mjs`：①**检测**——扫每个 `SKILL.md` 里行内代码/代码块中的绝对路径（`<本机路径>` / `~\…`，模板占位 `<…>` 跳过），逐个 `existsSync`；②**自动失效**——连续 2 轮（`SKILL_LINT_GRACE`）仍有路径缺失，就给 frontmatter 加 `disable-model-invocation: true`（模型看不见，斜杠命令仍可用）并在正文插一行 `<!-- skill-lint: … -->` 标记；③**告警**——失效/恢复时经官方机器人通道发私聊；④**自动恢复**——路径修好且全通，撤掉标记与开关（只撤自己加的，靠标记认领）。接入两处：看门狗 `watchdog.mjs` 每次巡检跑一次（`--check` 只报不通知），`preflight.mjs` 加第 16 项 | **全链路实测**：①给 `dsh-repair` 塞一条假路径 → 第 1 轮只记 `streak=1`、文件不动；第 2 轮「已自动失效」，文件出现 `disable-model-invocation: true` + 标记，**本会话技能目录当场少了 `dsh-repair`**（模型确实看不见了）；②`git checkout` 还原路径 → 下一轮「已恢复」，标记与开关都被撤掉、目录里 `dsh-repair` 回来了；③告警通道实测：`qqbot-notify.py` 返回消息 id，私聊到达；④preflight 16/16 通过、看门狗 `--check` 打出「技能检查：4 个技能路径都在」；⑤隔离目录（`SKILL_LINT_ROOT`）另跑了一套 「坏→宽限→失效→修好→恢复」，文件内容逐字核对 | 删 `~/.dsh/skills/_tools/` 即停用；把两处接入删掉即回到「不检查」；已被关掉的技能：删掉 frontmatter 里那行 `disable-model-invocation` 与 `<!-- skill-lint … -->` 标记即可手工恢复 |
| A-42 | 能力库插件（dsh-skill-mcp-manager）的 SKILL 页一直「0 个技能」，而本机全是 know-how：改插件要同步哪几个文件、QQ 假在线怎么判、抢修从哪下手、三张核心卡怎么分工——每次都要靠翻记忆和聊天记录重建（用户 2026-10-24：「现在可以完成技能目录了，写几个技能」） | 〔数据〕 | 建官方技能目录 `<本机路径>`，写 4 个技能包（`<名字>/SKILL.md` + frontmatter name/description）：`dsh-plugin-change`（源码→profile 副本→md5→重启→验收，含 client 面板注册槽位/无 layout/白块三坑）、`qq-watch-ops`（qq-boot 启动、心跳判活、假在线 1006514、WebUI 扫码、alert 语义、禁碰群 某个不允许养鱼的群（群号脱敏））、`dsh-repair`（抢修卡入口、回滚顺序、日志位置、preflight 命令）、`puppet-memory-ops`（三卡预算与注入节奏、三态标记、备份恢复、21 套测试）；另给能力库写 `~/.dsh/skill-mcp-manager/settings.json` 的 `customRecursiveDirs` 指向该目录，让它的 SKILL 面板不再空 | ①技能文件写完**不重启**即被发现——本会话技能目录当场多出这 4 项（无需重启，文件系统 provider 自动 watch）；②`skill(dsh-repair)` 能取回全文，`skill_resources.base` 指向 `~/.dsh/skills/dsh-repair`；③4 份文件 frontmatter 的 name 与目录名一致；④能力库面板刷新后应列出 4 条（**待本人肉眼确认**，我看不到 UI） | 删 `~/.dsh/skills` 下对应目录即下线该技能；面板设置删 `settings.json` 即恢复原状 |
| A-41 | 值班台上永远挂着一句「有未清告警：26 分钟前，连续失败 7 次」，可 QQ 早就好了（用户重启后截图发现）。根因两层：①`onScanFailure` **每次失败都写** `alert.json`，一次网络抖动（`fetch failed`）就落一个告警态；②清理走 `onScanRecover`，判断条件是 `failures >= ALERT_AFTER`（8 次），而计数是**进程内**变量、重启归零——于是重启前落的告警，重启后的进程永远够不着那个阈值，文件就一直躺着 | 〔无〕 | `bridge/qq-watch.mjs` 两处：①`alert.json` 只在 `failures >= ALERT_AFTER` 时才写（真的进告警态）；②成功路径改成「只要 `alert.json` 存在就清」，不再要求本进程计数到阈值——上个进程留下的也能清掉 | **清理路径已实测**：删掉 `alert.json` + 杀观察器 24344 → `qq-boot` 拉起 27876（NapCat 在线未动），25 秒后 heartbeat `scans:2 failures:0`、`alert.json` 不存在、值班台「有未清告警」消失。**失败路径只做了代码自检**（`node --check` 通过；写文件分支加了 `failures >= ALERT_AFTER` 守卫）——没有真断开 NapCat 制造失败，现在 QQ 正连着，不值得为验一次告警冒掉登录的风险，标记未实测 | 改回 `git checkout` 不了（bridge 不在仓库里）；把两处判断还原成旧写法即可 |
| A-40 | 重启验收时发现两处「说的和做的不一样」：①A-34 写着「注入**与检索**统一带〔做过〕〔没做成〕〔听说〕前缀」，但 `memory_search` 返回的是裁剪后的原始 JSONL 行，只有 `"state":"done"` 字段、没有〔做过〕这种能一眼扫到的前缀——检索时仍要自己 parse 才分得清听说/做过；②`memory_core action=get target=rules` 的抬头写着「每步注入」，可规则卡实际是 digest 变了才补（A-37），标签把人带反了 | 〔接口〕 | ①`searchMemory` 的命中行前加 `statePrefixOf(entry)`，原始 JSONL 仍附在后面（含 state/proof，可回查依据）；②`memory_core` 的 get 文案按 target 区分节奏：rules 写「规则改过或上下文压缩后补一次」，其余仍写「每步注入」 | `test/memory-states.mjs` 20 项全过（新增 2 项：检索命中行带〔没做成〕/〔做过〕前缀）；`test/core-memory.mjs` 71 项全过（新增 1 项：规则卡抬头不写「每步注入」）；其余 19 套测试全过 | `git revert` 该提交（退回：检索不带前缀、规则抬头写「每步注入」） |
| A-14 | 主人 QQ 号硬编码在 `social.js` 默认值里，README 示例和测试夹具里也各有一处——公开仓库等于把号挂出去 | 〔数据〕 | 默认值改 `ownerIds: []`（改由 `config.social.ownerIds` 提供）；README 示例换 `<你的QQ号>` / `<你的家目录>`；测试夹具换成假号（10000001 / 90000000x）；本地 `~/.dsh/memory/config.json` 补 `social.ownerIds` 保持主人识别 | 跑 `test/social-model.mjs`、`test/social-acceptance.mjs` 全通过；`node 脱敏检查.mjs` 无命中 | `git revert`；本地 config 里的 ownerIds 需同时保留 |
| A-15 | 没有机制防止以后再把私人信息推上公开仓库 | 〔接口〕 | 新增 `脱敏检查.mjs`（扫 QQ 号/群号/token/绝对路径/内网 IP/凭证文件名）+ `.git/hooks/pre-push` 钩子 + `过程/` 目录（devlog 与开源边界说明）+ npm script `check:privacy` | `node 脱敏检查.mjs` 退出码 0；故意塞一个号进去应报错 | 删 `.git/hooks/pre-push` 即停用；`脱敏检查.mjs` 可单独删 |
| A-16 | 会话记忆面板只给最新 100 条，本会话实际 354 条——剩下 254 条在界面上没有任何入口（用户看到「100/100」时发现） | 〔数据〕 | 接口加 `before` 游标 + 返回 `total`；`sessionmem.entries(sid, limit, before)` 支持往前取；新增 `countEntries()`；面板加「加载更早（还有 N 条）」、显示「片段 M / 共 N 条」、翻完提示「更早的都加载完了」 | 直调模块自测：354 条 → 100/100/100/54 四页无重叠；面板清单 #17~19 | `git revert`（旧行为是固定返回最新 100 条） |
| A-23 | 密码登录被我当成「免扫码」方案写进了文档，实测走不通：快速登录失效后走 `NAPCAT_QUICK_PASSWORD` 回退，腾讯直接要短信验证码（`ti.qq.com/safe/tools/captcha/sms-verify-login`），不是自动登录 | 〔无〕 | `<凭证文件>` 改名为 `<凭证文件>`，恢复走扫码；A-12 里「密码登录」的表述按实测修正 | 有 `<凭证文件>` 时启动日志出现「需要验证码」；改名后正常出二维码。**2026-10-24 补充实测**：快速登录失效后走密码回退，NapCat 日志确实给出 `proofWaterUrl`（ti.qq.com 的 sms-verify 链接）并提示「在 WebUI 中继续完成验证」，但该页面在桌面浏览器是空白 SPA、需要 QQ 内嵌会话；实际可用流程是打开 NapCat WebUI（`127.0.0.1:6099/webui/`）→ 密码登录 → **没有短信选项**，弹出「新设备登录验证」二维码 → 手机扫码后在线。所以「免扫码」这条路到此为止：密码登录只是把扫码从登录码换成设备验证码 | 把 `<凭证文件>` 改回 `<凭证文件>` |
| A-34 | 记忆只能追加，改不了、也没标过「这条是做过还是听说的」——把「听说」「没做成」当既成事实说出去的风险一直靠人肉把关（B-32，用户 2026-10-24 定「先做」） | 〔数据〕 | `memory_write` 加 `state`（done/failed/heard，认中文别名）与 `proof`（回执/失败原因/谁说的）；条目落 `state`/`proof` 字段；注入与检索统一带〔做过〕〔没做成〕〔听说〕前缀；更新条目时旧状态保留；未知 state 忽略 | `test/memory-states.mjs` 18 项全过：三态写入、中文别名、未知值不落库、更新保留状态、注入含三种前缀、检索原文可见 state；其余 20 套测试全过 | `git revert` 该提交 |
| A-39 | 插件崩了/DSH 起不来时，能照着操作的东西全散在聊天记录和记忆里；回滚包虽在，但没有“先看哪、按什么顺序退”的说明（B-40 的一部分，2026-10-24 用户定「以后更新写抢修卡就行」） | 〔无〕 | 写了一张 `DSH-抢修卡.md`（约 5.7KB）：三条铁律（先备份/会话与记忆只读/改完要能验）、关键路径表（程序、profile、会话、记忆、插件源码、回滚包、记忆备份）、日志位置（宿主无 app 日志，看 diag.log/qq-watch/gateway/duty）、六类症状处理（起不来/白屏/插件不兼容/记忆不注入/QQ 掉线/更新后异常）、常用命令、取舍原则；放在**插件目录之外**：`~/.dsh/DSH-抢修卡.md`、桌面、回滚包内各一份 | 模拟“插件目录不可用”仍能从桌面读到并完成三步（看日志位置→恢复配置→整包回滚）；三份副本内容一致（md5 相同） | `git revert`；删掉三份副本即可 |
| A-38 | 语料里媒体只写 `[image]`：小黑盒《AI小屋技术分享》那张卡片、状态面板截图全成了黑洞，提炼只能看到「条件判断加随机数」这种打折转述（B-45，2026-10-24 实测发现） | 〔数据〕 | 观察器侧新增 `bridge/media.mjs`：收语料时把图片/语音/视频/文件的 `file`、`url`、`size`、时长，卡片的 `jumpUrl`/`title`，转发的 `id` 一起存进条目的 `media` 字段（内容不下载，只留指针）；`qq-watch.mjs` 改为引用该模块；挖出 `extractMedia` 可单测 | `test-media.mjs`：8 项全过（图片/卡片/转发/语音/纯文字/空输入/坏卡片），真数据抽样 100 条里能抠出 `image:url` 与 `json:https://api.xiaoheihe.cn/...`（正是那张文章卡）；观察器已重启（pid 26092）生效 | `git revert`；新语料不再写 media，旧条目不受影响 |
| A-37 | 规则（说话/红线/约定）混在核心卡里，状态一改就整块重注入，规则跟着被重复提醒一遍；压缩又会把规则一起压掉（用户 2026-10-24：「压缩后注入一次规则，已经遵守的规则不用每次提醒自己」） | 〔数据〕 | 规则拆成 `behavior/core-rules.md`（400 字预算），与稳定内容、状态**三段各算 digest**：状态变只补状态块；规则只在其内容改过或压缩后各注入一次，单独一块 `<puppet_rules>`；压缩检测与压缩事件两条路径都清规则/状态指纹；`memory_core` 的 `target` 扩到 `core\｜rules\｜state` | `test/core-memory.mjs` 70 项全过（新增：规则段读取/独立预算/可关、首步三块都在、状态变不带规则、规则变才补规则、压缩后规则与状态都补回、target=rules 读写）；真实记忆已迁移：core.md 304 字 + core-rules.md 183 字 + core-state.md 114 字 | `git revert`；三个文件内容可直接合并回 core.md |
| A-36 | 核心卡只有 600 字，但里面混着两类东西：稳定的（称呼/红线/约定）和会变的（当前主线/版本/进度）。加一条红线把卡顶到 624/600，注入时直接截断，最后一条被切掉（用户 2026-10-24：「把核心卡的状态分开来记」） | 〔数据〕 | 拆两个文件、两套预算：`behavior/core.md` 稳定内容（默认 600），`behavior/core-state.md` 当前状态（默认 150，独立截断）；注入时状态段单独标【当前状态】；`memory_core` 加 `target=core`（默认）/`state`，get/set/append/clear 都按目标文件走，归档文件名也分开（core-* / core-state-*） | `test/core-memory.mjs` 50 项全过（新增 12 项：状态段进注入、分开返回、各自截断不互占预算、状态段可关、预算可配）；真实记忆已迁移：core.md 487 字 + core-state.md 114 字 | `memory_core action=set` 写回旧内容；core-state.md 可直接删（删了只是不注入状态段） |
| A-35 | 我回复里会承诺「我去看 / 我去发」，但有时没真调工具就说完算完（B-31，借鉴 AI 小屋「只说不做被退回」） | 〔数据〕 | 行为约束进核心卡红线：承诺动作必须有回执，没回执就不说这句；代码层不拦（拦不住模型语言），靠红线 + 事后抽查 | 核心卡 `behavior/core.md` 含该红线；事后抽查含「我去…」的回复能对上工具调用 | `memory_core` 改回原文本 |
| A-33 | 压缩记录整条链路断掉：`index.js` 里 `const compactionPending = new Map();` 被上一处补丁粘到了前一行注释末尾（`// ……先按 id 暂存const compactionPending = …`），整句成了注释，于是每次压缩事件都 `ReferenceError: compactionPending is not defined` | 〔接口〕 | 把那行拆开（注释归注释、声明归声明），字节级确认 CRLF 未被改动；`test/compaction-records.mjs` 从「抛 ReferenceError」恢复成 24 项全过 | `node --check index.js` 通过；`node test/compaction-records.mjs` 24 项全过；其余 19 个 test 文件全过 | `git revert` 该行修复 |
| A-32 | 值班台重启后**白屏、侧栏也加不进去**（用户 2026-10-24 反馈「值班台是白色的加不进去」）。根因两处：①把面板注册进了 `sidebar.panellist.actions`——那只是「更多」菜单里的一行自定义内容，侧栏面板列表读的是 `sidebar.panellist`，所以既不进侧栏也没有固定状态；②那行是自己画的 `button`，放进宿主菜单就是一块白块，点击还依赖 `ctx.layout`（动态 client 半边的 ctx 只有 get/on/provide/effect，没有 layout），所以点了没反应 | 〔接口〕 | ①面板改注册 `sidebar.panellist`（id `puppet-duty-board`、order 40、label「值班台」），occupant 画 16/18px SVG 图标（宿主只在这里渲染 glyph、label 从注册项读）；②「更多」行改用宿主 `MenuItemButton`，动作全走 owner props `entries/pinned/onOpen/onPinnedChange`（打开 / 收进更多 / 固定到侧栏），拿不到原语时退回带主题色的按钮；③`main` 面板根节点补 `.pmb-page`（`height:100%+overflow:auto+内边距`，与宿主自带面板页一致），不再贴窗口边缘 | **2026-10-24 15:09 重启后实测通过**：①侧栏面板列表出现「值班台」行（图标 + 文案，在「自动化任务」与「更多」之间），点它直接切到面板；②面板三张卡片全有值——QQ 额度 1/30、观察器 pid 2884、最近扫描 10-24T07:01Z、B站最近报告 `日报-20261023-晚.md`（20 小时前）、记忆 0.32.1-dev / 核心卡 548 字 / 关系·用户·便签·笔记 76/14/71/58 / 累计压缩 44 次；③面板顶到窗口边的问题消失（`.pmb-page` 生效）；④「更多」里两行是原生菜单样式，点第二行「值班台：收进『更多』」**能把侧栏那行收掉**（用户 2026-10-24 回「可以收进去」），再从「更多」里点得回来——固定/收回双向都通 | `git revert` 该提交（回到只注册 actions 的旧行为，即白屏状态） |
| A-31 | 新版宿主（0.2.1-rc.3）装上后，要确认木偶记忆与 bili MCP 都还活着 | 〔接口〕 | 重启后实测：木偶记忆 0.32.0-dev 工具全注册、API 挂上、值班台接口返回正常；`sidebar.panellist.actions` 里 `puppet-duty-board` 已注册且 active；**bili MCP 已修好**——`bili_whoami` 返回「全能大肥鱼女仆」，证明 `dsh-bili-scroll` 的 pythonPath 单反斜杠修复生效；onebot MCP 正常 | 上面四条逐项实测通过 | 无 |

| A-30 | 新版 DSH 侧栏多了「更多」菜单（`sidebar.panellist.actions`，没注册就不显示），但没有任何插件往里挂东西；另外 QQ/B站/记忆三处心跳要看三个地方 | 〔数据〕 | 新增「值班台」：宿主侧 `dutyBoardData()` 只读文件拼三块状态（QQ 额度/最近扫描/告警/开机自启；B站配置/最近报告/日志尾；记忆版本/核心卡字数/各层条数/累计压缩/压缩后自检），客户端 `DutyBoardPanel` 每 30 秒刷新；入口注册 `sidebar.panellist.actions`（点它 `ctx.layout.selectPanel(puppet-duty-board)`）+ `main` keyed 面板 | 数据函数实跑：返回 ok、三块都有值（QQ 额度 1/30、B站最近报告 20 小时前、记忆 548 字/44 次压缩）；`test/*` 全通过 | `git revert` 该提交 |

| A-29 | 小号（账号脱敏）是本机登录态，一旦配置被误删/覆盖就要重新扫码，还可能触发风控（用户 2026-10-24 提「设备风险还是有的」） | 〔数据〕 | 新增 `bridge/qq-state-snapshot.mjs`：把 `run/cache`、`run/qqnt.json`、`loadNapCat.js`、`<凭证文件>`、`%APPDATA%TencentQQ`、`QQNT` 打包成带时间戳的 zip 放 `F:dsh-qq-backup`，内含 `README.txt`（恢复步骤 + 明确写「跨机器大概率无效，只防同机丢配置」） | 实跑一次：31.5MB，6 项内容，包内 README 在；`--no-qqdata` 可只备份配置 | 删脚本即可（快照包在 F 盘，不影响运行） |

| A-28 | 自动摘要只有一种口径（通用事实），把「我刚被纠正过的判断」「我的限制」「未完成事项」都丢了；实测同一输入 15 个关键点只覆盖 8 个，漏的全是「下次该怎么做」 | 〔默认〕 | 加摘要口径配置：`config.autoSummary.style` = `event`（通用事实，默认）/ `handoff`（交接式：生效规则/我的限制/未完成事项/更正史）/ `custom`（用 `stylePrompt` 覆盖）。**默认不强迫**，本机自己选 `handoff` | `test/summary-style.mjs` 11 项（默认=event、handoff 含四要素、event 不硬塞、custom 生效、字数上限仍保留）；对比记录见 `过程/2026-10-24-摘要对比.md` | `git revert` + 把 config 里 style 删掉 |

| A-27 | 会话之间移交任务靠人肉复制上下文（用户 2026-10-23 12:34 私聊提过「工作桌分开、用信息投递转移、写个小插件」，我当时没接，10-24 补做） | 〔数据〕 | 新增工具 `memory_handoff`：`send`（summary 必填 + next_steps/blockers/files/target）写 `deep/handoff.jsonl`；`pull` 取一条 open 的交接并标记 taken（target=any 或指定会话，取过的不会再被取）；`list` 看全部 | `test/handoff.mjs` 11 项：落盘、列表、取走即 taken、二次取不到、target 隔离、空 summary 被拒 | `git revert` 该提交 |

| A-26 | 观察器挂在 DSH 会话里，宿主一重启就死；它一死就没人触发「自动拉起」，NapCat 掉线后整夜没人管（2026-10-24 早上发现的死循环） | 〔无〕 | 新增 `bridge/qq-boot.mjs`（保证 NapCat 在线 → 以 detached 方式挂观察器，与宿主解耦；写 `boot.log`；记录 `watcher.pid`；拿不到登录时写 `boot-need-qr.json` 等人）+ Windows 启动项 `%APPDATA%MicrosoftWindowsStart MenuProgramsStartupdsh-qq-boot.cmd` | 手动跑 `qq-boot.mjs`：NapCat 不可达时会拉起并等登录（实测 12 秒内起来）；再跑一次输出「观察器已在跑，跳过」（幂等）；观察器 pid 写入 pidfile 且不在宿主的后台任务里 | 删启动项 + 停 pidfile 里的进程 |

| A-25 | 官方压缩会静默丢信息（社区实测：约 26% 信息没进摘要、压缩后旧轮次推理不再回传），我们这边完全被动，压完不知道少了什么 | 〔数据〕 | 新增「压缩后自检」`compactionSelfCheck()`：压缩事件落账后立刻检查 ①核心卡（存在+关键段）②便签（7 天内未办事项）③检索索引（guide 行数）；结果写 `deep/compaction-check.jsonl`；任一缺失就写一条便签提醒（下一轮/下一张桌子都看得见） | `test/compaction-selfcheck.mjs` 7 项：齐备通过、缺核心卡不通过并写便签、便签过期不通过 | `git revert` 该提交 |

| A-24 | 今晚 QQ/观察器反复掉、快速登录忽然失效，我一度归因成「NapCat 崩了/腾讯作废登录态」；实际原因是用户开了游戏，**内存不够，进程被系统杀掉** | 〔数据〕 | 结论修正：内存压力下进程被杀 → 会话没正常落盘 → 下次快速登录失效。做法：玩游戏前停观察器/NapCat 让内存，或用 `WATCH_MS=60000` 降频；我这边跑重活前先问一句 | 停观察器后 QQ 进程不再无故消失；观察器日志不再出现大段静默 | 无代码改动 |
| A-22 | QQ 今晚断了两次，两次都是进程直接死掉（QQ.exe 一个不剩），观察器只会干等、不会自己拉 | 〔无〕 | `qq-watch.mjs` 加自动拉起：连续失败到阈值 → 先探 `/get_status`（探得通说明进程在、重启没用，只告警）→ 探不通就 detached 跑 `start-napcat.bat`；10 分钟冷却、1 小时最多 3 次；重启历史存 `restart-state.json`，重启后给主人发一条消息 | 自测：把 ONEBOT_URL 指向死端口 + 假 bat，日志出现「自动拉起」且假 bat 被调用；真实环境未触发 | `git checkout` 不了（bridge 不在仓库里），改回旧 qq-watch.mjs 或删掉 tryRestartNapCat 调用 |
| A-21 | 界面把 362 条原始回合全当主视图，用户得在流水账里找事（用户 2026-10-23 22:3x：「今天的记忆太多都在今天，之前是走错方向了」） | 〔数据〕 | 加视图切换：「摘要与事件」（默认）/「原始回合」/「全部」；事件条目要等 0.30 数据层，先按 kind 分流；两处提示说明为什么默认视图条目少 | 清单 #25~28 | `git revert` |
| A-20 | 条目 360 条，翻页按钮解决不了「太长」：一屏看二十条，找某天的片段得像翻账本（用户 2026-10-23 22:2x：「这个按钮现在是跳到第100条，还是不方便，可以不可以加一个折叠」） | 〔数据〕 | 片段列表按天分组折叠：每天一行标题（日期+星期+条数），默认只展开最新一天，标题可点开/收起，另加「全部展开/全部收起」；搜索时自动全展开；翻页保留（数据没全拉时仍要往前取） | 清单 #21~24 | `git revert` |
| A-19 | 点「加载更早」后只有按钮上的数字变了，眼前列表不动——「新的在前」时新加载的更早条目接在列表最下方，用户站在顶部看不到（用户原话「这个按钮只刷新自己啊」） | 〔无〕 | `loadMore` 记住衔接条目的 hash，加载完 `setPendingScroll` → 下一帧 `scrollIntoView({block:"center"})` 滚到衔接处；同时提示「已加载更早 N 条（接在列表下方）」；条目加 `data-pmb-hash` 定位 | 点加载更早 → 自动滚到衔接处、列表多一页；清单 #17 | `git revert` |
| A-18 | 「加载更早」点了没反应、「切会话」也不生效——`callApi` 把 `&session=…` 拼进 action 再 encodeURIComponent，`&` 变 `%26`，服务端拿到 `session-memory&session=…` 直接 404（老 bug，默认会话不传参所以没暴露） | 〔数据〕 | `callApi(action, payload, query)` 加第三个参数单独传查询参数；会话读取/翻页改用它；新增静态守门测试 `test/api-query.mjs`（禁止 `callApi('动作&参数')` 写法） | HTTP 端到端：一页 100 条 + before 第二页 100 条、无重叠；`test/api-query.mjs` 4 项通过 | `git revert` |
| A-17 | 整页按「功能清单」堆出来的：顶部按钮墙、同权重卡片、每条三个按钮并排、一屏术语（用户 2026-10-23 22:1x 原话「这页面做的确实不行」） | 〔接口〕 | 按宿主自带设置页的排版语言重做：分成「当前会话 / 屏蔽整块 / 片段」三组，每组「一行一件事」（左标题+说明、右控件）；每条片段只留「⋯」，展开/屏蔽/删掉收进菜单；分页只留列表底部一处；「回合」改「对话」 | 点清单 v2（20 项） | `git revert` 该提交（旧版备份 `~/.dsh/client.js.bak`） |


## 0.33–0.38 修补（从「回滚通用规则」节拆出，2026-11-21）

| # | 现象 / 改动 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-60 | 写入层没有任何门禁：`memory_write` 对乱码、超长粘贴、**把注入块整段复制进记忆**照收不误；便签/笔记只按完全相同去重，近似重复会一条条堆积；人设文件同一行写两遍会真的出现两遍 | 〔数据〕 | v0.34 加**写入守卫**：①乱码拦截（替换字符 `�`、`锟斤拷`/`烫烫烫`、`Ã¢`/`â€` 一类误编序列）；②按层设字数上限（relation/saying 1200、user 800、memo 4000、note 8000、persona 1200、diary 4000）；③注入块结构标记（`<puppet_memory>`、`【核心记忆】` 等）拒收；④便签/笔记近似重复合并进旧条目（字符二元组 Jaccard ≥0.82，或长度比 ≥0.7 且包含度 ≥0.9），标签取并集、新文本多两成以上才替换正文；⑤人设整行去重。拒收只返回可读原因，不抛异常 | `node test/write-guard.mjs` 23 项全过；全套 24 套测试无回归；`writeGuard.enabled=false` 时行为回到 0.33.1 | 配置里把 `writeGuard.enabled` 设 `false` 即可回到旧行为，数据格式没变 |

## 0.62.0（2026-12-08，正式版：待办区 / 召回 asOf / 用户背景 / 名片 / 写法表）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-110 | 待办写在核心卡或自我层，注入了也等于没记 | 〔默认〕 | 新增待办区（`behavior/todos.jsonl` + `memory_todo`），首轮注入必现、带 hash、做完划掉 | `test/todos.mjs`；首轮注入出现【待办】 | 删文件即无影响 |
| A-111 | 问「当时我们是怎么定的」会被后来的更正带偏 | 〔接口〕 | `memory_search` 新增 `asOf`：候选须 `record_time <= logical_time`，超出直接丢、不降权；结果报「时间窗挡掉 N 条」，非法日期报错 | `test/asof.mjs` 10 项；64 题等价回归 64/64 diff=0 | 不传 `asOf` 即旧行为 |
| A-112 | 用户背景散在日记里，每次重新拼 | 〔数据〕 | `behavior/user-background.md`：长期观察聚合，注入只读展示段，原文留文件 | `test/user-background.mjs`；注入出现【用户背景】 | 删文件/关开关 |
| A-113 | 随口提到的人给整张卡、本人说话反而只给一句 | 〔默认〕 | `memory_people` 名片 + 亲疏 close/know；mention 一句、speaker 整卡 | `test/people.mjs` | `people.enabled=false` |
| A-114 | 换个写法就搜不到（繁体/全角/别名） | 〔默认〕 | 词形归一（NFKC+繁简+大小写）+ 按文件的写法表 `deep/lexicon/*.jsonl` + 两段式扩展（×0.85、标「写法匹配」） | `test/lexicon.mjs` 17 项、`test/lexicon-search.mjs` 10 项 | 删 `deep/lexicon/` 即只剩折叠 |

## 0.61.0（2026-12-06，正式版：v2 六层布局 / 知识指针 / 代称表 / 候选扫描 / 带出）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-104 | 切 v2 布局后 `knowledge.js` 仍读 `deep/`（冻结旧副本），知识写入重复 | 〔数据〕 | 读写都走 layout（`toPhysicalPath`） | `test/layout.mjs`、真实库 `memory_search` 能取到新写知识 | 回 v1 布局即可 |
| A-105 | 小模型/人写的知识指针没有写入入口 | 〔接口〕 | `memory_write` 新增 `knowledge` 参数，同 term 覆盖 | 写入后库内 8 条、检索命中 | 不用该参数即无影响 |
| A-106 | 「热载」这类个人叫法检索不到 | 〔默认〕 | 术语代称表 + 查询扩展，按说话人隔离 | `facts/lexicon.jsonl` 三条实测命中 | 删表或关开关 |
| A-107 | 事实候选只在人工调用时入池 | 〔默认〕 | turn-stopping 规则扫描（cue 表按 7398 行体检收敛） | 真实会话新增候选 1 条（`fc-318619818c`） | `openLoop/scanFacts` 默认值可关 |
| A-108 | `social.recordEvents` 开关没接线；启动无准入回执 | 〔默认〕 | 真接线（有 scene 才记）；启动打一行准入检查 | `diag.log` 有「准入检查：宿主未提供…」 | 关 `social.enabled` |
| A-109 | 闲聊中不会主动带出旧事 | 〔默认〕 | `openLoop` 带出块（情绪/寒暄/隔 3 天；14 天冷却） | `test/open-loop.mjs` 4 项；合成样例带出正确 | `openLoop.enabled=false` |
## 0.60.0（2026-12-06，正式版：编号永久 + 门牌修复 + 发言人可插拔）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-131 | 钩子编号每天重编，隔天 `memory_locate ref=N1` 直接报「已过期」；注入行里只有 ref、没有 hash，等于过一天就取不回来 | 〔接口〕 | 注入行尾加短 hash（`- N42 ｜ 标题 ｜ 482字 ｜ #74c0f488`）；编号不再按天失效，只要条目还在库里就一直可用；`deep/hooks.json` 按真实条目重建 | `node test/hook-ref-fix.mjs`（5 项：行内 hash、跨天可读、记录册可定位）；真实库重建回执 保留 32 / 补 453 / 孤儿 0 | 用 `deep/hooks.json.bak-20261206-103656` 覆盖回去；编译期行为由 `recall.hooks` 开关决定，关掉即回旧版 |
| A-132 | 插件重启后 `seenEvents` 归 0，`turn-stopping` 把整段历史当一轮写日记，门牌变成 `#0-22306` 这种假位置 | 〔数据〕 | 按会话持久化 `state/turn-cursor.json`（lastSeq），只处理 seq 更大的事件；升级后第一轮只补游标、不写日记 | 重启后看 `behavior/diary/<月>.jsonl` 新行的 `where`，应是真实 seq 区间而不是 `#0-…`；`node test-all.mjs` 126/126 | 删掉 `state/turn-cursor.json` 即回到旧的「按事件条数」游标 |
| A-133 | 日记 turn 行的 assistant 一律截在 401 字，「字数多=在干活」这个信号被抹平，长回合分不出来 | 〔数据〕 | turn 行新增 `lenU`/`lenA`（截断前原始长度），只存数字不存全文 | 看新落盘行：同日出现 `lenU 13 / lenA 601` 这类差值；注入与检索仍读短字段，体积不变 | 删掉这两个字段即可，读旧行不受影响（缺字段=未知） |
| A-134 | 群聊里「谁说的」拿不到：会话事件的 `source` 只有 `kind:"user"`，QQ/微信/钉钉字段各不相同 | 〔接口〕 | 平台无关点路径：`records.speaker {kinds, fields}` 或用户自写 `state/speaker-map.json`（键=来源、值=点路径、`*` 兜底、热读、写坏不影响）；取不到则不写 `from`、行为不变 | `node test/speaker-subject.mjs`（14 项：默认路径、嵌套、kinds 白名单、映射表命中/* 兜底/写坏不影响、发言人当主词、无 speaker 不新增） | 停用配置项或删掉 `speaker-map.json`，主词回到「正文里找真名」 |
| A-135 | 记录册条目的 hash 取不回来（`deep` 检索目标漏了 `records.jsonl`）；即便取到也只显示「全文 0 字」 | 〔接口〕 | `searchTargets("deep")` 补 `PATHS.records`；取回正文时认记录册三栏（`主词 ｜ 副词 ｜ 状态`） | `node test/hook-ref-fix.mjs`（记录册可按 hash 定位、取回显示三栏） | 去掉这两处改动即回旧行为；数据未动 |
| A-136 | `memory_guide action=rebuild` 只保留 `kind!=="link"`，任何非它生成的 link 行都会被重建清掉 | 〔数据〕 | 新 link 标 `src:"guide"`，重建只替换自己生成的那批；旧数据（无 src）按原语义处理 | `node test/guide-links.mjs`；重建前后非 guide 的 link 行数不变 | 恢复重建前的 `deep/guide.jsonl`（重建产物可再生产） |
## 0.59.0（2026-12-05，正式版：乱字/同音回忆 + 没翻到就明说 + 来历标注 + 自检归位）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-124 | 深度回想要求每个关键词一字不差地在同一段出现；只记得打乱的顺序就搜不到 | 〔接口〕 | 原样不中时再试乱字：这些字在同一段里凑齐且跨度不超过 max(12, 字数×4)；查询少于 3 字不试 | node test/deep-recall.mjs（8 项，含「乱字也能命中」「凑不齐仍报没有」）；线上 memory_search query=星蓝色原 layer=raw 带「乱序命中」 | 删 looseSpanHit 与调用点，恢复 tokens.every |
| A-125 | 同音若做全量拼音字典，包体大、噪音也大；而错字扎堆在人名/梗/术语上 | 〔数据〕 | 从 relations + user 抽专名用字生成 pinyin-map.json（495 字 / 127 同音组 / 6KB），按组展开 | node test/deep-recall.mjs 的「同音字也能命中」（路→露、蜜→米）；改专名后 tools/gen-pinyin-map.py 重生成 | 删 pinyin-map.json 与 homophoneMap()：读不到就返回空 Map，自动退化成纯字面 |
| A-126 | 检索一条都没命中时整段沉默，用户问旧事，模型可能拿常识硬补 | 〔默认〕 | 全空且像在问过去（上次/之前/记得/什么时候/问句）时注入【记忆·没翻到】+「别编」；普通陈述仍一字不加 | node test/inject-recall.mjs（18 项，含「问过去给出没翻到」「普通陈述不加」） | 删该分支的 return，恢复原 return [dayBlock, ...recBlock] |
| A-127 | 注入里的材料看不出是听来的还是摘要，容易把推断当原话 | 〔接口〕 | state=heard 标「（听说，未核对）」、kind=auto-summary 标「（自动摘要，非原话）」，其余不标 | node test/inject-recall.mjs 的「听说的条目要标出来」 | 删 pushHit 里的 assume 字段与 lineOf 的拼接 |
| A-128 | 压缩后自检失败会往便签层写告警，把「未办事项」搅成告警堆 | 〔数据〕 | 改记 behavior/events.jsonl（kind: self-check），同样可检索、不占便签；历史条目 51b887e6 已标废 | node test/compaction-selfcheck.mjs（8 项，含「记了事件」「不再写进便签层」双向断言） | 把 appendJsonl(PATHS.events) 换回 writeMemory layer=memo |
| A-129 | npm test 只链 5 个测试文件，test/ 下有 121 个；0.58.0 加了 memory_text 而 tool-contract 断 24 一直红，整版没人发现 | 〔无〕 | 新增 test-all.mjs + npm run test:all；连带修 tool-contract（24→25、补 memory_text）与 cloudbackup（第三档目录叫 memory-cloud） | npm run test:all → 121/121 个测试文件通过 | 删 test-all.mjs 与 test:all 脚本；两条断言改回原值（会再红） |
| A-130 | 日记单条上限 240 太短；三卡默认预算 400/300/400 偏紧 | 〔默认〕 | 日记 240→400；三卡默认 600/400/800（core/state/rules），文档三份同步 | node test/core-memory.mjs（87 项，含「默认预算 600」「状态段默认 400」「规则段默认 800」） | 改回 index.js 约 1012 行默认值，文档三处同步回 400/300/400 |
## 0.58.0（2026-12-04，正式版：记录册链 + 自动抽取 + 空闲回想 + memory_text）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-120 | 主词命中时只报「还有 N 条只提到主词」，等于告诉模型「有东西但我不给你」（CHANGELOG 0.58.0 原话） | 〔接口〕 | 直接把该主词的整条链带出来：最多 4 条，带出处和 hash；落在取记忆时的记录册块，新增 `[链]` 行 | `node test/record-strength.mjs` 全过：只命中主词时正文不出现 `[记录]`、但出现 `[链]` 且带主词名；别名/主词单命中同样带链 | 回滚到 0.57.x，即回到「只报还有 N 条」的旧口径 |
| A-121 | 记录册条目全靠手写，日记里的事实不会自己进去（0.58.0 新增自动抽取） | 〔数据〕 | 每轮日记写完，用属性正则从对话里抽「主词｜饮食/体重/生日/钱/住处/宠物｜状态」，主词取自记录册 + 关系册人名（`dueEntities`）；每条带 `session` + `where` 门牌，能跳回原文；同一句不重写 | `node test/auto-record.mjs` 全过：抽出「饮食」一条、状态里含原话、`where` 对得上、`source` 含「自动抽取」、关系册人名可当主词、同一句重跑不重写 | 回滚到 0.57.x；已抽出的行可按 `source` 里的「自动抽取」筛出后删除，手写条目不受影响 |
| A-122 | 这一轮没勾起任何回忆、用户只说了句寒暄时，什么都不会补（0.58.0 新增的三样之一） | 〔默认〕 | 本轮无其它回忆命中、且用户话 ≤16 字或属「下班了/早/晚安」这类寒暄时，补一条旧片段 + 近期约定（幕表前后 7 天内，最多 3 条），总长 ≤220 字；开关 `config.recall.idle`，默认关 | `node test/idle-recall.mjs` 全过：已有回忆时让位、长句不触发、默认关、寒暄 + 无回忆 + 有近期约定时出现【回想】并带约定、字数上限生效 | `recall.idle.enabled=false`（本来就默认关）；或回滚到 0.57.x |
| A-123 | 写完一段不知道多少字要自己数；一句话要重复几遍得自己拼（0.58.0 新增工具） | 〔接口〕 | 新工具 `memory_text`：`action=stats` 查字数（默认上一轮，`range=session` 查整场）；`action=repeat` 重复 N 遍（默认 3，上限 50） | `node test/text-tool.mjs` 全过：工具已注册、repeat 3 遍、20 遍、99 遍被截到 50、stats 默认「上一轮」且字数对得上、`range=session` 报「回合：2」并把两边分开统计 | 回滚到 0.57.x（该工具消失，其余工具不受影响） |
| A-124 | `backup-lock` 的断言还写着「同一秒跳过」，而实现是有意「撞名加序号、绝不覆盖」——测试与实现不一致 | 〔无〕 | 只改测试：断言改为验证「不覆盖」——同一秒第二次也完成、快照不重名 | `node test/backup-lock.mjs` 全过：首次备份完成、锁文件已清、同一秒第二次也完成、快照不重名、锁在时拒绝并发、diag.log 记了备份完成 | git revert 该测试提交（该套件会重新与实现对不上） |

## 0.57.0（2026-12-02，正式版：每日随机回忆 + 5 个「功能静默失效」）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-114 | 没有「隔一阵自己想起一条旧事」的通道（0.57.0 新增每日随机回忆） | 〔默认〕 | `config.dailyRecall`（默认关）：每天随机捞一条「上下文里没有的」旧片段冒出来一次；池子只收 `auto-summary` 和「不带工具调用」的纯对话轮；7 天内的不抽、抽过的 hash 不再抽、一天最多 perDay 条；记账两阶段——build 只挑不落盘，过完注入门才 commit | `node test/daily-recall.mjs` 全过（末行「通过 N 项，全部通过。」）：默认关返回空、开启后出现【记忆·随机想起】、build 后 store 为空而 commit 才落盘、同一天配额满不再给、没抽到带工具的轮与最近 7 天内的轮、池子抽干后返回空 | `dailyRecall.enabled=false`（本来就默认关）；或回滚到 0.55.x |
| A-115 | 约定到点播报的正文永远拼不进去——`buildPromiseDueInjection` 在同一行被调用两次，第一次就把 hash 写进 `promise-due-seen.json`，第二次返回空串 | 〔无〕 | 只调一次，先存变量再判（index.js 11586-11589，行内有 2026-12-02 的注释） | `grep -n "buildPromiseDueInjection" index.js`：调用只应有 1 处（11588）、定义 1 处（2845），11586 是解释注释；`node test/promise-due.mjs` 只覆盖日期判定（全过），正文是否拼进去本项无自动化断言〔待补验法〕 | git revert 该提交（回到调两次的写法，正文又变空） |
| A-116 | 开幕表首轮构建即写 `opening-seen.json` 并删一次性行，随后文本被首轮清空 → 当天提醒全丢 | 〔无〕 | 首轮（`cardsOnly`）不构建开幕表，补 `!cardsOnly`（index.js 11576-11578） | 新开一个会话走完首轮后看：`state/opening-seen.json` 没被写、一次性行还在；第二轮注入里出现「今天：…」。`node test/opening-table.mjs` 全过（第 10 组：一次性提醒进入窗口 → 当天提示「今天：…」→ 提示完才销账） | git revert 该提交（首轮又会吃掉当天提醒） |
| A-117 | 流程提醒的 `cfgLive is not defined` 累计 512 次（`try` 内 `let`、`try` 外引用），被 catch 吞掉，流程提醒一直没生效 | 〔无〕 | 改成调用处现读配置：先 `loadConfig()`、拿不到时回落到 `cfg`，再传给 `buildToolNotesInjection`（index.js 11970-11976） | `node test/note-tools.mjs` 全过（命中 run_code 的流程提醒出现、标题是【流程提醒】、空工具清单不触发）；运行时看 diag.log 不再新增「流程提醒生成失败」 | git revert 该提交（流程提醒会再次静默失效） |
| A-118 | 内容指纹没算 `dailyRecallText` / `sayingText`——这两个块内容变了也触发不了重新注入 | 〔默认〕 | 把这两个块补进内容指纹（内容变了才重注，属注入节奏） | 本项无自动化断言〔待补验法〕；手工：改一条常言（或换一条随机片段）后看下一轮注入里对应块是否重新出现 | git revert 该提交（两块改内容不再触发注入） |
| A-119 | `due` / `handoff` / `lost_detail` 的副作用「先消费、后被门挡掉」：没注进去也已经在盘上标成用过 | 〔待判〕（落盘时机变了、格式没变，按〔数据〕还是〔无〕判不准） | 改成延后提交：`deferSideEffect` 登记、`commitPendingSideEffects` 统一提交（index.js 665-666；lost_detail 在 11559） | `node test/due.mjs` 全过（断言注释写明「2026-12-02：落盘改成两阶段，build 只登记，commit 才写」）；`node test/inject-handoff.mjs` 全过（同样显式调 `commitPendingSideEffects`） | git revert 该提交（回到先消费后过门） |

## 0.55.1 补（2026-11-28，本地修补）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-111 | 时间提示两处不对：①文案写死「他隔了 10 分钟以上没说话」，用户可能是女性，代称不该固定；②那 10 分钟是从「上次注入时刻」算的，不是从「我这条消息说完」算的——所以连续聊天里也会到点蹦出来，只能附一句「刚聊过的内容不用再提时间」打补丁 | 〔接口〕 | ①去掉代称：「隔了 N 分钟以上没说话」；②时基改为 `agent/turn-stopping` 记录的「我方消息结束时刻」（`lastNowInjected` → `lastActiveAt`），距那一刻 ≥ gapMinutes 才注入；③既然只在真隔久时才出现，那句「刚聊过的内容不用再提时间」一并去掉；④兜底：真注入时也刷新一次时基 | 已实测：`node --check index.js` 通过、`node test/inject-time.mjs` 全绿、`grep lastNowInjected` 无残留、源码与 profile 副本 md5 一致。**未实测**：重启后实机看「10 分钟内不发、超过才发」与文案（要隔 >10 分钟发两条才验得到） | 改回四处即可（`lastActiveAt`→`lastNowInjected`、恢复「他隔了」与那句补丁、删掉 turn-stopping 里的 set），或 `git revert` |

## 0.52.5 补（2026-11-27，本地修补）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-110 | 0.52.5 把 `engines.dsh` 抬到 `>=0.2.2` 之后，装在 0.2.2 预发布宿主（0.2.2-rc.5）上的插件被判「与当前 dsh 不兼容」：插件页红字「已安装，与当前 dsh 不兼容」，重启也不生效，`memory_*` 工具整组不出现。原因在 semver：`0.2.2-rc.5` 是 `0.2.2` 的预发布，按规则恒小于 `0.2.2`，写 `>=0.2.2` 永远不收预发布 | 〔接口〕 | `engines.dsh` 写成 `>=0.2.2-0`：下界取 0.2.2 的第一个预发布标记，semver 才允许 0.2.2-rc.x 进这条线；语义仍是「0.2.2 的任何构建及更高」，没有退回 0.2.1。源码与 profile 副本（`~/.dsh/profiles/desktop/node_modules/dsh-puppet-memory`）两处同步 | 已实测：`JSON.parse` 通过、两处 `package.json` md5 一致。**未实测**：重启宿主后插件页不再显示不兼容、`memory_stats` 能调出来（要重启才验得到） | 改回 `"dsh": ">=0.2.2"` 即恢复原状；副作用是 0.2.2-rc.x 宿主又装不上 |

## 0.52.4（2026-11-26，正式版）· 从 B 测补记

> 本节只补 B 测里已随 0.52.4 发布、当时没移出的两项（B-106 / B-107）。0.52.4 的其余功能（宠物关系、改口识别、模型路由、doctor 分盘）当时未记入本目录，待补。

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-112 | B-106「事件册」一直挂在 B 测，实际 0.52.4 已发布（CHANGELOG 0.52.4：新增事件册） | 〔数据〕〔接口〕 | `memory_write({events:[…]})`：主题历程，主册 `behavior/events.jsonl` 摘要 + 副册 `behavior/cold/event-<主题>.md` 时间线，只追加、每条带出处，进检索 | `node test/events.mjs` 全过：回执「事件已记 2 条」、副册路径在 `behavior/cold/event-*`、副册写明只追加、两行时间线带标签与出处、同主题追加不覆盖旧行、主册 count 累加且有 ledger 指针、检索能命中主册 | 删 `behavior/events.jsonl` 与 `behavior/cold/event-*.md` 即回到没有事件册的状态 |
| A-113 | B-107「wiki 式认识页」写着「赶 0.52.5 发」，实际 0.52.4 已发布，B 测未移出 | 〔数据〕〔接口〕 | `memory_write({wiki:[{subject,text,source}]})`：按主体成页、每句带出处、支持 `[[双链]]`，jsonl 进检索、md 供人读（`behavior/wiki/<主体>.md`） | `node test/wiki.mjs` 全过：回执「认识页已写 1 条」、md 页里有「# 霜霜」标题、行带〔出处：…〕、同主体追加不覆盖、不同主体分页、`memory_search` 能命中、正文自带日期时不重复加日期、坏数据不炸 | 删 `behavior/wiki/` 下的页与条目即回到没有认识页的状态 |

## 0.52.3（2026-11-25，正式版：来源校验 + 取证方向 + 关系往来 + 工作日志 + 钩子）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-104 | 面板 HTTP 接口只校验「来自本机」，不校验来源页面；浏览器里任意网页可调用（市场维护者 fkysly 公开披露） | 写配置/开关/备份/删条目都可能被跨站触发 | 入口加 panelGuard：Host 必须回环、Origin 缺失放行、同源放行、跨站与 null 拒绝，响应不带 CORS 头 | `node test/api-origin.mjs` 18 项；真机 curl 六种情况（无 Origin 200 / 跨站 403 / null 403 / 伪造 Host 403 / 同源 200 / 无 ACAO） | 删 panelGuard 调用即可恢复旧行为 |
| A-105 | 取证时只有对称上下文，找原因和找后续用同一套 | 取证容易断章取义 | memory_locate 加 before/after/context；keyword 定位按问法自动判方向（为什么→往前，后来→往后） | `test/locate-context.mjs` 25 项；实机 ref=N1 前后各拉一次对比 | 不传新参数＝旧行为 |
| A-106 | 同一个 keyword 的多个版本只展开第一条 | 取证看不到变化链 | keyword 定位列全部版本（正序、标废靠后、带取代链，超 10 截断） | `test/locate-versions.mjs` 14 项；实机 keyword=分册 列出 2 组 | hash 定位路径未改 |
| A-107 | 关系只有档案，没有「最近来往」 | 问「上次聊了什么」答不出 | interactions 参数 + 副册只追加（摘要≤200/要点≤3/出处必有）+ 主册维护 lastAt/count | `test/relation-ledger.mjs` 33 项；实机写一条并搜索看「最近往来」 | 副册文件可删，主册字段可忽略 |
| A-108 | 改了什么事没有过程账 | 事后无法回溯工作量 | memory_write worklog → behavior/worklog/日期.md，只写文件不进检索 | `test/worklog.mjs` 19 项；实机追加三行 | 删文件即可 |
| A-109 | 长条目整段注入，占预算 | 注入浪费 | recall.hooks：>300 字条目注入成一行钩子，memory_locate ref 分页取回 | `test/hooks.mjs` 23 项；实测 429→163 字，ref=N1 取回 312 字全文 | 关 config.recall.hooks 即回旧行为 |

## 0.52.2（2026-11-24，正式版：工具合并 24 个 + 六项测试对齐 + 面板两处）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|
| A-102 | 工具太多（29 个），长尾工具挤占上下文；且六项测试断言跟不上 0.52.0 的行为改动（write-guard 仍断「近似合并」、tool-contract 断 36 个、core-memory 断三卡分行、inject-time 断插件产【现在】、query-params 断 turn=diary） | 〔接口〕〔文档〕 | 5 个工具并进同类：`memory_void`→`memory_forget action=void`、`memory_cue`→`memory_guide cue-*`、`memory_identity`→`memory_person identity-*`、`memory_visibility`→`memory_group visibility-*`、`memory_source`→`memory_image source-*`；六项测试按现行行为重写 | `node test/*.mjs` 94/94 全绿；`tool-contract` 断言 24；真机工具清单只有 24 个 | 无数据风险；回退到 0.52.1 即可恢复 29 个工具 |
| A-103 | 面板「弱命中提示」按钮被截成「报」；「插件更新」页看不到本版发布时间（无法自查发版是否过密） | 〔接口〕 | 按钮文案改「报个数/不报个数」；检查流程顺手抓当前 tag 的发布时间（缓存 24h，`update-state` 仍不联网），面板加「本版发布 / 冷却 24h」一行 | 面板实际显示「报个数」；`本版发布 19 小时前` 出现；`update-api` 断言读状态 requests=0 仍过 | 纯 UI/只读缓存，回退无数据影响 |

## 0.52.1（2026-11-23，正式版：npm 元数据修正）

| # | 现象 | 影响面 | 修法 | 怎么验 | 回滚 |
|---|---|---|---|---|---|