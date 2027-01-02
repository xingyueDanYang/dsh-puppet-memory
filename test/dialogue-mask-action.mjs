// 2027-01-02：每条用户消息旁的「屏蔽」入口（client 半边）。
// 用假 React / 假宿主槽把 client.js 装进 vm：验证槽注册、messageId→seq 门控、换回合/换会话刷新、弹窗两种范围与确认请求。
import fs from 'node:fs'
import vm from 'node:vm'

const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const loaded = []
const registered = []
const injected = []
let stateQueue = []
const fakeReact = {
  createElement: (type, props, ...children) => {
    const merged = { ...(props || {}), children }
    if (typeof type === 'function') return type(merged)
    return { type, props: merged }
  },
  Fragment: 'Fragment',
  useState: (init) => {
    let v = typeof init === 'function' ? init() : init
    if (stateQueue.length > 0) v = stateQueue.shift()
    return [v, () => {}]
  },
  useEffect: (fn) => { const cleanup = fn(); if (typeof cleanup === 'function') cleanup() },
  useRef: (v) => ({ current: v }),
}
const fakePrimitives = {
  IconEyeOffOutlineRegular: (props) => ({ type: 'IconEyeOff', props }),
  Modal: (props) => ({ type: 'Modal', props }),
}

// ---- 假活会话视图：按 session 给 dialogue-view 应答 ----
const views = {
  'session-A': { live: true, nodes: [
    { seq: 1, type: 'system/message', label: '系统提示', locked: true, preview: 'sys' },
    { seq: 2, type: 'user/message', label: '你', locked: false, messageId: 'msg-hi', preview: 'hi' },
    { seq: 3, type: 'assistant/message', label: '雪风', locked: false, preview: 'yo' },
  ] },
  'session-B': { live: true, nodes: [
    { seq: 1, type: 'system/message', label: '系统提示', locked: true, preview: 'sys' },
    { seq: 2, type: 'user/message', label: '你', locked: false, messageId: 'msg-b', preview: 'B 的问题' },
  ] },
  'session-C': { live: true, nodes: [
    { seq: 1, type: 'system/message', label: '系统提示', locked: true, preview: 'sys' },
    { seq: 2, type: 'user/message', label: '你', locked: false, messageId: 'msg-c', preview: 'hello C' },
    { seq: 3, type: 'assistant/message', label: '雪风', locked: false, preview: 'hi C' },
  ] },
}
const calls = []
const fakeFetch = async (url, init = {}) => {
  const u = String(url)
  calls.push({ url: u, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null })
  if (u.includes('action=dialogue-view')) {
    const sid = new URL('http://x' + u).searchParams.get('session')
    const v = views[sid] || { live: false, nodes: [] }
    return { ok: true, status: 200, json: async () => ({ ok: true, live: v.live, session: sid, nodes: v.nodes }) }
  }
  if (u.includes('action=dialogue-mask')) {
    const b = init.body ? JSON.parse(init.body) : {}
    return { ok: true, status: 200, json: async () => ({ ok: true, shadowedCount: (b.toSeq - b.fromSeq) + 1, fromSeq: b.fromSeq, toSeq: b.toSeq, aligned: false, seq: 99 }) }
  }
  return { ok: false, status: 404, json: async () => ({ ok: false, error: 'not registered' }) }
}

const ctx = {
  get(name) { return name === 'slots' ? { inject, register } : undefined },
  effect() {},
  locale: { bind: () => () => '' },
}
function inject(name, cb) { injected.push(name); return cb() }
function register(spec, comp) { registered.push({ spec, comp }); return () => {} }
const sandbox = {
  fetch: fakeFetch,
  window: { __ModuleLoader__: { load(entry) { loaded.push(entry) } } },
  require: (name) => {
    if (name === 'react') return fakeReact
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return fakePrimitives
    throw new Error('unexpected require: ' + name)
  },
  console, setTimeout, clearTimeout, setInterval, clearInterval,
}
vm.createContext(sandbox)
new vm.Script(src, { filename: 'client.js' }).runInContext(sandbox)

