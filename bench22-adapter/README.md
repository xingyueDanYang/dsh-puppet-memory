# dsh-puppet-memory · 2026 记忆系统挑战赛 2.2 参赛适配器

参赛系统：纯文本记忆库 + 关键词 / 别名 / 主体聚合检索，**系统侧零模型调用**。

## 结构

```
systems_puppet.py    适配器：实现 harness 的 ingest / retrieve / mark / rewind
sidecar.mjs          Node 侧车：把木偶记忆（vendor/ 副本）借给适配器，stdin/stdout JSON 行
vendor/dsh-puppet-memory/   插件源码副本（MIT），相对路径引用，干净检出可直接跑
requirements.txt     仅 numpy（harness 需要）
smoke.py             本地自测脚本（不是运行必需）
```

## 接入方式

1. 把本目录下的 **systems_puppet.py、sidecar.mjs、vendor/** 三样一起复制到 `harness/bench22/`
   （与 `systems.py` 同级）。三者必须放在同一目录：sidecar 按自身路径找 `vendor/`。
2. 在 `harness/bench22/systems.py` 末尾的 `REGISTRY` 加一行（**延迟导入**，否则和 systems.py 循环导入）：

```python
"dsh-puppet-memory": lambda gw: __import__(f"{__package__}.systems_puppet", fromlist=["PuppetMemory"]).PuppetMemory(gw),
```

3. 运行：

```bash
python -m bench22.runner --release <dataset目录> --system dsh-puppet-memory --split dev --run <id>
# 自然用记忆榜（mark / rewind 已实现）：
python -m bench22.natural run --release <dataset目录> --natural <dataset>/natural --system dsh-puppet-memory --split dev --run <id>
```

## 关于版本（补交说明，2026-12-03）

`vendor/dsh-puppet-memory/` 是 **0.52.4 的冻结副本**，不是仓库最新版。这是有意的：
参赛系统的检索内核就是这一版（2.2 自测的 v16 参包基于它跑出成绩），换成新版等于换系统、且没有验证过。
仓库 `package.json` 的版本号是主线发版号，与参赛内核无关；请看 `vendor/dsh-puppet-memory/package.json` 的 0.52.4。

本次补交清理了两处：
1. `sidecar.mjs` 属性检索正则里写死的 M01 猫名「汤团」——已删除；
2. 插件注释/提示词模板里的示例人名（霜霜 / 小赵 / 高姐）——已换成家人 / 同事 / 房东这类通用称呼。
两处都不影响检索逻辑本身的泛化行为。

## 运行依赖

- **Python 3.10+**，只用到标准库；harness 本身需要 numpy。
- **Node.js 18+ 要在 PATH 里**：`sidecar.mjs` 由 node 执行，适配器用 `shutil.which("node")` 找它，
  找不到会直接报错。没有 node 的环境可以用环境变量 `BENCH22_NODE=<node绝对路径>` 指定。
  如果评测环境确实没有 node，这个系统跑不起来——请在安装检查时先确认这一点。
- **零模型调用**：系统侧不发起任何模型调用，也不联网；账单里只有 harness 计费的记忆文本。

## 运行特性

```
检索      关键词/别名/主体聚合 + 时间锚（那天/上周/昨天…）+ 到期块；无向量
不存全文  情绪与偏好按条目存摘要，原文留在轮次里，检索命中才回看
used_turns 只列真实拼进 prompt 且 ≤ cutoff 的轮次
写入侧   ingest 只落 JSONL，不调模型
回退     mark/rewind 按侧车里记录的轮次截断，尾部尾巴不会污染本题
```

## 许可证

MIT（见 LICENSE）。