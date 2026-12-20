// 工具开关（原 dsh-tools-toggle，2026-12-09 并进木偶记忆）· 宿主半边
//
// 一个开关：聊天时把工具收起来，干活时放回去。
//
// 做法（都是 DSH 现成 API，不碰宿主内部）：
//   · ctx.tools.getAll() 读「全局工具」名单
//   · agent.ctx.tools.restrict({ deny }) 在该会话作用域上加一层屏蔽，返回 disposer
//   · 每个会话各记一个 disposer；切 work 就调它把屏蔽撤掉
//
// 为什么是 deny 而不是 allow：
//   allow 只保留列出的名字，但「按会话作用域注册」的工具（dsh-ops 的 bash 之类）不受
//   restrict 管；用 deny 明确列出「要挡的全局工具」，行为更好预测。
//   作用域工具挡不住——这是 DSH 的规矩，不是这里偷懒。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'tools-toggle'

// 硬依赖 tools 服务：没有它这个插件什么都不做。
export const inject = ['tools']

const 家目录 = process.env.DSH_HOME || join(homedir(), '.dsh')
const 状态文件 = join(家目录, 'tools-toggle.json')
const 使用文件 = join(家目录, 'tools-toggle-usage.json')
// 「不用」= 前缀命中，一律收起；不再按使用记录提升
// 2026-12-11（丹阳）：子代理用过一次就会把它们提升进常用组，白占主会话的提示词；临时要用走 mode=open

const 工具名 = 'tools_toggle'

// 2026-12-11（丹阳）：从 dsh-tool-activator 借「基础工具 + 其余收起」的思路，但不用它的 defer 声明——
// 那要宿主路由支持；这里就用现成的 restrict({deny})，把「从来不用的」挡掉。
// 两组：常用（留着）、不用（按前缀归组，catalog 里只占一行）。
const 不用前缀 = [
  'bili_',
  'video_',
  'audio_',
  'library_',
  'meme_',
  'learn_meme',
  'search_meme_wiki',
  'send_meme',
  'transcribe_audio',
  'feedback_meme_wiki',
  'image_gen',
  'codebuddy_ask',
  'load_workspace_dependencies',
]

// 2026-12-20（丹阳）：12 个低频/自动可替代的记忆工具——默认不常驻，用时 open，数据不删。
// 2026-12-20 晚：guide 自动重建 / backup 自动已有 → 也收进长尾；常驻 7 个：read/write/core/todo/admin/forget/self。
const 记忆长尾 = [
  'memory_guide',
  'memory_backup',
  'memory_social',
  'memory_hook',
  'memory_image',
  'memory_lorebook',
  'memory_learn',
  'memory_opening',
  'memory_grants',
  'memory_handoff',
  'memory_facts',
  'memory_rules',
]
const 读使用 = () => {
  try {
    return JSON.parse(readFileSync(使用文件, 'utf8')) || {}
  } catch {
    return {}
  }
}
const 记使用 = (name) => {
  try {
    const all = 读使用()
    const row = all[name] && typeof all[name] === 'object' ? all[name] : {}
    all[name] = { n: (Number(row.n) || 0) + 1, last: Date.now() }
    mkdirSync(家目录, { recursive: true })
    writeFileSync(使用文件, JSON.stringify(all, null, 2) + '\n', 'utf8')
  } catch {
    /* 使用记录写不进去不影响开关 */
  }
}
const 分两组 = (names) => {
  const 用 = []
  const 不用 = []
  for (const n of names) {
    if (不用前缀.some((p) => n === p || n.startsWith(p))) 不用.push(n)
    else 用.push(n)
  }
  return { 用, 不用 }
}

// 每个会话作用域一层屏蔽：agentId -> { lift, names }
const 会话遮罩 = new Map()
// 持久模式恢复只做一次：避免每次 assemble 都重套一层
const 已恢复 = new WeakSet()

const 读状态 = () => {
  try {
    return JSON.parse(readFileSync(状态文件, 'utf8')) || {}
  } catch {
    return {}
  }
}

const 写状态 = (mode, extra = {}) => {
  try {
    mkdirSync(家目录, { recursive: true })
    writeFileSync(状态文件, JSON.stringify({ mode, at: new Date().toISOString(), ...extra }, null, 2) + '\n', 'utf8')
  } catch {
    /* 状态文件只是给人看的，写不进去不影响开关 */
  }
}

const 一眼看清 = (agent) => {
  const 记录 = agent && 会话遮罩.get(String(agent.id))
  if (!记录) return 'work'
  return 记录.kind === 'basic' ? 'basic' : 记录.kind === 'memory-tail' ? 'memory-tail' : 'chat'
}

