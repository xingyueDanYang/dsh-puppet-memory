// 2026-12-31 会话记忆面板「对话屏蔽」：面板接口 + 对齐预览（不启动真实 DSH）
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-puppet-dmask-'))
process.env.DSH_MEMORY_DIR = TMP
for (const sub of ['behavior', 'behavior/diary', 'state', 'deep', 'array']) fs.mkdirSync(path.join(TMP, sub), { recursive: true })
fs.writeFileSync(path.join(TMP, 'config.json'), JSON.stringify({ enabled: true, backup: { enabled: false } }))

const mod = await import(new URL('../index.js', import.meta.url).href)
const { planDialogueMask } = await import(new URL('../lib/sessionmem.js', import.meta.url).href)
const { registerBackupApi, sessionMemory } = mod

let pass = 0
const fails = []
function ok(name, cond, extra = '') {
  if (cond) pass += 1
  else fails.push(name + (extra ? `（${extra}）` : ''))
}

// ---------- 假 req / res（沿用 backup-api.mjs 的写法） ----------
class FakeReq extends EventEmitter {
  constructor({ method = 'GET', url = '/', headers = {} } = {}) {
    super()
    this.method = method; this.url = url; this.headers = headers; this.destroyed = false
  }
  destroy() { this.destroyed = true }
}
function makeRes() {
  return {
    statusCode: 0, headers: {}, body: '', finished: false,
    writeHead(status, headers) { this.statusCode = status; this.headers = headers || {} },
    end(body = '') { this.body = String(body); this.finished = true },
  }
}
function sendBody(req, obj) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8')
  queueMicrotask(() => { req.emit('data', buf); req.emit('end') })
  return req
}
async function call(handler, opts = {}) {
  const req = new FakeReq(opts)
  const res = makeRes()
  if (opts.body !== undefined) sendBody(req, opts.body)
  await handler(req, res)
  let json = null
  try { json = JSON.parse(res.body) } catch {}
  return { status: res.statusCode, json }
}

// ---------- 假活会话 ----------
const SID = 'session-dmask-test'
const surface = { nodes: [10, 20, 30, 40, 50, 60] }
const events = new Map([
  [10, { seq: 10, type: 'system/message', data: { message: { content: [{ type: 'text', text: '系统提示词' }] } } }],
  [20, { seq: 20, type: 'user/message', data: { id: 'msg-20', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '第一句提问' }] } }],
  [30, { seq: 30, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '我来调用工具' }] } } }],
  [40, { seq: 40, type: 'tool/result', data: { message: { content: [{ type: 'text', text: '工具结果内容' }] } } }],
  [50, { seq: 50, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '最终回答' }] } } }],
  [60, { seq: 60, type: 'user/message', data: { id: 'msg-60', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '谢谢' }] } }],
])
let seqNow = 100
const appended = []
const sess = {
  header: { id: SID },
  surface,
  eventAt: (s) => events.get(s),
  append(type, message, opts) {
    appended.push({ type, message, opts })
    const ev = { seq: seqNow, type, data: message }
    events.set(seqNow, ev)
    const i = surface.nodes.indexOf(opts.surfaceOp.startSeq)
    const j = surface.nodes.indexOf(opts.surfaceOp.endSeq)
    surface.nodes = [...surface.nodes.slice(0, i), seqNow, ...surface.nodes.slice(j + 1)]
    seqNow += 1
    return ev
  },
}