let failed = 0, passed = 0
const check = (name, cond, extra = '') => {
  if (cond) passed += 1
  else { failed += 1; console.log('  ✗ ' + name + (extra ? `（${extra}）` : '')) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function textOf(node, out = []) {
  if (node === null || node === undefined || node === false || node === true) return out
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out }
  if (Array.isArray(node)) { for (const it of node) textOf(it, out); return out }
  if (typeof node === 'object' && node.props) textOf(node.props.children, out)
  return out
}
function find(node, pred, out = []) {
  if (node === null || node === undefined || typeof node !== 'object') return out
  if (Array.isArray(node)) { for (const it of node) find(it, pred, out); return out }
  if (pred(node)) out.push(node)
  if (node.props) {
    find(node.props.children, pred, out)
    if (node.props.footer) find(node.props.footer, pred, out)
  }
  return out
}
const buttonOf = (comp, messageId) => { const tree = comp({ messageId }); return tree && tree.props ? tree.props.children[0] : null }

const entry = loaded[0]
const module = entry.factory((n) => sandbox.require(n))
module.apply(ctx)
await sleep(0)
const tailReg = registered.find((r) => r.spec.name === 'conversation.chat.turnTail')
const actionReg = registered.find((r) => r.spec.name === 'conversation.chat.user-actions')
check('注入了 conversation.chat.turnTail / conversation.chat.user-actions', injected.includes('conversation.chat.turnTail') && injected.includes('conversation.chat.user-actions'), JSON.stringify(injected))
check('turnTail 桥注册（puppet-memory-mask-bridge，渲染 null）', tailReg?.spec?.id === 'puppet-memory-mask-bridge' && typeof tailReg.comp === 'function' && tailReg.comp({ sessionId: 'x' }) === null)
check('user-actions 动作注册（puppet-memory-mask）', actionReg?.spec?.id === 'puppet-memory-mask' && typeof actionReg.comp === 'function')

// ---- 1. 桥拿 sessionId → 拉 dialogue-view → 按钮只在当前 surface 内的用户消息上出现 ----
tailReg.comp({ sessionId: 'session-A', seq: 10 })
await sleep(260)
check('turnTail 桥按 sessionId 拉了 dialogue-view', calls.some((c) => c.method === 'GET' && c.url.includes('action=dialogue-view') && c.url.includes('session=session-A')), JSON.stringify(calls.slice(-2)))
const btnA = buttonOf(actionReg.comp, 'msg-hi')
check('surface 内的用户消息上有「屏蔽」按钮', btnA && btnA.type === 'button' && btnA.props['data-puppet-mask-action'] === '1' && textOf(btnA).join('').includes('屏蔽'), JSON.stringify(btnA && btnA.props && textOf(btnA)))
check('按钮的 title/aria-label 写明是屏蔽这条消息', String(btnA?.props?.title || '').includes('屏蔽') && String(btnA?.props?.['aria-label'] || '').includes('屏蔽'))
check('不在当前 surface 的 messageId 不出按钮', actionReg.comp({ messageId: 'msg-not-in-surface' }) === null)

// ---- 2. 新回合（seq 变）→ 自动重拉；被遮掉的消息按钮消失、新消息出现 ----
const callsBefore = calls.length
views['session-A'] = { live: true, nodes: [
  { seq: 1, type: 'system/message', label: '系统提示', locked: true, preview: 'sys' },
  { seq: 2, type: 'user/message', label: '已屏蔽占位', locked: false, placeholder: true, preview: '（模型看不到这一段的原文）' },
  { seq: 4, type: 'user/message', label: '你', locked: false, messageId: 'msg-new', preview: '新问题' },
  { seq: 5, type: 'assistant/message', label: '雪风', locked: false, preview: '新回答' },
] }
tailReg.comp({ sessionId: 'session-A', seq: 11 })
await sleep(260)
check('回合 seq 变了会重拉 dialogue-view', calls.length > callsBefore && calls.slice(callsBefore).some((c) => c.url.includes('action=dialogue-view')), JSON.stringify(calls.slice(callsBefore)))
check('被遮掉的用户消息按钮消失', actionReg.comp({ messageId: 'msg-hi' }) === null)
check('占位行（无 messageId）不会长出按钮', actionReg.comp({ messageId: undefined }) === null && actionReg.comp({ messageId: '' }) === null)
const btnNew = buttonOf(actionReg.comp, 'msg-new')
check('新消息出现在 surface 后长出按钮', btnNew && btnNew.props['data-puppet-mask-action'] === '1' && textOf(btnNew).join('').includes('屏蔽'))

// ---- 3. 换会话：旧视图作废，只认新会话的 messageId ----
tailReg.comp({ sessionId: 'session-B', seq: 20 })
await sleep(260)
check('换会话后旧会话的按钮不再出现', actionReg.comp({ messageId: 'msg-new' }) === null)
const btnB = buttonOf(actionReg.comp, 'msg-b')
check('换会话后新会话的消息出按钮', btnB && btnB.props['data-puppet-mask-action'] === '1')

// ---- 4. 没有 sessionId 直传时走 useSession 快照兜底 ----
tailReg.comp({ useSession: (sel) => sel({ sessionId: 'session-C' }), seq: 21 })
await sleep(260)
check('useSession 兜底也能拿 sessionId 并出按钮', Boolean(buttonOf(actionReg.comp, 'msg-c')))

// ---- 5. 弹窗：选范围（预设 state）→ 实际范围文案；确认 → POST dialogue-mask ----
const opened = { sid: 'session-C', messageId: 'msg-c', seq: 2, preview: 'hello C' }
const pre = {
  one: { ok: true, fromSeq: 2, toSeq: 2, shadowedCount: 1, aligned: false },
  rest: { ok: true, fromSeq: 2, toSeq: 3, shadowedCount: 2, aligned: false },
  preview: 'hello C',
}
stateQueue = [0, opened, 'pick', '', pre, 'one', '', false, null]
const treePick = actionReg.comp({ messageId: 'msg-c' })
const modalPick = find(treePick, (n) => n.type === 'Modal')[0]
check('点开后用宿主 Modal 弹窗（open、标题）', modalPick && modalPick.props.open === true && modalPick.props.title === '屏蔽这条对话？' && modalPick.props.closeLabel === '关闭')
const pickText = textOf(treePick).join('')
check('弹窗给出两种范围与各自的实际条数', pickText.includes('只遮这条') && pickText.includes('这条起全遮掉') && pickText.includes('1 条记录') && pickText.includes('共 2 条记录'), pickText.slice(0, 300))
check('弹窗写明只改发给模型的历史、原文仍在、不可恢复', pickText.includes('原文还在界面和会话日志里') && pickText.includes('不能恢复'))
const confirmBtn = find(treePick, (n) => n.type === 'button' && textOf(n).join('') === '确认屏蔽')[0]
check('选了范围后「确认屏蔽」可用', confirmBtn && confirmBtn.props.disabled === false)
const callsBeforePost = calls.length
confirmBtn.props.onClick()
await sleep(30)
const post = calls.slice(callsBeforePost).find((c) => c.method === 'POST' && c.url.includes('action=dialogue-mask'))
check('确认后 POST dialogue-mask，带正确的 session/fromSeq/toSeq', post && post.body?.session === 'session-C' && post.body?.fromSeq === 2 && post.body?.toSeq === 2, JSON.stringify(post))

// 没选范围时确认按钮是灰的
stateQueue = [0, opened, 'pick', '', pre, '', '', false, null]
const treeNoPick = actionReg.comp({ messageId: 'msg-c' })
const confirmDisabled = find(treeNoPick, (n) => n.type === 'button' && textOf(n).join('') === '确认屏蔽')[0]
check('没选范围时「确认屏蔽」禁用', confirmDisabled && confirmDisabled.props.disabled === true)

// 选「这条起全遮掉」→ POST 的 toSeq 是当前上下文末尾
stateQueue = [0, opened, 'pick', '', pre, 'rest', '', false, null]
const treeRest = actionReg.comp({ messageId: 'msg-c' })
const confirmRest = find(treeRest, (n) => n.type === 'button' && textOf(n).join('') === '确认屏蔽')[0]
const callsBeforePost2 = calls.length
confirmRest.props.onClick()
await sleep(30)
const post2 = calls.slice(callsBeforePost2).find((c) => c.method === 'POST' && c.url.includes('action=dialogue-mask'))
check('选「这条起全遮掉」→ POST toSeq=最后节点 seq（3）', post2 && post2.body?.fromSeq === 2 && post2.body?.toSeq === 3, JSON.stringify(post2))

// 完成态
stateQueue = [0, opened, 'done', '', pre, 'rest', '', false, { shadowedCount: 2 }]
const treeDone = actionReg.comp({ messageId: 'msg-c' })
const doneText = textOf(treeDone).join('')
const modalDone = find(treeDone, (n) => n.type === 'Modal')[0]
const closeBtn = find(treeDone, (n) => n.type === 'button' && textOf(n).join('') === '关闭')[0]
check('成功态展示已屏蔽条数并可关闭', modalDone?.props?.title === '已屏蔽' && doneText.includes('已把 2 条记录从模型上下文里换成占位') && Boolean(closeBtn), doneText.slice(0, 200))

console.log(`\n通过 ${passed} 项，失败 ${failed} 项`)
if (failed) process.exitCode = 1; else console.log('全部通过')