export function registerToolsToggle(ctx) {
  try {
    注册开关(ctx)
  } catch (error) {
    // 组件挂载失败不能没声音：记一笔自己的日志，再原样往外抛（让宿主把组件标成失败）。
    const 消息 = `[tools-toggle] 注册失败：${error?.message || error}`
    try {
      ctx.logger?.error?.(消息)
    } catch {
      /* 日志都写不了就算了，别在错误路径上再抛一次 */
    }
    console.error(消息)
    throw error
  }
}

// 真正的注册逻辑；抛错由上面的包装统一记录。以前这段在 index.js 里被 try/catch 包着，
// 拆成独立组件后由 cordis 直接调 apply，所以兜底挪到这里。
function 注册开关(ctx) {
  // 注册开关本身。它在聊天模式下也必须活着，否则就再也切不回来了。
  ctx.tools.register({
    name: 工具名,
    description:
      '工具开关：按组收起/放回工具，下一轮生效，不用重启。basic 收起冷门组（B站/视频/音频/图库/表情/转写/图像生成等），常用工具照常；memory-tail 收起低频记忆工具（保留核心）；chat 全收起（只留本开关）；work 全部放回；catalog 列出收起工具；open 按 names 放回（逗号/顿号/空格分隔）；status 看状态。',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['basic', 'chat', 'work', 'memory-tail', 'catalog', 'open', 'status'],
          description: 'basic 冷门组收起 / memory-tail 低频记忆工具收起 / chat 全收起 / work 全部放回 / catalog 列出收起工具 / open 按 names 放回 / status 查看状态',
        },
        names: {
          type: 'string',
          description: 'open 用：要放回的工具名（逗号/顿号/空格分隔）',
        },
      },
      required: ['mode'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          mode: { type: 'string' },
          hidden: { type: 'number' },
          message: { type: 'string' },
        },
        required: ['ok', 'mode', 'message'],
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.message ?? '') }]
      },
    },
    async execute(args, exec) {
      const mode = String(args?.mode || 'status')
      const agent = exec?.agent
      const actx = agent?.ctx

      // catalog：只列「被收起」的工具 + 一句话说明，让我自己看着定开哪个（不花 schema 成本）
      if (mode === 'catalog') {
        const 记录 = 会话遮罩.get(String(agent?.id || ''))
        const hidden = 记录?.names || []
        if (!hidden.length) return { ok: true, mode, hidden: 0, message: '现在没有收起的工具。' }
        // 按前缀归组：同一个插件的十几个工具只占一行，不再逐个铺开
        const 组 = new Map()
        for (const n of hidden) {
          const 命中 = 不用前缀.find((p) => n === p || n.startsWith(p)) || (记忆长尾.includes(n) ? 'memory-tail' : '其它')
          if (!组.has(命中)) 组.set(命中, [])
          组.get(命中).push(n)
        }
        const lines = [...组.entries()].map(([k, ns]) => {
          const 样本 = ns.slice(0, 6).join('、') + (ns.length > 6 ? '…' : '')
          return '- ' + k + '：' + ns.length + ' 个（' + 样本 + '）'
        })
        return {
          ok: true,
          mode,
          hidden: hidden.length,
          message: '已收起 ' + hidden.length + ' 个，按组：\n' + lines.join('\n') + '\n要放回哪几个：' + 工具名 + ' mode=open names=…',
        }
      }

      // open：从收起名单里放回指定几个，其余继续收着
      if (mode === 'open') {
        const 要开 = String(args?.names || '').split(/[，,、\s]+/).map((s) => s.trim()).filter(Boolean)
        if (!要开.length) return { ok: false, mode, message: 'open 需要 names（逗号分隔的工具名）' }
        const 记录 = 会话遮罩.get(String(agent?.id || ''))
        if (!记录) return { ok: false, mode, message: '现在没有收起的工具可放回。' }
        const 留 = 记录.names.filter((n) => !要开.includes(n))
        try { 记录.lift() } catch { /* 旧遮罩撤不掉也继续 */ }
        会话遮罩.delete(String(agent?.id || ''))
        if (!留.length) {
          写状态('work')
          return { ok: true, mode: 'work', hidden: 0, message: '已放回 ' + 要开.join('、') + '，工具都在了。' }
        }
        let lift
        try { lift = actx.tools.restrict({ deny: 留 }) } catch (error) {
          return { ok: false, mode, message: '放回失败：' + (error?.message || error) }
        }
        会话遮罩.set(String(agent?.id || ''), { lift, names: 留, kind: 记录.kind || 'chat' })
        写状态(记录.kind || 'chat', { hidden: 留.length })
        return { ok: true, mode: 'chat', hidden: 留.length, message: '已放回 ' + 要开.join('、') + '；仍收起 ' + 留.length + ' 个。' }
      }

      if (mode === 'status') {
        const 记录 = 会话遮罩.get(String(agent?.id || ''))
        const 当前 = 一眼看清(agent)
        const 数量 = 记录?.names?.length || 0
        return {
          ok: true,
          mode: 当前,
          hidden: 数量,
          message:
            当前 === 'chat'
              ? `现在是聊天模式：已收起 ${数量} 个全局工具，只留 ${工具名}。要干活就 ${工具名} mode=work。`
              : 当前 === 'basic'
                ? `现在是基础模式：收起 ${数量} 个长期不用的工具，常用工具都在。要全放回 ${工具名} mode=work；要全收起 mode=chat。`
                : 当前 === 'memory-tail'
                  ? `现在是记忆精简模式：收起 ${数量} 个低频记忆工具，memory_read/write/core 等常用仍在。临时放回 ${工具名} mode=open names=…；全放回 mode=work。`
                  : `现在是干活模式：工具都在。想省上下文就 ${工具名} mode=basic；要单纯聊天就 mode=chat。`,
        }
      }

      if (mode !== 'chat' && mode !== 'work' && mode !== 'basic' && mode !== 'memory-tail') {
        return { ok: false, mode: 'unknown', message: `没有这个模式：${mode}（只认 basic / memory-tail / chat / work / catalog / open / status）` }
      }

      if (!actx || typeof actx.tools?.restrict !== 'function') {
        return { ok: false, mode, message: '拿不到会话作用域（agent.ctx），这次切换没生效；换个入口再试。' }
      }

      const key = String(agent.id || '')

      // basic：只挡「从来不用」的那组，常用工具照常——这是压工具说明的主要入口
      if (mode === 'basic') {
        const 旧 = 会话遮罩.get(key)
        if (旧) {
          try { 旧.lift() } catch { /* 旧遮罩撤不掉也继续 */ }
          会话遮罩.delete(key)
        }
        let all = []
        try { all = ctx.tools.getAll() || [] } catch (error) {
          return { ok: false, mode, message: `读不到工具名单：${error?.message || error}` }
        }
        const names = all.map((d) => d.name).filter((n) => n !== 工具名)
        const { 不用 } = 分两组(names)
        if (!不用.length) return { ok: true, mode: 'basic', hidden: 0, message: '没有可按组收起的工具（目录里没有 bili_/video_ 这些）。' }
        let lift
        let 实际 = 不用
        try {
          lift = actx.tools.restrict({ deny: 不用 })
        } catch (error) {
          实际 = []
          for (const n of 不用) {
            try { actx.tools.restrict({ deny: [n] }); 实际.push(n) } catch { /* 挡不住就跳过 */ }
          }
          if (!实际.length) return { ok: false, mode, message: `一个都挡不住：${error?.message || error}` }
          lift = () => {}
        }
        会话遮罩.set(key, { lift, names: 实际, kind: 'basic' })
        写状态('basic', { hidden: 实际.length })
        return {
          ok: true,
          mode: 'basic',
          hidden: 实际.length,
          message: `已只收起 ${实际.length} 个长期不用的（B站/视频/音频/图库/表情/图像生成等）；这组不会因为用过一次就自动回来，要临时放回：${工具名} mode=open names=…。`,
        }
      }

      if (mode === 'memory-tail') {
        const 旧 = 会话遮罩.get(key)
        if (旧) { try { 旧.lift() } catch { /* ignore */ } 会话遮罩.delete(key) }
        let all = []
        try { all = ctx.tools.getAll() || [] } catch (error) { return { ok: false, mode, message: `读不到工具名单：${error?.message || error}` } }
        const names = all.map((d) => d.name).filter((n) => 记忆长尾.includes(n))
        if (!names.length) return { ok: true, mode: 'memory-tail', hidden: 0, message: '没有可收起的低频记忆工具。' }
        let lift
        let 实际 = names
        try { lift = actx.tools.restrict({ deny: names }) } catch (error) {
          实际 = []
          for (const n of names) { try { actx.tools.restrict({ deny: [n] }); 实际.push(n) } catch { /* skip */ } }
          if (!实际.length) return { ok: false, mode, message: `一个都挡不住：${error?.message || error}` }
          lift = () => {}
        }
        会话遮罩.set(key, { lift, names: 实际, kind: 'memory-tail' })
        写状态('memory-tail', { hidden: 实际.length })
        return { ok: true, mode: 'memory-tail', hidden: 实际.length, message: `已收起 ${实际.length} 个低频记忆工具（保留 memory_read/write/core 等常用 9 个）。临时放回：${工具名} mode=open names=…；全放回 mode=work。` }
      }
      if (mode === 'work') {
        const 记录 = 会话遮罩.get(key)
        if (记录) {
          try {
            记录.lift()
          } catch (error) {
            return { ok: false, mode, message: `恢复失败：${error?.message || error}` }
          }
          会话遮罩.delete(key)
        }
        写状态('work')
        return { ok: true, mode: 'work', hidden: 0, message: '工具全部恢复了。下一轮就能用。' }
      }

      // chat：先算「要挡谁」——全局工具里除自己以外的全部
      let names = []
      try {
        const all = ctx.tools.getAll() || []
        names = all.map((d) => d.name).filter((n) => n !== 工具名)
      } catch (error) {
        return { ok: false, mode, message: `读不到工具名单：${error?.message || error}` }
      }
      if (!names.length) return { ok: true, mode: 'chat', hidden: 0, message: '本来就没有别的全局工具可收。' }

      // 已经遮过就先把旧的撤掉，避免叠层
      const 旧 = 会话遮罩.get(key)
      if (旧) {
        try {
          旧.lift()
        } catch {
          /* 旧的撤不掉也继续，下面会重新遮一层 */
        }
        会话遮罩.delete(key)
      }

      let lift
      let 实际 = names
      try {
        lift = actx.tools.restrict({ deny: names })
      } catch (error) {
        // 名单里混进了作用域工具 / 已注销的名字时，逐个剔除后重试一次
        实际 = []
        for (const n of names) {
          try {
            actx.tools.restrict({ deny: [n] })
            实际.push(n)
          } catch {
            /* 这个名字挡不住，跳过 */
          }
        }
        if (!实际.length) return { ok: false, mode, message: `一个都挡不住：${error?.message || error}` }
        lift = () => {}
      }

      会话遮罩.set(key, { lift, names: 实际, kind: 'chat' })
      写状态('chat', { hidden: 实际.length })
      return {
        ok: true,
        mode: 'chat',
        hidden: 实际.length,
        message: `已切到聊天模式：收起 ${实际.length} 个全局工具，只留 ${工具名}。下一轮生效；要干活就 ${工具名} mode=work。`,
      }
    },
  })

  // 2026-12-11（丹阳）：basic 要持久——新会话/重启后按上次的模式自动恢复；只在 assemble 时补一次，
  // 不再每次改工具表（每改一次就多一版说明、断一次缓存）。
  ctx.on?.('system-prompt/assemble', async (_assembly, context, next) => {
    try {
      const agent = context?.agent
      const 上次模式 = 读状态().mode
      if (agent && !已恢复.has(agent) && (上次模式 === 'basic' || 上次模式 === 'memory-tail')) {
        const actx = agent.ctx
        if (actx && typeof actx.tools?.restrict === 'function' && !会话遮罩.has(String(agent.id || ''))) {
          const all = ctx.tools.getAll() || []
          const names = all.map((d) => d.name).filter((n) => n !== 工具名)
          const 不用 = 上次模式 === 'basic' ? 分两组(names).不用 : names.filter((n) => 记忆长尾.includes(n))
          if (不用.length) {
            try {
              const lift = actx.tools.restrict({ deny: 不用 })
              会话遮罩.set(String(agent.id || ''), { lift, names: 不用, kind: 上次模式 })
            } catch {
              /* 恢复失败就保持全量，不挡干活 */
            }
          }
          已恢复.add(agent)
        }
      }
    } catch {
      /* 恢复失败不影响本轮 */
    }
    return next()
  })

  // 2026-12-11（丹阳）：记「哪天真用过」——用过一次就进常用组，几天不碰才退回不用组
  // 直接调用的工具走 session/event；run_code 里内嵌的工具走 ptc-dispatch-log（实测只挂前者时只记到 run_code）
  ctx.on?.('session/event', (_session, event) => {
    try {
      if (event?.type === 'tool/call' && event.data?.name) 记使用(String(event.data.name))
    } catch {
      /* 记不上就算了，不影响调用 */
    }
  })
  ctx.on?.('tools/ptc-dispatch-log', async (dispatch, next) => {
    try {
      if (dispatch?.name) 记使用(String(dispatch.name))
    } catch {
      /* 记不上就算了，不影响调用 */
    }
    return next()
  })
  ctx.logger?.info?.(`[tools-toggle] 已挂上（状态文件：${状态文件}，上次：${读状态().mode || 'work'}）`)
}

// 组件入口：本文件作为同一包里的第二个子组件（dsh-puppet-memory/toggle）挂载时，
// cordis 调用 apply(ctx)。核心组件不再调用 registerToolsToggle。
export const apply = registerToolsToggle