try {
  // ---------- 1. 对齐预览（纯函数） ----------
  const p1 = planDialogueMask(sess, { fromSeq: 30, toSeq: 30 })
  ok('选区只点到带工具的 assistant → 自动补到 tool/result', p1.ok && p1.fromSeq === 30 && p1.toSeq === 40 && p1.shadowedCount === 2 && p1.aligned === true, JSON.stringify(p1))
  const p2 = planDialogueMask(sess, { fromSeq: 40, toSeq: 40 })
  ok('选区起点落在 tool/result → 回退到块首', p2.ok && p2.fromSeq === 30 && p2.toSeq === 40 && p2.aligned === true, JSON.stringify(p2))
  const p3 = planDialogueMask(sess, { fromSeq: 20, toSeq: 30 })
  ok('结束在 assistant 且后面跟工具 → 一并补上', p3.ok && p3.fromSeq === 20 && p3.toSeq === 40 && p3.shadowedCount === 3, JSON.stringify(p3))
  const p4 = planDialogueMask(sess, { fromSeq: 20, toSeq: 20 })
  ok('普通文本选区不对齐、不改范围', p4.ok && p4.fromSeq === 20 && p4.toSeq === 20 && p4.shadowedCount === 1 && p4.aligned === false, JSON.stringify(p4))
  const p5 = planDialogueMask(sess, { fromSeq: 20, toSeq: 50 })
  ok('普通多节点选区原样保留', p5.ok && p5.fromSeq === 20 && p5.toSeq === 50 && p5.shadowedCount === 4 && p5.aligned === false, JSON.stringify(p5))
  ok('拒绝从系统提示词主节点开始', planDialogueMask(sess, { fromSeq: 10, toSeq: 20 }).ok === false)
  ok('拒绝不存在的 seq', planDialogueMask(sess, { fromSeq: 20, toSeq: 999 }).ok === false)
  ok('拒绝反向区间', planDialogueMask(sess, { fromSeq: 50, toSeq: 20 }).ok === false)
  ok('拒绝非整数', planDialogueMask(sess, { fromSeq: 'x', toSeq: 20 }).ok === false)

  // ---------- 2. 宿主 HTTP 接口 ----------
  const routes = new Map()
  const service = { register(route) { const k = route.kind + ':' + route.path; routes.set(k, route); return () => routes.delete(k) } }
  registerBackupApi(service, { getLiveSession: (id) => (mod.normalizeSessionId(id) === mod.normalizeSessionId(SID) ? sess : null) })
  const handler = routes.get('exact:/dsh-puppet-memory-api')?.handler
  ok('注册了宿主 API', typeof handler === 'function')
  const H = { host: '127.0.0.1:63624' }

  const v1 = await call(handler, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=' + SID, headers: H })
  ok('dialogue-view 返回 200 且 live=true', v1.status === 200 && v1.json?.ok === true && v1.json?.live === true, JSON.stringify(v1).slice(0, 200))
  ok('dialogue-view 列出 surface 全部节点', v1.json?.count === 6 && v1.json?.nodes?.length === 6, String(v1.json?.count))
  ok('dialogue-view 标出系统提示不可选', v1.json.nodes[0].locked === true && v1.json.nodes[1].locked === false)
  ok('dialogue-view 给中文标签', v1.json.nodes[1].label === '你' && v1.json.nodes[2].label === '雪风' && v1.json.nodes[3].label === '工具结果', JSON.stringify(v1.json.nodes.map((n) => n.label)))
  ok('dialogue-view 带预览文字', String(v1.json.nodes[1].preview).includes('第一句提问') && String(v1.json.nodes[3].preview).includes('工具结果内容'))
  ok('dialogue-view 给用户消息带 messageId（= event.data.id），助手/工具节点不带', v1.json.nodes[1].messageId === 'msg-20' && v1.json.nodes[5].messageId === 'msg-60' && v1.json.nodes[2].messageId === undefined && v1.json.nodes[3].messageId === undefined, JSON.stringify(v1.json.nodes.map((n) => [n.seq, n.messageId])))
  const vEmpty = await call(handler, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=session-nope', headers: H })
  ok('没有活句柄的会话：live=false、不报错', vEmpty.status === 200 && vEmpty.json?.ok === true && vEmpty.json?.live === false && vEmpty.json?.nodes?.length === 0)

  const pv = await call(handler, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask-preview', headers: H, body: { session: SID, fromSeq: 30, toSeq: 30 } })
  ok('dialogue-mask-preview 先对齐再给预览', pv.status === 200 && pv.json?.ok === true && pv.json?.fromSeq === 30 && pv.json?.toSeq === 40 && pv.json?.shadowedCount === 2 && pv.json?.aligned === true, JSON.stringify(pv.json))
  ok('预览不写会话（还没 append）', appended.length === 0)
  const pvBad = await call(handler, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask-preview', headers: H, body: { session: SID, fromSeq: 10, toSeq: 20 } })
  ok('预览拦下从系统提示词开始', pvBad.status === 400 && pvBad.json?.ok === false, JSON.stringify(pvBad.json))

  const mk = await call(handler, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask', headers: H, body: { session: SID, fromSeq: 30, toSeq: 30, reason: '测试' } })
  ok('dialogue-mask 成功并回实际范围', mk.status === 200 && mk.json?.ok === true && mk.json?.fromSeq === 30 && mk.json?.toSeq === 40 && mk.json?.aligned === true && mk.json?.seq === 100, JSON.stringify(mk.json))
  ok('只 append 了一次', appended.length === 1)
  ok('走 surface replace 并覆盖 30/40', JSON.stringify(appended[0]?.opts?.surfaceOp) === JSON.stringify({ op: 'replace', startSeq: 30, endSeq: 40 }) && JSON.stringify(appended[0]?.opts?.sourceEventSeqs) === '[30,40]', JSON.stringify(appended[0]?.opts))
  ok('占位是 user/message + puppet-dialogue-mask', appended[0]?.type === 'user/message' && appended[0]?.message?.source?.kind === 'puppet-dialogue-mask' && String(appended[0]?.message?.content?.[0]?.text).includes('对话已屏蔽'))
  const st = sessionMemory().stateOf(SID)
  ok('maskedSpans 留痕写进 state', st.maskedSpans?.length === 1 && st.maskedSpans[0].fromSeq === 30 && st.maskedSpans[0].toSeq === 40 && st.maskedSpans[0].seq === 100 && st.maskedSpans[0].reason === '测试', JSON.stringify(st.maskedSpans))
  ok('对话屏蔽不动本会话注入屏蔽表', st.suppressed.length === 0)

  const v2 = await call(handler, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=' + SID, headers: H })
  ok('屏蔽后 surface 变短、原节点不在列表里', v2.json?.count === 5 && !v2.json.nodes.some((n) => n.seq === 30 || n.seq === 40), JSON.stringify(v2.json?.nodes?.map((n) => n.seq)))
  ok('占位节点标成「已屏蔽占位」', v2.json?.nodes?.some((n) => n.seq === 100 && n.label === '已屏蔽占位' && n.placeholder === true), JSON.stringify(v2.json?.nodes?.map((n) => [n.seq, n.label])))
  ok('占位节点不带 messageId（占位行上不会长出快捷按钮）；没被遮的用户消息仍带', v2.json?.nodes?.find((n) => n.seq === 100)?.messageId === undefined && v2.json.nodes.find((n) => n.seq === 20)?.messageId === 'msg-20' && v2.json.nodes.find((n) => n.seq === 60)?.messageId === 'msg-60', JSON.stringify(v2.json.nodes.map((n) => [n.seq, n.messageId])))

  const noLive = await call(handler, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask', headers: H, body: { session: 'session-nope', fromSeq: 20, toSeq: 20 } })
  ok('没活句柄时拒绝屏蔽（409）', noLive.status === 409 && noLive.json?.ok === false, JSON.stringify(noLive.json))
  ok('拒绝没有再 append', appended.length === 1)

  const noLivePreview = await call(handler, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask-preview', headers: H, body: { session: 'session-nope', fromSeq: 20, toSeq: 20 } })
  ok('没活句柄时预览也 409', noLivePreview.status === 409)

  // 没传 live 的下线兼容：接口不应炸，只是 live=false
  const routes2 = new Map()
  registerBackupApi({ register(r) { routes2.set(r.kind + ':' + r.path, r); return () => {} } })
  const h2 = routes2.get('exact:/dsh-puppet-memory-api').handler
  const v3 = await call(h2, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=' + SID, headers: H })
  ok('不传 live 时 dialogue-view 仍 200/live=false', v3.status === 200 && v3.json?.live === false)

  // ---------- 3. apply() 全链路：记忆层给短 id，ctx.sessions 的 key 带 session- 前缀 ----------
  const WIRE_SID = 'session-dmask-wire-test'
  const WIRE_RAW = 'dmask-wire-test'
  let wnodes = [1, 2, 3, 4]
  const wevs = new Map([
    [1, { seq: 1, type: 'system/message', data: { message: { content: [{ type: 'text', text: 'sys' }] } } }],
    [2, { seq: 2, type: 'user/message', data: { id: 'msg-hi', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } }],
    [3, { seq: 3, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'yo' }] } } }],
    [4, { seq: 4, type: 'user/message', data: { id: 'msg-next', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'next' }] } }],
  ])
  const wireSess = {
    header: { id: WIRE_SID },
    surface: { get nodes() { return wnodes } },
    eventAt: (s) => wevs.get(s),
    append(type, message, opts) {
      const ev = { seq: 100, type, data: message }
      wevs.set(100, ev)
      const i = wnodes.indexOf(opts.surfaceOp.startSeq)
      const j = wnodes.indexOf(opts.surfaceOp.endSeq)
      wnodes = [...wnodes.slice(0, i), 100, ...wnodes.slice(j + 1)]
      return ev
    },
  }
  const lookups = []
  const wireSessions = { get(id) { lookups.push(id); return id === WIRE_SID ? wireSess : undefined }, flush() {} }
  const wireRoutes = new Map()
  const wireWs = { register(r) { wireRoutes.set(r.kind + ':' + r.path, r); return () => wireRoutes.delete(r.kind + ':' + r.path) } }
  const wireCtx = {
    on() { return () => {} },
    tools: { register() {} },
    effect(fn) { try { fn() } catch {} },
    get(name) { if (name === 'sessions') return wireSessions; if (name === 'webServer') return wireWs; return null },
    webServer: wireWs,
    inject() {},
  }
  try { mod.apply(wireCtx); ok('apply() 不炸，webServer 路由已挂', typeof wireRoutes.get('exact:/dsh-puppet-memory-api')?.handler === 'function') }
  catch (err) { ok('apply() 不炸', false, String(err?.message || err)) }
  const wh = wireRoutes.get('exact:/dsh-puppet-memory-api')?.handler
  if (wh) {
    const wv = await call(wh, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=' + WIRE_RAW, headers: H })
    ok('dialogue-view 拿短 id 也能找到带 session- 前缀的活会话', wv.status === 200 && wv.json?.live === true && wv.json?.count === 4, JSON.stringify(wv.json).slice(0, 200))
    ok('全链路：节点带 messageId，快捷入口能反查 seq', wv.json?.nodes?.find((n) => n.seq === 2)?.messageId === 'msg-hi' && wv.json.nodes.find((n) => n.seq === 4)?.messageId === 'msg-next', JSON.stringify(wv.json?.nodes?.map((n) => [n.seq, n.messageId])))
    ok('lookup 试过带前缀的真实 key', lookups.includes(WIRE_SID), JSON.stringify(lookups))
    const wm = await call(wh, { method: 'POST', url: '/dsh-puppet-memory-api?action=dialogue-mask', headers: H, body: { session: WIRE_RAW, fromSeq: 2, toSeq: 2 } })
    ok('全链路：dialogue-mask 成功走 surface replace', wm.status === 200 && wm.json?.ok === true && wm.json?.seq === 100, JSON.stringify(wm.json).slice(0, 200))
    const wv2 = await call(wh, { method: 'GET', url: '/dsh-puppet-memory-api?action=dialogue-view&session=' + WIRE_RAW, headers: H })
    ok('全链路：面板再读时看到占位节点', wv2.json?.nodes?.some((n) => n.seq === 100 && n.label === '已屏蔽占位'), JSON.stringify(wv2.json?.nodes?.map((n) => [n.seq, n.label])))
    const wst = sessionMemory().stateOf(WIRE_RAW)
    ok('全链路：maskedSpans 留痕', wst.maskedSpans?.length === 1 && wst.maskedSpans[0].seq === 100)
  }
} finally {
  fs.rmSync(TMP, { recursive: true, force: true })
}

console.log(`\n通过 ${pass} 项，失败 ${fails.length} 项`)
if (fails.length) { for (const f of fails) console.log('  ✗ ' + f); process.exitCode = 1 } else console.log('全部通过')
