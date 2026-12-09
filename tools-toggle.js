// 工具开关（原 dsh-tools-toggle，2026-12-09 并进木偶记忆）· 宿主半边
//
// 一个开关：聊天时把工具收起来，干活时放回去。
//
// 做法（都是 DSH 现成 API，不碰宿主内部）：
//   · ctx.tools.definitions(undefined) 读「全局工具」名单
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

const 工具名 = 'tools_toggle'

// 每个会话作用域一层屏蔽：agentId -> { lift, names }
const 会话遮罩 = new Map()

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
  const 已遮 = agent && 会话遮罩.has(String(agent.id))
  return 已遮 ? 'chat' : 'work'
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
      '工具开关：mode=chat 把工具全部收起（只留这个开关本身）；mode=catalog 列出收起工具的简要说明（让我自己判断要不要开）；mode=open 放回指定的几个（names=逗号分隔）；mode=work 全部放回；mode=status 看状态。下一轮生效，不用重启。',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['chat', 'work', 'catalog', 'open', 'status'],
          description: 'chat=收起工具；catalog=列出收起工具的说明；open=放回 names 里的工具；work=恢复全部；status=查看状态',
        },
        names: {
          type: 'string',
          description: 'open 用：要放回的工具名，逗号/顿号/空格分隔',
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
        let defs = []
        try { defs = ctx.tools.definitions(undefined) || [] } catch { defs = [] }
        const 描述 = new Map(defs.map((d) => [d.name, String(d.description || '').replace(/\s+/g, ' ')]))
        const lines = hidden.map((n) => {
          const d = 描述.get(n) || ''
          return d ? '- ' + n + '：' + d.slice(0, 60) : '- ' + n
        })
        return { ok: true, mode, hidden: hidden.length, message: '已收起 ' + hidden.length + ' 个（要哪个用 open）：\n' + lines.join('\n') }
      }

      // open：从收起名单里放回指定几个，其余继续收着
      if (mode === 'open') {
        const 要开 = String(args?.names || '').split(/[，,、\s]+/).map((s) => s.trim()).filter(Boolean)
        if (!要开.length) return { ok: false, mode, message: 'open 需要 names（逗号分隔的工具名）' }
        const 记录 = 会话遮罩.get(String(agent?.id || ''))
        if (!记录) return { ok: false, mode, message: '现在不是 chat 模式，没有收起的工具可放回。' }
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
        会话遮罩.set(String(agent?.id || ''), { lift, names: 留 })
        写状态('chat', { hidden: 留.length })
        return { ok: true, mode: 'chat', hidden: 留.length, message: '已放回 ' + 要开.join('、') + '；仍收起 ' + 留.length + ' 个。' }
      }

      if (mode === 'status') {
        const 记录 = 会话遮罩.get(String(agent?.id || ''))
        return {
          ok: true,
          mode: 一眼看清(agent),
          hidden: 记录?.names?.length || 0,
          message:
            一眼看清(agent) === 'chat'
              ? `现在是聊天模式：已收起 ${记录?.names?.length || 0} 个全局工具，只留 ${工具名}。要干活就 ${工具名} mode=work。`
              : `现在是干活模式：工具都在。要单纯聊天就 ${工具名} mode=chat。`,
        }
      }

      if (mode !== 'chat' && mode !== 'work') {
        return { ok: false, mode: 'unknown', message: `没有这个模式：${mode}（只认 chat / work / status）` }
      }

      if (!actx || typeof actx.tools?.restrict !== 'function') {
        return { ok: false, mode, message: '拿不到会话作用域（agent.ctx），这次切换没生效；换个入口再试。' }
      }

      const key = String(agent.id || '')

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
        const all = ctx.tools.definitions(undefined) || []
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

      会话遮罩.set(key, { lift, names: 实际 })
      写状态('chat', { hidden: 实际.length })
      return {
        ok: true,
        mode: 'chat',
        hidden: 实际.length,
        message: `已切到聊天模式：收起 ${实际.length} 个全局工具，只留 ${工具名}。下一轮生效；要干活就 ${工具名} mode=work。`,
      }
    },
  })

  ctx.logger?.info?.(`[tools-toggle] 已挂上（状态文件：${状态文件}，上次：${读状态().mode || 'work'}）`)
}

// 组件入口：本文件作为同一包里的第二个子组件（dsh-puppet-memory/toggle）挂载时，
// cordis 调用 apply(ctx)。核心组件不再调用 registerToolsToggle。
export const apply = registerToolsToggle

