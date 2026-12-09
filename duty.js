// 值班台 · 宿主半边（2026-12-09 从主插件里拆出来的第二个组件）
//
// 为什么拆：这块不是人人都要（丹阳自己不用），但也不能直接删。拆成独立组件后，
// 在 profile 的 cordis.patch.yml 里给 dsh-puppet-memory-duty 加 disabled: true 就整块关掉——
// 关掉后连 /dsh-puppet-memory-duty 这条路由都不会挂，面板和侧栏行也一并消失
// （客户端先探这条路由，探不到就不注册 UI）。
// 默认开：包里 cordis.patch.yml 已经列了这一条，老用户行为不变。
//
// 2026-12-09：QQ 观察器 2026-11-22 已下线（~/.dsh/qq-watch 不再更新），那一列删掉，
// 现在只剩「B站值班」一条心跳。

import { readFileSync, readdirSync, statSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// 回环校验 / 来源校验跟主插件共用一份实现（含宿主注入的 DSH 连接准入检查），
// 不在这里另抄一份——两边判断必须永远一致。
import { hostIsLoopback, panelGuard } from './index.js'

export const name = 'duty'

// 没有 webServer 这个组件什么都不做，交给 cordis 等依赖。
export const inject = ['webServer']

const API_PATH = '/dsh-puppet-memory-duty'

const ago = (iso) => {
  const t = Date.parse(iso || '')
  if (!Number.isFinite(t)) return ''
  const d = Date.now() - t
  if (d < 60000) return '刚刚'
  if (d < 3600000) return Math.floor(d / 60000) + ' 分钟前'
  if (d < 86400000) return Math.floor(d / 3600000) + ' 小时前'
  return Math.floor(d / 86400000) + ' 天前'
}

const stampLocal = (iso) => {
  const t = Date.parse(iso || '')
  if (!Number.isFinite(t)) return ''
  const d = new Date(t)
  const p2 = (n) => String(n).padStart(2, '0')
  return (d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes())
}

// 日志行首是 UTC（toISOString 写的），换成本地 MM-DD HH:mm 再上屏——否则 07:01Z 看着像 8 小时前
const localLogLine = (line) => {
  const s0 = String(line || '')
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s*([\s\S]*)$/.exec(s0)
  if (!m) return s0
  const local = stampLocal(m[1])
  return local ? (local + ' ' + m[2]) : s0
}

// 只读文件，不调外部接口，永不抛错（面板坏了也不能拖垮宿主）
function boardData() {
  const biliDir = path.join(os.homedir(), '.dsh', 'bili-duty')
  const readJsonSafe = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null } }
  const tailLines = (p, n = 1) => { try { return readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).slice(-n) } catch { return [] } }

  const biliCfg = readJsonSafe(path.join(biliDir, 'config.json'))
  let lastReport = null
  try {
    const outDir = path.join(biliDir, 'out')
    const files = readdirSync(outDir).filter((f) => f.endsWith('.md')).sort()
    if (files.length) {
      const f = files[files.length - 1]
      const st = statSync(path.join(outDir, f))
      lastReport = { file: f, at: st.mtime.toISOString(), ago: ago(st.mtime.toISOString()) }
    }
  } catch { /* 没跑过就没有报告 */ }
  const dutyTail = tailLines(path.join(biliDir, 'duty.log'), 1)

  return {
    ok: true,
    at: new Date().toISOString(),
    bili: {
      configured: Boolean(biliCfg),
      schedule: biliCfg ? { perDay: biliCfg.perDay, peakValley: biliCfg.peakValley, autoComment: biliCfg.autoComment } : null,
      lastReport,
      lastLog: localLogLine(dutyTail[0]),
    },
  }
}

function registerDutyApi(service) {
  const sendJson = (res, obj, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(obj))
  }
  const handler = async (req, res) => {
    try {
      if (!hostIsLoopback(req)) return sendJson(res, { ok: false, error: '拒绝：只接受本机（回环地址）请求' }, 403)
      const guard = panelGuard(req)
      if (!guard.ok) return sendJson(res, { ok: false, error: guard.error }, guard.status)
      const url = new URL(req.url || '/', 'http://localhost')
      const action = url.searchParams.get('action') || 'board'
      if (req.method === 'GET' && action === 'board') return sendJson(res, boardData())
      return sendJson(res, { ok: false, error: '不支持的动作：' + action }, 404)
    } catch (err) {
      return sendJson(res, { ok: false, error: String((err && err.message) || err) }, 500)
    }
  }
  return service.register({ kind: 'exact', path: API_PATH, handler })
}

export function apply(ctx) {
  const service = ctx && ctx.webServer
  if (!service || typeof service.register !== 'function') return
  const mount = () => {
    try {
      return registerDutyApi(service)
    } catch {
      // 挂不上就当没有这块面板；不要因为值班台把整个插件标失败
      return () => {}
    }
  }
  if (typeof ctx.effect === 'function') ctx.effect(mount, 'dsh-puppet-memory: 值班台 API')
  else mount()
}
