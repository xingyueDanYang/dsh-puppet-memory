/**
 * dsh-puppet-memory — 设置页（Client 半边）。
 *
 * 以 dsh.client bundle 格式加载（与 dsh-meme 同款）。注册两个独立的设置页：
 *   settings.section#puppet-backup（order 26，label「记忆备份」）
 *     → 备份策略 / 当前状态 / 上下文压缩 / 待确认事实；按钮放页面顶部
 *   settings.section#puppet-autosummary（order 27，label「自动摘要」）
 *     → 自动摘要设置 + 摘要列表；按钮放页面顶部
 * settings.section 是 list slot（一个条目一页），所以拆页不需要任何壳层改动。
 *
 * 数据走宿主的本机回环 HTTP API：/dsh-puppet-memory-api
 *   GET  ?action=status           → 配置 + 运行态 + 快照统计（含压缩记录）
 *   GET  ?action=autosummaries    → 自动摘要列表
 *   GET  ?action=autosummary      → 自动摘要设置
 *   GET  ?action=fact-candidates  → 待确认事实
 *   POST ?action=save             → 保存备份策略（宿主逐项校验）
 *   POST ?action=save-autosummary → 保存自动摘要设置
 *   POST ?action=backup           → 立即备份一次（force）
 *   POST ?action=delete-autosummary / accept-fact / reject-fact
 *
 * 注册 id 必须等于 loader entry 名（dsh-puppet-memory），否则 ModuleLoader 报
 * "loaded without registering dsh-puppet-memory"。
 */
window.__ModuleLoader__.load({
  id: 'dsh-puppet-memory',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement
    const API = '/dsh-puppet-memory-api'
    // 值班台组件自己的路由（组件关掉就不存在）
    const API_DUTY = '/dsh-puppet-memory-duty'

    // 宿主自带的菜单行/图标原语：侧栏「更多」里要长得像原生行就得用它
    let primitives = null
    try { primitives = require('@deepseek-ai/dsh-client-ui-primitives') } catch (err) { primitives = null }

    const CSS = [
      '.pmb{display:flex;flex-direction:column;gap:16px;padding:4px 0;font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.pmb-sub{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}',
      '.pmb-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:12px 14px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:10px}',
      '.pmb-title{font-size:13px;font-weight:600}',
      '.pmb-head{display:flex;flex-direction:column;gap:4px}',
      '.pmb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}',
      '.pmb-kv{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.pmb-k{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.pmb-v{font-size:13px;word-break:break-all}',
      '.pmb-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.pmb-row-label{min-width:132px;color:var(--dsw-alias-label-secondary)}',
      '.pmb-input{width:96px;padding:4px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}',
      '.pmb-input-wide{width:min(100%,380px)}',
      '.pmb-btn{padding:6px 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;font-size:13px}',
      '.pmb-btn:disabled{opacity:.5;cursor:default}',
      '.pmb-btn-on{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
      '.pmb-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}',
      '.pmb-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}',
      '.pmb-note{font-size:12px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}',
      '.pmb-err{font-size:12px;padding:8px 10px;border-radius:8px;color:#b42318;background:rgba(180,35,24,.08)}',
      '.pmb-ok{font-size:12px;padding:8px 10px;border-radius:8px;color:#067647;background:rgba(6,118,71,.08)}',
      '.pmb-warn{font-size:12px;padding:8px 10px;border-radius:8px;color:#b54708;background:rgba(181,71,8,.08)}',
      '.pmb-check{display:flex;align-items:center;gap:6px;cursor:pointer}',
      '.pmb-list{display:flex;flex-direction:column;gap:8px}',
      '.pmb-item{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;background:var(--dsw-alias-bg-base)}',
      '.pmb-item-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pmb-tag{font-size:11px;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}',
      '.pmb-item-text{font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word;max-height:110px;overflow:auto}',
      '.pmb-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;position:sticky;top:0;z-index:1;padding:8px 0;background:var(--dsw-alias-bg-layer-1);border-bottom:1px solid var(--dsw-alias-border-l1)}',
      '.pmb-filter{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pmb-search{width:min(100%,240px);padding:4px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px}',
      '.pmb-item-text.pmb-open{max-height:none}',
      '.pmb-btn-danger{border-color:#b42318;color:#b42318}',
      // 主面板页（main slot 里的面板要自己负责 100% 高度、滚动和内边距）
      '.pmb-page{box-sizing:border-box;height:100%;overflow:auto;padding:28px clamp(20px,4vw,48px) 48px;color:var(--dsw-alias-label-primary)}',
      '.pmb-page-inner{width:100%;max-width:960px;margin:0 auto}',
      '.pmb-tag-warn{background:rgba(181,71,8,.12);color:#b54708}',
      '.pmb-hint{font-size:11px;color:var(--dsw-alias-label-secondary)}',
      // 分组 + 一行一件事：左边标题/说明，右边控件（跟宿主自带设置页同一个排版语言）
      '.pmb-sec{display:flex;flex-direction:column;gap:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:6px 14px 10px;background:var(--dsw-alias-bg-layer-1)}',
      '.pmb-sec-h{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);padding:8px 0 6px;letter-spacing:.3px}',
      '.pmb-sec-h-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '.pmb-line{display:flex;align-items:flex-start;gap:16px;padding:9px 0;border-top:1px solid var(--dsw-alias-border-l1)}',
      '.pmb-line:first-of-type{border-top:0}',
      '.pmb-line-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:3px}',
      '.pmb-line-label{font-size:13px;color:var(--dsw-alias-label-primary)}',
      '.pmb-line-note{font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary)}',
      '.pmb-line-ctl{flex:0 0 auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;max-width:60%}',
      // 按天折叠：每天一行标题，点开才展开当天条目
      '.pmb-day{display:flex;flex-direction:column;gap:6px}',
      '.pmb-day-head{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);cursor:pointer;user-select:none}',
      '.pmb-day-head:hover{filter:brightness(1.04)}',
      '.pmb-day-arrow{font-size:11px;color:var(--dsw-alias-label-secondary);width:10px}',
      '.pmb-day-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.pmb-day-body{display:flex;flex-direction:column;gap:8px;padding:2px 0 4px 10px;border-left:2px solid var(--dsw-alias-border-l1);margin-left:6px}',
      // === 2027-01-02：每条用户消息动作栏里的「屏蔽」入口 + 确认弹窗 ===
      '.pmb-mask-act{display:inline-flex;align-items:center;gap:3px;height:22px;padding:0 6px;margin:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:22px;cursor:pointer;white-space:nowrap}',
      '.pmb-mask-act:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.pmb-mask-act:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.pmb-mask-quote{font-size:12px;line-height:1.55;color:var(--dsw-alias-label-secondary);border-left:2px solid var(--dsw-alias-border-l1);padding:2px 0 2px 8px;word-break:break-word;white-space:pre-wrap;max-height:72px;overflow:auto}',
      '.pmb-mask-opt{display:flex;flex-direction:column;gap:2px;text-align:left;width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer;font:inherit}',
      '.pmb-mask-opt:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}',
      '.pmb-mask-opt[data-on="1"]{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary) inset;background:var(--dsw-alias-bg-layer-2)}',
      '.pmb-mask-opt:disabled{opacity:.55;cursor:default}',
      '.pmb-mask-opt-t{font-size:13px;font-weight:600}',
      '.pmb-mask-opt-s{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.pmb-mask-fallback{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.35)}',
      '.pmb-mask-fallback-card{box-sizing:border-box;width:min(440px,100%);max-height:calc(100vh - 48px);overflow:auto;border-radius:16px;padding:18px 20px 16px;background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,0 12px 40px rgba(0,0,0,.25));display:flex;flex-direction:column;gap:12px;color:var(--dsw-alias-label-primary)}',
    ].join('\n')

    function fmtLocal(iso) {
      if (!iso) return '还没备份过'
      const t = typeof iso === 'number' ? iso : Date.parse(iso)
      if (!Number.isFinite(t) || t <= 0) return String(iso)
      try {
        return new Date(t).toLocaleString('zh-CN', { hour12: false })
      } catch {
        return String(iso)
      }
    }

    function reasonLabel(reason) {
      if (reason === 'compaction') return '压缩后'
      if (reason === 'session-end') return '会话结束'
      if (reason === 'manual') return '手动'
      return reason || '未知'
    }

    // 「多久以前」：面板里只看绝对时间判断不了新鲜度，尤其是一屏 100 条的时候
    function relTime(iso) {
      if (!iso) return ''
      const t = typeof iso === 'number' ? iso : Date.parse(iso)
      if (!Number.isFinite(t) || t <= 0) return ''
      const diff = Date.now() - t
      if (diff < 0) return '刚刚'
      if (diff < 60e3) return '刚刚'
      if (diff < 3600e3) return Math.floor(diff / 60e3) + ' 分钟前'
      if (diff < 86400e3) return Math.floor(diff / 3600e3) + ' 小时前'
      return Math.floor(diff / 86400e3) + ' 天前'
    }

    // 整块屏蔽的键名换成中文，别让人对着 core/state 猜
    const BLOCK_LABELS = { core: '核心卡', state: '状态卡', social: '社交记忆', persona: '人设' }
    function blockLabel(key) {
      const k = String(key || '')
      return BLOCK_LABELS[k] ? BLOCK_LABELS[k] + '（' + k + '）' : k
    }

    // query 必须单独传：以前把 `&session=…` 拼进 action，会被 encodeURIComponent 编成
    // %26session%3D…，服务端拿到的 action 不再是纯动作名 —— 翻页和切会话都会 404。
    async function callApi(action, payload, query) {
      let url = API + '?action=' + encodeURIComponent(action)
      if (query && typeof query === 'object') {
        for (const [k, v] of Object.entries(query)) {
          if (v === undefined || v === null || v === '') continue
          url += '&' + encodeURIComponent(k) + '=' + encodeURIComponent(String(v))
        }
      }
      const init = payload === undefined
        ? { method: 'GET' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      let res
      try {
        res = await fetch(url, init)
      } catch (err) {
        return { ok: false, error: '连不上宿主接口（' + (err && err.message ? err.message : err) + '）' }
      }
      let data
      try {
        data = await res.json()
      } catch {
        return { ok: false, error: '接口返回的不是 JSON（HTTP ' + res.status + '）' }
      }
      if (!res.ok && (!data || data.ok !== false)) {
        return { ...(data || {}), ok: false, error: (data && data.error) || 'HTTP ' + res.status }
      }
      return data
    }

    // 值班台是独立组件（dsh-puppet-memory/duty）：路由由它自己挂，关掉组件这条路由就不存在。
    // 客户端只认这条路由，不看主插件——这样「关掉」才是真的关掉。
    async function dutyBoardFetch() {
      let res
      try {
        res = await fetch(API_DUTY + '?action=board', { method: 'GET' })
      } catch (err) {
        return { ok: false, error: '连不上值班台接口（' + (err && err.message ? err.message : err) + '）' }
      }
      if (!res.ok) return { ok: false, error: '值班台组件没有启用（HTTP ' + res.status + '）' }
      try {
        return await res.json()
      } catch {
        return { ok: false, error: '值班台接口返回的不是 JSON（HTTP ' + res.status + '）' }
      }
    }

    // 组件在不在：探一次它的路由。探不到就不注册任何 UI（侧栏行、菜单行、主面板）。
    async function dutyAvailable() {
      const res = await dutyBoardFetch()
      return Boolean(res && res.ok === true)
    }

    function formFromConfig(config) {
      const c = config || {}
      return {
        enabled: c.enabled !== false,
        minIntervalHours: Number(c.minIntervalHours) || 0,
        keepDays: Number(c.keepDays) || 30,
        behavior: c.behavior !== false,
        configFile: c.configFile !== false,
        sessions: c.sessions !== false,
        dir: typeof c.dir === 'string' ? c.dir : '',
        workEnabled: c.workEnabled === true,
        workDir: typeof c.workDir === 'string' ? c.workDir : '',
        workKeepArchives: Number(c.workKeepArchives) || 10,
        workMaxGB: Math.round((Number(c.workMaxBytes) || 20 * 1024 ** 3) / 1024 ** 3),
      }
    }

    function Row(props) {
      return h('div', { className: 'pmb-row' }, h('div', { className: 'pmb-row-label' }, props.label), props.children)
    }

    function Check(props) {
      return h(
        'label',
        { className: 'pmb-check' },
        h('input', {
          type: 'checkbox',
          checked: !!props.checked,
          disabled: !!props.disabled,
          onChange: (ev) => props.onChange(ev.target.checked),
        }),
        h('span', null, props.text),
      )
    }

    function NOTE(props) {
      return h('div', { className: 'pmb-note' }, props.children)
    }

    // 页面顶部的操作条（粘在顶部，不用滚到底才找到按钮）
    function Actions(props) {
      return h('div', { className: 'pmb-actions' }, props.children)
    }

    // ---------------------------------------------------------------
    // 页 1：自动摘要（独立设置页）
    // ---------------------------------------------------------------
    // v1.1（2026-11-16）：一页四面——功能 / 备份 / 摘要 / 会话。以前是四个独立设置页，太多。
    // 记忆设置（总览）：从值班台搬过来，并把三张卡的账列全
    function OverviewPanel() {
      const { useState, useEffect, useCallback } = React
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      // 注意：hooks 必须在任何 early return 之前——放下面会让首次渲染和后续渲染的 hook 数量不一致，整页白屏
      const [editing, setEditing] = useState(null)
      const [editDraft, setEditDraft] = useState({ label: '', date: '', lunar: '', note: '' })
      const [showAllOpening, setShowAllOpening] = useState(false)
      const [openingPanel, setOpeningPanel] = useState(null)
      const [weatherMsg, setWeatherMsg] = useState('')
      // v0.55：幕表「今日」（节日/节气）开关，默认开
      const [festival, setFestival] = useState(null)
      const [festivalMsg, setFestivalMsg] = useState('')

      const load = useCallback(async () => {
        setError('')
        try {
          const res = await callApi('overview')
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取失败')
          setData(res)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])

      useEffect(() => {
        load()
        callApi('opening-view')
          .then((res) => { if (res && res.ok === true) setOpeningPanel(res) })
          .catch(() => {})
        callApi('festival-view')
          .then((res) => { if (res && res.ok === true) setFestival(res) })
          .catch(() => {})
      }, [load])

      const toggleWeather = async (next) => {
        setWeatherMsg('')
        try {
          const res = await callApi('save-weather', { enabled: next })
          if (res && res.ok === true) {
            setOpeningPanel((prev) => ({ ...(prev || {}), weatherEnabled: Boolean(res.enabled) }))
            setWeatherMsg('已生效')
          } else {
            setWeatherMsg((res && res.error) || '保存失败')
          }
        } catch (err) {
          setWeatherMsg(err && err.message ? err.message : String(err))
        }
      }

      const toggleFestival = async (next) => {
        setFestivalMsg('')
        try {
          const res = await callApi('save-festival', { enabled: next })
          if (res && res.ok === true) { setFestival(res); setFestivalMsg('已生效') }
          else setFestivalMsg((res && res.error) || '保存失败')
        } catch (err) { setFestivalMsg(err && err.message ? err.message : String(err)) }
      }

      if (error) return h('div', { className: 'pmb' }, h('div', { className: 'pmb-error' }, error))
      if (!data) return h('div', { className: 'pmb' }, h('div', { className: 'pmb-hint' }, '读取中…'))

      const startEdit = (i, r) => {
        setEditing(i)
        setEditDraft({ label: r.label || '', date: r.date || '', lunar: r.lunar || '', note: r.note || '' })
      }
      const saveOpening = async (i) => {
        const res = await callApi('opening-update', { index: i, ...editDraft })
        if (res && res.ok === true) { setEditing(null); setData(res) } else { setError((res && res.error) || '保存失败') }
      }
      const removeOpening = async (i) => {
        if (typeof window !== 'undefined' && !window.confirm('删除这条？删了就没了。')) return
        const res = await callApi('opening-delete', { index: i })
        if (res && res.ok === true) setData(res); else setError((res && res.error) || '删除失败')
      }
      const cards = data.cards || []
      const counts = data.counts || {}
      const backup = data.backup || {}
      // v0.47.0：用户侧切换人设提示模式；鼓励词不在这里写（由低频的「扮演总结」覆盖）
      const setPersonaMode = async (mode) => {
        const res = await callApi('persona-hint-set', { mode })
        if (res && res.ok === true) setData({ ...data, personaHint: res.personaHint })
        else setError((res && res.error) || '切换失败')
      }
      return h('div', { className: 'pmb' },
        h('div', { className: 'pmb-title' }, '记忆'),
        h('div', { className: 'pmb-hint' }, '这台机器上的记忆现在长什么样。三张常驻卡的额度、各层条目数都在这儿；压缩与备份在「插件更新 / 备份」页。'),
        h('div', { className: 'pmb-card' },
          h('div', { className: 'pmb-title' }, '常驻卡'),
          h('div', { className: 'pmb-grid' },
            cards.map((c) => h('div', { key: c.id, className: 'pmb-kv' },
              h('div', { className: 'pmb-k' }, c.label),
              h('div', { className: 'pmb-v' }, c.chars + ' / ' + c.budget + ' 字'),
            )),
          ),
        ),
        (() => {
          // v0.47.0：只读展示当前用哪种人设提示；模式切换由 AI 侧决定（config.personaHint.mode）
          const ph = data.personaHint
          const modeRow = h(Row, { label: '切换' }, h('div', { className: 'pmb-actions' },
            ['off', 'on'].map((m) => h('button', {
              key: m, type: 'button',
              className: (ph && ph.mode === m) ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
              onClick: () => setPersonaMode(m),
            }, m === 'off' ? '关闭' : '开')),
          ))
          // 2026-11-22 丹阳定：这里只留必要一句，删掉重复的解释（机制细节看代码注释）
          const explain = h('div', { className: 'pmb-hint' },
            '跟记忆内容无关，默认开；切换立刻生效。',
            h('div', null, '· 关闭：一个字不加。'),
            h('div', null, '· 开：鼓励词每轮都给；数字 100/100 只在首轮和每 25 轮。'),
          )
          if (!ph || ph.mode === 'off') return h('div', { className: 'pmb-card' },
            h('div', { className: 'pmb-title' }, '人设提示'),
            h('div', { className: 'pmb-hint' }, '现在是关闭：不注入任何提示。'),
            modeRow,
            explain,
          )
          const label = '数字锚定'
          return h('div', { className: 'pmb-card' },
            h('div', { className: 'pmb-title' }, '人设提示'),
            h(Row, { label: '方式' }, h('div', null, label + '（首轮 + 每 25 轮一行）')),
            h(Row, { label: '状态' }, h('div', null, ph.lastIntegrity === 'missing-or-clipped' ? '上次体检不完整，已重载过' : '正常（卡在场）')),
            h(Row, { label: '鼓励词' }, h('div', null, ph.hasEncourage ? '有（每轮都给；换方向时覆盖）' : '还没写（只给数字）')),
            h(Row, { label: '切换' }, h('div', { className: 'pmb-actions' },
              ['off', 'on'].map((m) => h('button', {
                key: m, type: 'button',
                className: m === ph.mode ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
                onClick: () => setPersonaMode(m),
              }, m === 'off' ? '关闭' : '开')),
            )),
            explain,
          )
        })(),
        (function () {
          const sp = data.sessionPool || { enabled: true, recentDays: 7 }
          const setPool = async (enabled) => {
            const res = await callApi('session-pool-set', { enabled })
            if (res && res.ok === true) setData({ ...data, sessionPool: res.sessionPool })
            else setError((res && res.error) || '保存失败')
          }
          return h('div', { className: 'pmb-card' },
            h('div', { className: 'pmb-title' }, '会话候选池'),
            h(Row, { label: '状态' }, h('div', null, sp.enabled ? '开（只收最近 ' + sp.recentDays + ' 天）' : '关（读会话不再摘候选）')),
            h(Row, { label: '切换' }, h('div', { className: 'pmb-actions' },
              h('button', { type: 'button', className: sp.enabled ? 'pmb-btn' : 'pmb-btn pmb-btn-on', onClick: () => setPool(false) }, '关'),
              h('button', { type: 'button', className: sp.enabled ? 'pmb-btn pmb-btn-on' : 'pmb-btn', onClick: () => setPool(true) }, '开'),
            )),
            h('div', { className: 'pmb-hint' }, '读会话时顺手摘出的候选，攒着等确认；关掉只是不再摘，已有的不会删。'),
          )
        })(),
        h('div', { className: 'pmb-card' },
          h('div', { className: 'pmb-title' }, '条目'),
          h('div', { className: 'pmb-grid' },
            h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '关系'), h('div', { className: 'pmb-v' }, String(counts.relations || 0))),
            h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '用户档案'), h('div', { className: 'pmb-v' }, String(counts.user || 0))),
            h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '便签'), h('div', { className: 'pmb-v' }, String(counts.memo || 0))),
            h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '笔记'), h('div', { className: 'pmb-v' }, String(counts.notes || 0))),
            h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '常言'), h('div', { className: 'pmb-v' }, String(counts.sayings || 0))),
          ),
        ),
        h('div', { className: 'pmb-card' },
          h('div', { className: 'pmb-title' }, '开幕表'),
          h('div', { className: 'pmb-kv' },
            h('div', { className: 'pmb-k' }, '节日提醒（幕表）'),
            h('div', { className: 'pmb-v' },
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' } },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(festival && festival.enabled),
                  disabled: !festival,
                  onChange: (e) => toggleFestival(e.target.checked),
                }),
                h('span', null, festival ? (festival.enabled ? '开' : '关') : '读取失败')),
              festival && festival.today ? h('div', { className: 'pmb-hint' }, festival.today) : null,
              festivalMsg ? h('div', { className: 'pmb-hint' }, festivalMsg) : null),
          ),
          h('div', { className: 'pmb-kv' },
            h('div', { className: 'pmb-k' }, '天气提醒'),
            h('div', { className: 'pmb-v' },
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' } },
                h('input', {
                  type: 'checkbox',
                  checked: Boolean(openingPanel && openingPanel.weatherEnabled),
                  disabled: !openingPanel,
                  onChange: (e) => toggleWeather(e.target.checked),
                }),
                h('span', null, openingPanel ? (openingPanel.weatherEnabled ? '开' : '关') : '读取失败')),
              weatherMsg ? h('div', { className: 'pmb-hint' }, weatherMsg) : null),
          ),
          h('div', { className: 'pmb-hint', style: { marginTop: -2, marginBottom: 6 } },
            '首轮带今日天气；说晚安、明天见时带明日天气。关掉后不再请求天气。'),
          (data.opening && data.opening.length)
            ? (() => {
                // 近的排前面：有日期的按日期升序，农历放最后；最多显示 10 条，其余折叠
                const raw = data.opening.map((r, i) => ({ ...r, _i: i }))
                const sorted = raw.slice().sort((a, b) => {
                  const da = a.date || '9999-12-31'
                  const db = b.date || '9999-12-31'
                  return da < db ? -1 : da > db ? 1 : a._i - b._i
                })
                const visible = showAllOpening ? sorted : sorted.slice(0, 10)
                // 一条占一整行（不用 pmb-grid 的两列，否则窄屏下日期和按钮会被挤到第二行）
                return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                  visible.map((r) => (editing === r._i
                  ? h('div', { key: r._i, className: 'pmb-kv', style: { flexDirection: 'column', alignItems: 'stretch', gap: 6 } },
                      h('input', { className: 'pmb-in', value: editDraft.label, placeholder: '名字', onChange: (e) => setEditDraft({ ...editDraft, label: e.target.value }) }),
                      h('input', { className: 'pmb-in', value: editDraft.date, placeholder: '日期 YYYY-MM-DD', onChange: (e) => setEditDraft({ ...editDraft, date: e.target.value }) }),
                      h('input', { className: 'pmb-in', value: editDraft.lunar, placeholder: '农历 MM-DD（可空）', onChange: (e) => setEditDraft({ ...editDraft, lunar: e.target.value }) }),
                      h('input', { className: 'pmb-in', value: editDraft.note, placeholder: '备注（可空）', onChange: (e) => setEditDraft({ ...editDraft, note: e.target.value }) }),
                      h('div', { style: { display: 'flex', gap: 8 } },
                        h('button', { className: 'pmb-btn pmb-btn-on', onClick: () => saveOpening(r._i) }, '保存'),
                        h('button', { className: 'pmb-btn', onClick: () => setEditing(null) }, '取消'),
                      ),
                    )
                  : h('div', { key: r._i, className: 'pmb-kv', style: { flexDirection: 'row', flexWrap: 'nowrap', alignItems: 'center' } },
                      h('div', { className: 'pmb-k', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.label + (r.repeat === 'yearly' ? '（每年）' : '')),
                      h('div', { className: 'pmb-v', style: { flex: '0 0 auto' } }, r.date || (r.lunar ? '农历 ' + r.lunar : '')),
                      h('div', { style: { display: 'flex', gap: 6, flex: '0 0 auto' } },
                        h('button', { className: 'pmb-btn', onClick: () => startEdit(r._i, r) }, '编辑'),
                        h('button', { className: 'pmb-btn', onClick: () => removeOpening(r._i) }, '删除'),
                      ),
                    ))),
                  sorted.length > 10
                    ? h('button', { className: 'pmb-btn', onClick: () => setShowAllOpening(!showAllOpening) },
                        showAllOpening ? '收起' : `展开全部（${sorted.length} 条）`)
                    : null,
                )
              })()
            : h('div', { className: 'pmb-hint' }, '表是空的（用 memory_opening add 加一条特殊日子）。'),
          h('div', { className: 'pmb-sub' }, '每天第一次打开时读一次；到点提醒一次。'),
        ),
      )
    }

    // ---- A（2026-11-27 丹阳）：记忆查看 =「AI 记住的」——对我是记忆，对人是清单 ----
    function MemoryViewerPanel() {
      const { useState, useEffect, useCallback } = React
      const [type, setType] = useState('all')
      const [q, setQ] = useState('')
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [msg, setMsg] = useState('')
      const [busy, setBusy] = useState(false)
      const [deep, setDeep] = useState(false)
      // 2026-11-28：按月份筛（空 = 全部）
      const [month, setMonth] = useState('')
      const TYPES = [['all', '全部'], ['people', '人物'], ['wiki', '联系'], ['records', '记录'], ['events', '事件'], ['notes', '笔记'], ['sayings', '常言'], ['memo', '便签'], ['oldbook', '旧书']]
      const load = useCallback(async () => {
        setError('')
        try {
          const res = await callApi('browse', undefined, { type, q, voided: '1', deep: deep ? '1' : '', month })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取失败')
          setData(res)
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
      }, [type, q, deep, month])
      useEffect(() => { load() }, [load])
      const remove = async (item) => {
        const why = typeof window !== 'undefined' && window.prompt ? window.prompt('为什么屏蔽这条？（放进旧书，3 个月内可找回；到期自动删除）') : ''
        if (!why) return
        setBusy(true); setMsg('')
        try {
          const res = await callApi('browse-void', { type: item.type, id: item.id, reason: why })
          if (res && res.ok === true) { setMsg('已放入旧书（3 个月内可找回）'); await load() } else setError((res && res.error) || '屏蔽失败')
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
        finally { setBusy(false) }
      }
      const restore = async (item) => {
        setBusy(true); setMsg('')
        try {
          const res = await callApi('browse-restore', { type: item.type, id: item.id })
          if (res && res.ok === true) { setMsg(item.oldBook ? '已找回' : '已解除屏蔽'); await load() } else setError((res && res.error) || '解除失败')
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
        finally { setBusy(false) }
      }
      const profileTextOf = (it) => {
        const p = it.profile
        if (!p) return it.text || ''
        const recent = (p.recentMessages && p.recentMessages.length)
          ? p.recentMessages.map((x) => `[${(x.ts || '').slice(0, 10)} ${x.who || ''}] ${x.text || ''}`).join('\n')
          : '—'
        return [
          p.relation ? '关系：' + p.relation : null,
          p.intro ? '简单介绍：' + p.intro : null,
          '最近提到：' + (p.lastMention && p.lastMention.text ? p.lastMention.text : '—'),
          '外形外观：' + (p.appearance || '—'),
          '详细内容：' + (p.details && p.details.length ? p.details.join('\n') : '—'),
          '最近消息：' + recent,
          '相关：' + ((p.related && p.related.length) ? Array.from(new Set(p.related.map((x) => x.title).filter(Boolean))).join('、') + '（联系 ' + p.related.length + ' 条）' : '—'),
          '修改：' + (p.modified ? ((p.modified.at || '时间未记') + ' · 原文 #' + (p.modified.hash || 'hash未记')) : '—'),
        ].filter(Boolean).join('\n')
      }
      const counts = (data && data.counts) || {}
      return h('div', { className: 'pmb' },
        h('div', { className: 'pmb-title' }, 'AI 记住的'),
        h('div', { className: 'pmb-hint' }, type === 'oldbook' ? '旧书：一部分标废的旧记忆，最多留 3 个月。点「找回」放回去；到期不找回就自动删除。' : '这些是雪风记住的东西。对我是记忆，对你是清单——每条都能看，也能屏蔽；屏蔽会放进旧书，3 个月内可找回。'),
        h('div', { className: 'pmb-actions' },
          TYPES.map(([id, label]) => h('button', {
            key: id,
            className: type === id ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
            onClick: () => setType(id),
          }, label + (counts[id] ? ` ${counts[id]}` : '')),
        ),
        deep ? h('div', { className: 'pmb-hint' }, '深度回想：多个关键词按空格分开，必须在同一段 2–3 轮对话里同时出现（只匹配原文）。') : null,
        data && data.months && Object.keys(data.months).length ? h('div', { className: 'pmb-actions' },
          [['', '全部']].concat(Object.keys(data.months).sort().reverse().map((m) => [m, m.slice(5) + '月']))
            .map(([mid, label]) => h('button', {
              key: 'm' + mid,
              className: month === mid ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
              onClick: () => setMonth(mid),
            }, label + (mid && data.months[mid] ? ' ' + data.months[mid] : ''))),
        ) : null,
        h('div', { className: 'pmb-row' },
          h('input', { className: 'pmb-input', style: { flex: 1 }, placeholder: deep ? '多个关键词，空格分隔（例：蓝色星原 露米）' : '搜内容（留空看全部）', value: q, onChange: (ev) => setQ(ev.target.value) }),
          h('button', { className: 'pmb-btn' + (deep ? ' pmb-btn-on' : ''), disabled: busy, onClick: () => setDeep(!deep) }, deep ? '深度回想 ✓' : '深度回想'),
          h('button', { className: 'pmb-btn', disabled: busy, onClick: load }, '刷新'),
        ),
        error ? h('div', { className: 'pmb-error' }, error) : null,
        msg ? h('div', { className: 'pmb-hint' }, msg) : null,
        !data ? h('div', { className: 'pmb-hint' }, '读取中…')
          : data.items.length === 0 ? h('div', { className: 'pmb-hint' }, type === 'voided' ? '没有已屏蔽的条目。' : '这一类还是空的。')
          : h('div', { className: 'pmb-list' }, data.items.map((it) => h('div', { key: it.type + ':' + it.id, className: 'pmb-card' },
              h('div', { className: 'pmb-row' },
                h('div', { style: { flex: 1 } },
                  h('div', { className: 'pmb-k' }, ((it.profile ? it.profile.name : it.title) || '（无标题）') + '　' + (it.ts || '').slice(0, 10) + (it.voided ? (it.oldBook ? '　〔旧书〕' : '　〔已屏蔽〕') : ''))),
                  h('div', { className: 'pmb-hint', style: it.profile ? { whiteSpace: 'pre-wrap' } : undefined }, profileTextOf(it)),
                  it.profile ? null : (it.meta ? h('div', { className: 'pmb-sub' }, it.meta) : null),
                ),
                it.type === 'raw' ? null : it.voided
                  ? h('button', { className: 'pmb-btn', disabled: busy, onClick: () => restore(it) }, it.oldBook ? '找回' : '解除屏蔽')
                  : h('button', { className: 'pmb-btn', disabled: busy, onClick: () => remove(it) }, '屏蔽'),
              ),
            ))),
        h('div', { className: 'pmb-sub' }, type === 'oldbook' ? '旧书最多留 3 个月；到期未找回就自动删除。' : '屏蔽会放进旧书：3 个月内可找回，到期自动删除。'),
      )
    }


    function MemorySettingsPanel(props) {
      const { useState } = React
      // initialTab 只给测试用（宿主不传）；页面仍按点 tab 切换
      const [tab, setTab] = useState((props && props.initialTab) || 'features')
      // 2026-11-27（丹阳）：备份并进设置页；观察器改名「记忆查看」（后面做 A：看自己记了什么）
      // 2026-12-09（丹阳）：版本区整块撤掉，版本信息交给 DSH 自己的插件页——大多数插件就是这个样子
      const tabs = [
        ['overview', '记忆'],
        ['features', '功能开关'],
        ['observer', '记忆查看'],
        ['summary', '自动摘要'],
        ['session', '会话记忆'],
        ['update', '备份'],
      ]
      const body = tab === 'overview' ? h(OverviewPanel)
        : tab === 'features' ? h(FeaturesPanel)
        : tab === 'summary' ? h(AutoSummaryPanel)
        : tab === 'observer' ? h(MemoryViewerPanel)
        : tab === 'update' ? h('div', null, h(CompactionBackupCard), h(BackupPanel))
        : h(SessionMemoryPanel)
      return h('div', { className: 'pmb' },
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--dsw-alias-border-l1)', paddingBottom: 8 } },
          tabs.map(([id, label]) => h('button', {
            key: id,
            className: tab === id ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
            onClick: () => setTab(id),
          }, label)),
        ),
        body,
      )
    }

    // 时间提示的开关（v1.3）：插件自己的钩子，零模型；放在「功能开关」页底部
    function NowHintCard() {
      const { useState, useEffect, useCallback } = React
      const [cfg, setCfg] = useState(null)
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        try {
          const res = await callApi('now')
          if (res && res.ok === true) setCfg({ mode: res.mode, gapMinutes: res.gapMinutes })
          else setError((res && res.error) || '读取失败')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])
      useEffect(() => { load() }, [load])

      const save = async (patch) => {
        const next = { ...(cfg || {}), ...patch }
        setCfg(next)
        const res = await callApi('now', next)
        if (res && res.ok === true) setCfg({ mode: res.mode, gapMinutes: res.gapMinutes })
        else setError((res && res.error) || '保存失败')
      }

      return h('div', { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '时间提示'),
        h('div', { className: 'pmb-hint' }, '插件自己的钩子，零模型成本。一次只触发一次；两个条件都没满足，就完全不注入时间。'),
        error ? h('div', { className: 'pmb-error' }, error) : null,
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
          h('select', {
            className: 'pmb-in',
            value: (cfg || {}).mode || 'gap',
            onChange: (e) => save({ mode: e.target.value }),
          },
            h('option', { value: 'gap' }, '隔久了才给（默认）'),
            h('option', { value: 'recall' }, '只有翻出旧回忆时才给'),
            h('option', { value: 'both' }, '两种都算（隔久 或 回忆，任一满足给一次）'),
            h('option', { value: 'off' }, '关闭（都不给，这一轮不注入时间）'),
          ),
          h('span', { className: 'pmb-sub' }, '间隔'),
          h('input', {
            className: 'pmb-in', type: 'number', min: 1, max: 1440,
            style: { width: 72 },
            value: (cfg || {}).gapMinutes || 10,
            onChange: (e) => save({ gapMinutes: Number(e.target.value) || 10 }),
          }),
          h('span', { className: 'pmb-sub' }, '分钟'),
        ),
      )
    }

    function FeaturesPanel() {
      const { useState, useEffect, useCallback } = React
      const [items, setItems] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')

      const load = useCallback(async () => {
        setBusy(true)
        setError('')
        try {
          const res = await callApi('features')
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取失败')
          setItems(res.items || [])
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const toggle = async (item) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const res = await callApi('save-feature', { id: item.id, enabled: !item.enabled })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '保存失败')
          setItems(res.items || [])
          setNotice(`「${item.label}」已${item.enabled ? '关闭' : '打开'}，下一轮生效。`)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { className: 'pmb' },
        h('div', { className: 'pmb-title' }, '功能开关'),
        h('div', { className: 'pmb-hint' }, '这里是插件的全部可选功能。用不上的关着，用得上的打开——每个人的用法不一样，不用全开；默认关的也列出来，不列出来就容易一直忘着。'),
        error ? h('div', { className: 'pmb-error' }, error) : null,
        notice ? h('div', { className: 'pmb-hint' }, notice) : null,
        items === null
          ? h('div', { className: 'pmb-hint' }, '读取中…')
          : h('div', { className: 'pmb-list' },
              items.map((item) => h('div', { key: item.id, className: 'pmb-row' },
                h('div', { style: { flex: 1 } },
                  h('div', { className: 'pmb-k' }, item.label),
                  h('div', { className: 'pmb-hint' }, item.desc),
                ),
                h('button', {
                  className: item.enabled ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
                  disabled: busy,
                  onClick: () => toggle(item),
                }, item.enabled ? '已开启' : '已关闭'),
              )),
            ),
        h(RecallCard),
        h(NowHintCard),
      )
    }

    function RecallCard() {
      const { useState, useEffect, useCallback } = React
      const [cfg, setCfg] = useState(null)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')
      const load = useCallback(async () => {
        try {
          const res = await callApi('recall-view')
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取失败')
          setCfg(res)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        }
      }, [])
      useEffect(() => { load() }, [load])
      const save = async (patch) => {
        setBusy(true); setError(''); setNotice('')
        try {
          const res = await callApi('recall-update', patch)
          if (!res || res.ok !== true) throw new Error((res && res.error) || '保存失败')
          setCfg(res)
          setNotice('已保存，下一轮生效。')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }
      const row = (k, hint, control) => h('div', { className: 'pmb-row' },
        h('div', { style: { flex: 1 } },
          h('div', { className: 'pmb-k' }, k),
          h('div', { className: 'pmb-hint' }, hint),
        ),
        control,
      )
      return h('div', { style: { marginTop: 18 } },
        h('div', { className: 'pmb-title' }, '顺手取回（强弱提示）'),
        h('div', { className: 'pmb-hint' }, '说话时按关键词顺手取几条记忆：命中够强的进正文，擦边的只在末尾报个数。'),
        error ? h('div', { className: 'pmb-error' }, error) : null,
        notice ? h('div', { className: 'pmb-hint' }, notice) : null,
        cfg === null
          ? h('div', { className: 'pmb-hint' }, '读取中…')
          : h('div', { className: 'pmb-list' },
              row('开关', '关掉就完全不取回', h('button', {
                className: cfg.enabled ? 'pmb-btn pmb-btn-on' : 'pmb-btn',
                disabled: busy,
                onClick: () => save({ enabled: !cfg.enabled }),
              }, cfg.enabled ? '已开启' : '已关闭')),
              row('强命中阈值', '同时命中几个词才进正文', h('select', {
                style: { minWidth: '90px' },
                value: String(cfg.minStrong || 2),
                disabled: busy,
                onChange: (e) => save({ minStrong: Number(e.target.value) }),
              }, [1, 2, 3].map((n) => h('option', { key: n, value: String(n) }, n + ' 个')))),
              row('弱命中提示', '末尾报「另有 N 条只擦到一点」', h('button', {
                className: cfg.showWeak === false ? 'pmb-btn' : 'pmb-btn pmb-btn-on',
                disabled: busy,
                onClick: () => save({ showWeak: cfg.showWeak === false }),
              }, cfg.showWeak === false ? '不报个数' : '报个数')),
            ),
      )
    }

    function AutoSummaryPanel() {
      const { useState, useEffect, useCallback } = React
      const [summaries, setSummaries] = useState(null)
      const [autoCfg, setAutoCfg] = useState(null)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        setBusy(true)
        setError('')
        try {
          const [sums, autoRes] = await Promise.all([callApi('autosummaries'), callApi('autosummary')])
          if (autoRes && autoRes.ok === true) setAutoCfg(autoRes)
          else setAutoCfg({ ok: false, enabled: false, error: (autoRes && autoRes.error) || '接口不可用' })
          if (sums && sums.ok === true) setSummaries(sums)
          else setSummaries({ ok: false, items: [], total: 0, error: (sums && sums.error) || '接口不可用' })
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const saveAuto = async () => {
        if (!autoCfg) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const route = autoCfg.model && autoCfg.model.provider && autoCfg.model.model
            ? { provider: autoCfg.model.provider, model: autoCfg.model.model }
            : null
          const res = await callApi('save-autosummary', {
            enabled: autoCfg.enabled,
            onCompaction: autoCfg.onCompaction,
            onSessionEnd: autoCfg.onSessionEnd,
            maxEntries: autoCfg.maxEntries,
            model: route,
          })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '保存失败')
          setAutoCfg(res.config)
          setNotice('自动摘要设置已保存，下一次触发就按新开关走。')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const deleteSummary = async (hash) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const res = await callApi('delete-autosummary', { hash })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '删除失败')
          setNotice('已删除 1 条自动摘要（原始会话和手写日记没动）。')
          const sums = await callApi('autosummaries')
          if (sums && sums.ok === true) setSummaries(sums)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const summaryItems = summaries && Array.isArray(summaries.items) ? summaries.items : []

      const actions = h(
        Actions,
        null,
        h('button', { className: 'pmb-btn pmb-btn-primary', disabled: busy || !autoCfg || autoCfg.ok === false, onClick: saveAuto }, busy ? '处理中…' : '保存自动摘要设置'),
        h('button', { className: 'pmb-btn', disabled: busy, onClick: load }, '刷新'),
      )

      const autoPolicyCard = autoCfg
        ? h(
            'div',
            { className: 'pmb-card' },
            h('div', { className: 'pmb-title' }, '自动摘要设置'),
            h('div', { className: 'pmb-sub' }, '模型把压过的回合压成一段「【自动摘要】」，只在 memory_read 命中时出现，不进每轮注入。关掉总开关就不会再生成新的。'),
            h(Row, { label: '总开关' }, h(Check, { checked: !!autoCfg.enabled, disabled: busy, text: autoCfg.enabled ? '开（按下面的触发条件自动摘要）' : '关（不生成新的自动摘要）', onChange: (v) => setAutoCfg({ ...autoCfg, enabled: v }) })),
            h(Row, { label: '触发条件' },
              h(Check, { checked: !!autoCfg.onCompaction, disabled: busy, text: '上下文压缩时', onChange: (v) => setAutoCfg({ ...autoCfg, onCompaction: v }) }),
              h(Check, { checked: !!autoCfg.onSessionEnd, disabled: busy, text: '会话结束时', onChange: (v) => setAutoCfg({ ...autoCfg, onSessionEnd: v }) }),
            ),
            h(Row, { label: '保留上限' }, h('input', { className: 'pmb-input', type: 'number', min: 0, max: 100000, step: 1, value: String(autoCfg.maxEntries ?? 300), disabled: busy, onChange: (ev) => setAutoCfg({ ...autoCfg, maxEntries: ev.target.value }) }), h('span', { className: 'pmb-sub' }, '条；超出后按时间删最旧的。默认 300，0 = 不限。')),
            h(Row, { label: '规模限制' }, h('span', { className: 'pmb-sub' }, '最少 ' + String(autoCfg.minTurns || 2) + ' 回合；输入上限 ' + String(autoCfg.maxInputChars || 8000) + ' 字；输出上限 ' + String(autoCfg.maxOutputChars || 400) + ' 字')),
            h(Row, { label: '模型路由' },
              h('input', {
                className: 'pmb-input pmb-input-wide',
                type: 'text',
                placeholder: 'provider（如 ollama / openai-compat）',
                value: String((autoCfg.model && autoCfg.model.provider) || ''),
                disabled: busy,
                spellCheck: false,
                onChange: (ev) => setAutoCfg({ ...autoCfg, model: { ...(autoCfg.model || {}), provider: ev.target.value } }),
              }),
              h('input', {
                className: 'pmb-input',
                type: 'text',
                placeholder: 'model（如 qwen3:4b）',
                value: String((autoCfg.model && autoCfg.model.model) || ''),
                disabled: busy,
                spellCheck: false,
                onChange: (ev) => setAutoCfg({ ...autoCfg, model: { ...(autoCfg.model || {}), model: ev.target.value } }),
              }),
            ),
            h('div', { className: 'pmb-sub' }, '摘要/提炼用哪个模型：留空 = 跟随主会话模型；填了就用这个路由，调用失败会自动回退主会话模型。本地 Ollama 走 OpenAI 兼容 provider。'),
            autoCfg.ok === false ? h('div', { className: 'pmb-err' }, '读不到自动摘要设置：' + (autoCfg.error || '接口不可用')) : null,
          )
        : null

      const summaryCard = h(
        'div',
        { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '自动摘要' + (summaries && summaries.ok ? '（共 ' + String(summaries.total || 0) + ' 条）' : '')),
        h('div', { className: 'pmb-sub' }, '这些是模型压过的回合，只在 memory_read 命中时出现，不进每轮注入。删掉一条不会动原始会话和手写日记；删了以后那些回合会重新变成「未摘要」，下次触发摘要时会再摘一遍。'),
        summaryItems.length === 0
          ? h(NOTE, null, summaries && summaries.ok ? '还没有自动摘要。' : '读不到自动摘要列表：' + ((summaries && summaries.error) || '接口不可用'))
          : h(
              'div',
              { className: 'pmb-list' },
              summaryItems.map((it) =>
                h(
                  'div',
                  { key: it.hash || it.ts, className: 'pmb-item' },
                  h(
                    'div',
                    { className: 'pmb-item-head' },
                    h('span', { className: 'pmb-v' }, fmtLocal(it.ts)),
                    h('span', { className: 'pmb-tag' }, reasonLabel(it.reason)),
                    h('span', { className: 'pmb-tag' }, String(it.turns || 0) + ' 回合'),
                    h('span', { className: 'pmb-sub' }, (it.session || '').slice(-8)),
                    h('button', { className: 'pmb-btn', disabled: busy, onClick: () => deleteSummary(it.hash) }, '删除'),
                  ),
                  h('div', { className: 'pmb-item-text' }, it.text || '（空）'),
                ),
              ),
            ),
      )

      return h(
        'div',
        { className: 'pmb' },
        h('div', { className: 'pmb-head' },
          h('div', { className: 'pmb-title' }, '自动摘要'),
          h('div', { className: 'pmb-sub' }, '压缩后 / 会话结束时，用模型把这段回合压成一条摘要，只写日记层、只在检索时出现。这里管开关、触发条件、保留上限和已有的摘要。'),
        ),
        error ? h('div', { className: 'pmb-err' }, error) : null,
        notice ? h('div', { className: 'pmb-ok' }, notice) : null,
        actions,
        autoPolicyCard,
        summaryCard,
      )
    }

    // ---------------------------------------------------------------
    // 页 2：记忆备份（备份策略 + 状态 + 压缩 + 待确认事实）
    // ---------------------------------------------------------------
    // 2026-11-27（丹阳）：压缩与备份的概览卡从「记忆」页搬到备份页
    function CompactionBackupCard() {
      const { useState, useEffect, useCallback } = React
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const load = useCallback(async () => {
        try {
          const res = await callApi('overview')
          if (res && res.ok === true) setData(res)
          else setError((res && res.error) || '读取失败')
        } catch (err) { setError(err && err.message ? err.message : String(err)) }
      }, [])
      useEffect(() => { load() }, [load])
      if (error) return h('div', { className: 'pmb-card' }, h('div', { className: 'pmb-error' }, error))
      if (!data) return h('div', { className: 'pmb-card' }, h('div', { className: 'pmb-hint' }, '读取中…'))
      const backup = data.backup || {}
      return h('div', { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '压缩与备份'),
        h('div', { className: 'pmb-grid' },
          h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '累计压缩'), h('div', { className: 'pmb-v' }, String(data.compactions || 0) + ' 次')),
          h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '上次压缩'), h('div', { className: 'pmb-v' }, data.lastCompactionAt ? fmtLocal(data.lastCompactionAt) : '（还没压缩过）')),
          h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '最近备份'), h('div', { className: 'pmb-v' }, backup.lastAt ? fmtLocal(backup.lastAt) : '（还没备份）')),
          h('div', { className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, '保留'), h('div', { className: 'pmb-v' }, (backup.keepDays || '-') + ' 天')),
        ),
        h('div', { className: 'pmb-sub' }, '数据目录：' + (data.dir || '') + (backup.dir ? '　｜　备份：' + backup.dir : '')),
      )
    }

    function BackupPanel() {
      const { useState, useEffect, useCallback } = React
      const [data, setData] = useState(null)
      const [form, setForm] = useState(null)
      const [facts, setFacts] = useState(null)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')

      const load = useCallback(async () => {
        setBusy(true)
        setError('')
        try {
          const [res, factRes] = await Promise.all([callApi('status'), callApi('fact-candidates')])
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取备份策略失败')
          setData(res)
          setForm(formFromConfig(res.config))
          if (factRes && factRes.ok === true) setFacts(factRes)
          else setFacts({ ok: false, items: [], pending: 0, error: (factRes && factRes.error) || '接口不可用' })
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const patch = (key, value) => setForm((prev) => ({ ...(prev || {}), [key]: value }))

      const save = async () => {
        if (!form) return
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const res = await callApi('save', form)
          if (!res || res.ok !== true) throw new Error((res && res.error) || '保存失败')
          setData(res)
          setForm(formFromConfig(res.config))
          setNotice('设置已保存，下一次自动备份就按新策略走。')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const backupNow = async () => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const res = await callApi('backup', {})
          if (!res || res.ok !== true) throw new Error((res && res.error) || '备份失败')
          setData(res)
          setNotice(res.message || '备份完成')
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const decideFact = async (id, decision) => {
        setBusy(true)
        setError('')
        setNotice('')
        try {
          const res = await callApi(decision === 'accept' ? 'accept-fact' : 'reject-fact', { id })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '操作失败')
          setNotice(res.message || (decision === 'accept' ? '已采纳并写入记忆。' : '已拒绝，不会写进记忆。'))
          const factRes = await callApi('fact-candidates')
          if (factRes && factRes.ok === true) setFacts(factRes)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }

      const runtime = (data && data.runtime) || {}
      const config = (data && data.config) || {}

      const actions = h(
        Actions,
        null,
        h('button', { className: 'pmb-btn pmb-btn-primary', disabled: busy || !form, onClick: save }, busy ? '处理中…' : '保存设置'),
        h('button', { className: 'pmb-btn', disabled: busy, onClick: backupNow }, '立即备份一次'),
        h('button', { className: 'pmb-btn', disabled: busy, onClick: load }, '刷新'),
      )

      const statusCard = h(
        'div',
        { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '当前状态'),
        h(
          'div',
          { className: 'pmb-grid' },
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '上次备份'), h('span', { className: 'pmb-v' }, fmtLocal(runtime.lastBackupAt))),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '触发来源'), h('span', { className: 'pmb-v' }, runtime.lastBackupReason === 'compress' ? '压缩上下文' : runtime.lastBackupReason === 'session-end' ? '会话结束' : runtime.lastBackupReason === 'manual' ? '手动 / 面板' : runtime.lastBackupReason || '—')),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '快照数量'), h('span', { className: 'pmb-v' }, String(runtime.snapshots || 0) + ' 份')),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '最近快照'), h('span', { className: 'pmb-v' }, runtime.latestSnapshot || '—')),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '备份目录'), h('span', { className: 'pmb-v' }, config.dir || '—')),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '备份盘'), h('span', { className: 'pmb-v' }, runtime.dirReadable ? '可读' : '读不到（盘没插 / 路径不对）')),
        ),
        runtime.warning ? h('div', { className: 'pmb-warn' }, '⚠ ' + runtime.warning) : null,
      )

      const policyCard = form
        ? h(
            'div',
            { className: 'pmb-card' },
            h('div', { className: 'pmb-title' }, '备份策略'),
            h(Row, { label: '自动备份' }, h(Check, { checked: form.enabled, disabled: busy, text: form.enabled ? '开（压缩上下文 / 会话结束时排队）' : '关（只手动备份）', onChange: (v) => patch('enabled', v) })),
            h(Row, { label: '最小间隔' }, h('input', { className: 'pmb-input', type: 'number', min: 0, max: 720, step: 1, value: String(form.minIntervalHours), disabled: busy, onChange: (ev) => patch('minIntervalHours', ev.target.value) }), h('span', { className: 'pmb-sub' }, '小时；0 = 不限制。默认 24 小时，也就是一天最多一份。')),
            h(Row, { label: '保留天数' }, h('input', { className: 'pmb-input', type: 'number', min: 1, max: 3650, step: 1, value: String(form.keepDays), disabled: busy, onChange: (ev) => patch('keepDays', ev.target.value) }), h('span', { className: 'pmb-sub' }, '天；快照名里的时间戳超过这个天数就自动删掉。')),
            h(Row, { label: '备份内容' },
              h(Check, { checked: form.behavior, disabled: busy, text: '行为记忆', onChange: (v) => patch('behavior', v) }),
              h(Check, { checked: form.configFile, disabled: busy, text: '配置与运行态', onChange: (v) => patch('configFile', v) }),
              h(Check, { checked: form.sessions, disabled: busy, text: '原始会话日志', onChange: (v) => patch('sessions', v) }),
            ),
            h(Row, { label: '备份目录' }, h('input', { className: 'pmb-input pmb-input-wide', type: 'text', value: form.dir, disabled: busy, spellCheck: false, onChange: (ev) => patch('dir', ev.target.value) }), h('span', { className: 'pmb-sub' }, '必须绝对路径；留空则用默认 F:\\dsh-memory-backup。')),
            h(Row, { label: '工作文件' },
              h(Check, { checked: form.workEnabled, disabled: busy, text: form.workEnabled ? '开（一并复制进快照的 work/）' : '关（默认，不影响任何东西）', onChange: (v) => patch('workEnabled', v) }),
            ),
            form.workEnabled
              ? h(Row, { label: '工作文件目录' },
                  h('input', { className: 'pmb-input pmb-input-wide', type: 'text', value: form.workDir, disabled: busy, spellCheck: false, placeholder: '例如 F:\\工作导出（绝对路径）', onChange: (ev) => patch('workDir', ev.target.value) }),
                  h('span', { className: 'pmb-sub' }, '整个目录原样复制；不进记忆库、不参与检索，只在快照旁留一份原文。'),
                )
              : null,
            form.workEnabled
              ? h(Row, { label: '工作文件额度' },
                  h('input', { className: 'pmb-input', type: 'number', min: 1, max: 100, step: 1, value: String(form.workKeepArchives), disabled: busy, onChange: (ev) => patch('workKeepArchives', ev.target.value) }),
                  h('span', { className: 'pmb-sub' }, '份；单独存 work-<时间>/，自己轮转。'),
                  h('input', { className: 'pmb-input', type: 'number', min: 1, max: 500, step: 1, value: String(form.workMaxGB), disabled: busy, onChange: (ev) => patch('workMaxGB', ev.target.value) }),
                  h('span', { className: 'pmb-sub' }, 'GB 上限（默认 20）。'),
                )
              : null,
            h(NOTE, null, '深层记忆与图片/音频资产始终会备份；「行为记忆」是 relations / user / memo / notes / diary / sources / persona。工作文件默认关，**只随手动备份走、不进每日快照轮转**（GB 级也扛得住，默认上限 20GB，超了整体跳过、不做半份备份）。'),
          )
        : null

      const compaction = (data && data.compaction) || {}
      const compactionRecords = Array.isArray(compaction.recent) ? compaction.recent : []
      const triggerLabel = (t) => (t === 'command' ? '手动 /compact' : '自动')
      const compactionCard = h(
        'div',
        { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '上下文压缩'),
        h(
          'div',
          { className: 'pmb-grid' },
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '累计次数'), h('span', { className: 'pmb-v' }, String(compaction.count || 0) + ' 次')),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '最近一次'), h('span', { className: 'pmb-v' }, fmtLocal(compaction.lastAt))),
          h('div', { className: 'pmb-kv' }, h('span', { className: 'pmb-k' }, '自动摘要'), h('span', { className: 'pmb-v' }, String(compaction.summaries || 0) + ' 次' + (compaction.lastSummaryAt ? '，最近 ' + fmtLocal(compaction.lastSummaryAt) : ''))),
        ),
        compactionRecords.length === 0
          ? null
          : h(
              'div',
              { className: 'pmb-list' },
              compactionRecords.map((r) =>
                h(
                  'div',
                  { key: r.id || r.at, className: 'pmb-item' },
                  h(
                    'div',
                    { className: 'pmb-item-head' },
                    h('span', { className: 'pmb-v' }, fmtLocal(r.at)),
                    h('span', { className: 'pmb-tag' }, triggerLabel(r.trigger)),
                    h('span', { className: 'pmb-tag' }, '压掉 ' + String(r.items || 0) + ' 条'),
                    h('span', { className: 'pmb-tag' }, '省 ' + String(r.savedTokens || 0) + ' tok'),
                    h('span', { className: 'pmb-sub' }, r.provider && r.model ? r.provider + '/' + r.model : ''),
                  ),
                ),
              ),
            ),
        h('div', { className: 'pmb-note' },
          '压缩本身由 ' + (compaction.provider || '官方 compaction 引擎') + ' 完成，这里只记录官方 compaction 事件（重启/重放不会重复计数）。'
          + (compaction.suite ? ' 触发阈值与摘要模型由 ' + compaction.suite + ' 控制；它不在了也不影响这里的记录。' : '')),
      )

      const factItems = facts && Array.isArray(facts.items) ? facts.items : []
      const layerName = (layer) => (layer === 'user' ? '用户档案' : layer === 'relation' ? '关系记忆' : layer === 'saying' ? '常言' : layer || '未知')
      const factCard = h(
        'div',
        { className: 'pmb-card' },
        h('div', { className: 'pmb-title' }, '待确认事实' + (facts && facts.ok ? '（' + String(facts.pending || 0) + ' 条）' : '')),
        h('div', { className: 'pmb-sub' }, '模型从自动摘要里提炼的稳定事实候选。**默认不写任何记忆**：点「采纳」才写进对应的记忆层，点「拒绝」就丢掉。没有候选时，可以让助手跑一次 memory_facts action=extract；tooltip：这部分只提案，不会自己动 user / relation。'),
        factItems.length === 0
          ? h(NOTE, null, facts && facts.ok ? '没有待确认的事实候选。' : '读不到事实候选：' + ((facts && facts.error) || '接口不可用'))
          : h(
              'div',
              { className: 'pmb-list' },
              factItems.map((it) =>
                h(
                  'div',
                  { key: it.id, className: 'pmb-item' },
                  h(
                    'div',
                    { className: 'pmb-item-head' },
                    h('span', { className: 'pmb-tag' }, layerName(it.layer)),
                    h('span', { className: 'pmb-v' }, it.keyword || '（无关键词）'),
                    h('span', { className: 'pmb-sub' }, fmtLocal(it.ts)),
                    h('button', { className: 'pmb-btn pmb-btn-primary', disabled: busy, onClick: () => decideFact(it.id, 'accept') }, '采纳'),
                    h('button', { className: 'pmb-btn', disabled: busy, onClick: () => decideFact(it.id, 'reject') }, '拒绝'),
                  ),
                  h('div', { className: 'pmb-item-text' }, it.text || it.meaning || '（空）'),
                  it.reason ? h('div', { className: 'pmb-sub' }, '理由：' + it.reason) : null,
                ),
              ),
            ),
      )

      return h(
        'div',
        { className: 'pmb' },
        h('div', { className: 'pmb-head' },
          h('div', { className: 'pmb-title' }, '记忆备份'),
          h('div', { className: 'pmb-sub' }, '自动备份一天最多一份、保留一段时间；改这里的设置等于改 config.json 的 backup 段，和 memory_backup / memory_admin 看到的是同一份。手动「立即备份一次」不受间隔限制。'),
        ),
        error ? h('div', { className: 'pmb-err' }, error) : null,
        notice ? h('div', { className: 'pmb-ok' }, notice) : null,
        actions,
        statusCard,
        policyCard,
        compactionCard,
        factCard,
        // A-51（2026-10-25 用户）：那行「说明书放在插件目录之外…」撤掉——设置页是干活的地方，
        // 这句说明放在这里占位置且每次看见都相同。外置与演练都已落实（A-44/A-50），不必再在 UI 里重复。
      )
    }

    // ---------------------------------------------------------------
    // 对话屏蔽卡（2026-12-31）：把当前模型可见的一段对话换成占位
    // 列表读自宿主 surface，不是界面上的全部历史。
    // ---------------------------------------------------------------
    function DialogueMaskCard(props) {
      const { useState, useEffect, useCallback } = React
      const sid = (props && props.session) || ''
      const onMasked = props && props.onMasked
      const [open, setOpen] = useState(false)
      const [view, setView] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [startSeq, setStartSeq] = useState(null)
      const [endSeq, setEndSeq] = useState(null)
      const [plan, setPlan] = useState(null)
      const [reason, setReason] = useState('')

      useEffect(() => {
        setOpen(false); setView(null); setBusy(false); setError(''); setNotice('')
        setStartSeq(null); setEndSeq(null); setPlan(null); setReason('')
      }, [sid])

      const load = useCallback(async () => {
        if (!sid) return
        setBusy(true)
        setError('')
        try {
          const res = await callApi('dialogue-view', undefined, { session: sid })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取当前对话失败')
          setView(res)
          setStartSeq(null); setEndSeq(null); setPlan(null)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [sid])

      const toggle = () => {
        if (open) { setOpen(false); return }
        setOpen(true); setError(''); setNotice(''); load()
      }

      const nodes = (view && Array.isArray(view.nodes)) ? view.nodes : []
      const idxOf = (seq) => nodes.findIndex((n) => n.seq === seq)
      const a = startSeq === null ? -1 : idxOf(startSeq)
      const b = endSeq === null ? -1 : idxOf(endSeq)
      // 只点了起点也能预览：当成单节点选区（服务端预览会把它对齐到完整工具回合）
      const lo = a < 0 ? -1 : (b < 0 ? a : Math.min(a, b))
      const hi = a < 0 ? -1 : (b < 0 ? a : Math.max(a, b))

      const pick = (seq) => {
        setNotice('')
        if (startSeq === null || (startSeq !== null && endSeq !== null)) {
          setStartSeq(seq); setEndSeq(null); setPlan(null); return
        }
        if (seq === startSeq) { setStartSeq(null); setEndSeq(null); setPlan(null); return }
        const i = idxOf(seq)
        const s = idxOf(startSeq)
        if (i < 0 || s < 0) { setStartSeq(seq); setEndSeq(null); setPlan(null); return }
        if (i < s) { setStartSeq(seq); setEndSeq(startSeq) } else setEndSeq(seq)
        setPlan(null)
      }

      const preview = async () => {
        if (lo < 0 || hi < 0) return
        setBusy(true); setError(''); setNotice(''); setPlan(null)
        try {
          const res = await callApi('dialogue-mask-preview', { session: sid, fromSeq: nodes[lo].seq, toSeq: nodes[hi].seq })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '预览失败')
          setPlan(res)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally { setBusy(false) }
      }

      const apply = async () => {
        if (!plan) return
        setBusy(true); setError('')
        try {
          const res = await callApi('dialogue-mask', { session: sid, fromSeq: plan.fromSeq, toSeq: plan.toSeq, reason: reason.slice(0, 300) })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '屏蔽失败')
          setNotice(res.message || '已屏蔽')
          setPlan(null); setStartSeq(null); setEndSeq(null); setReason('')
          await load()
          if (typeof onMasked === 'function') onMasked()
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally { setBusy(false) }
      }

      return h('div', null,
        h('div', { className: 'pmb-line' },
          h('div', { className: 'pmb-line-main' },
            h('div', { className: 'pmb-line-label' }, '把一段对话从模型上下文里拿掉'),
            h('div', { className: 'pmb-line-note' }, '点开模型现在看得到的那份对话，选开头和结尾，再点「屏蔽这段」。原文还在界面和日志里；以后不再发给模型，不能恢复。')),
          h('div', { className: 'pmb-line-ctl' },
            h('button', { className: 'pmb-btn', disabled: busy, onClick: toggle }, open ? '收起对话' : '打开当前对话'))),
        open ? h('div', { className: 'pmb-card' },
          !view && busy ? h('div', { className: 'pmb-hint' }, '读取当前对话…') : null,
          view && !view.live
            ? h('div', { className: 'pmb-hint' }, '这个会话现在没有活在宿主里（没打开，或者不是当前窗口）。切回那个会话，再点上面的「打开当前对话」。')
            : null,
          view && view.live ? h('div', null,
            h('div', { className: 'pmb-hint' }, '模型现在看得到 ' + String(nodes.length) + ' 个节点（不是界面上的全部历史：压缩或屏蔽掉的旧节点不在里面）。先点开头，再点结尾，中间的会自动选中；只遮一条，点它一下再直接看预览。'),
            h('div', { style: { maxHeight: '420px', overflowY: 'auto', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '6px', padding: '4px' } },
              nodes.length === 0 ? h('div', { className: 'pmb-hint' }, '模型上下文是空的。') : nodes.map((n, i) => {
                const selected = lo >= 0 && hi >= 0 && i >= lo && i <= hi
                const isEdge = n.seq === startSeq || n.seq === endSeq
                return h('div', {
                  key: 'dm-' + n.seq,
                  role: 'button',
                  tabIndex: n.locked ? undefined : 0,
                  onClick: () => { if (!n.locked) pick(n.seq) },
                  onKeyDown: (ev) => { if (!n.locked && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); pick(n.seq) } },
                  style: {
                    padding: '5px 6px', borderRadius: '5px', cursor: n.locked ? 'default' : 'pointer',
                    opacity: n.locked ? 0.55 : 1,
                    background: selected ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                    borderLeft: isEdge ? '3px solid var(--dsw-alias-brand-primary)' : '3px solid transparent',
                  },
                },
                  h('div', { className: 'pmb-item-head' },
                    h('span', { className: 'pmb-tag' }, n.label),
                    h('span', { className: 'pmb-sub' }, '#' + String(n.seq)),
                    isEdge ? h('span', { className: 'pmb-tag pmb-tag-warn' }, n.seq === startSeq ? '起点' : '终点') : null,
                    n.locked ? h('span', { className: 'pmb-sub' }, '（系统提示，不可选）') : null),
                  h('div', { style: { whiteSpace: 'pre-wrap', fontSize: '12px', lineHeight: '1.5' } }, n.preview))
              })),
            lo < 0
              ? h('div', { className: 'pmb-hint' }, '还没选。')
              : endSeq === null
                ? h('div', { className: 'pmb-hint' }, '已选起点 #' + startSeq + '。再点一条当结尾；只遮这一条就直接点「看实际会遮哪些」。')
                : h('div', { className: 'pmb-hint' }, '已选：#' + nodes[lo].seq + ' → #' + nodes[hi].seq + '（' + String(hi - lo + 1) + ' 个节点）。再点任意一条就重新选。'),
            h('div', { className: 'pmb-row' },
              h('button', { className: 'pmb-btn', disabled: busy || lo < 0 || hi < 0, onClick: preview }, busy ? '处理中…' : '看实际会遮哪些'),
              lo >= 0 ? h('button', { className: 'pmb-btn', onClick: () => { setStartSeq(null); setEndSeq(null); setPlan(null); setNotice('') } }, '取消选择') : null),
            plan ? h('div', { className: 'pmb-card' },
              h('div', { className: 'pmb-line-label' }, '确认后会遮 #' + plan.fromSeq + '–#' + plan.toSeq + '，共 ' + plan.shadowedCount + ' 个节点'),
              plan.aligned ? h('div', { className: 'pmb-hint' }, '你选的边切在工具回合中间，会自动补齐整段工具调用（不补齐会让会话报错）。') : null,
              h('div', { className: 'pmb-hint' }, '确认后不可恢复：模型以后收到的请求里，这一段只有一条占位。原文还在界面和日志里。'),
              h('input', { className: 'pmb-input', placeholder: '为什么遮（可留空，只记在本机）', value: reason, onChange: (ev) => setReason(ev.target.value), style: { width: '100%' } }),
              h('div', { className: 'pmb-row' },
                h('button', { className: 'pmb-btn pmb-btn-danger', disabled: busy, onClick: apply }, busy ? '屏蔽中…' : '确认屏蔽这段'),
                h('button', { className: 'pmb-btn', disabled: busy, onClick: () => setPlan(null) }, '先不遮'))) : null
          ) : null,
          notice ? h('div', { className: 'pmb-ok' }, notice) : null,
          error ? h('div', { className: 'pmb-err' }, error) : null
        ) : null
      )
    }

    // ---------------------------------------------------------------
    // 页 3：会话记忆（v0.28）——脏片段本会话屏蔽/删除，防止污染上下文
    // ---------------------------------------------------------------
    function SessionMemoryPanel() {
      const { useState, useEffect, useCallback } = React
      const [data, setData] = useState(null)
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [error, setError] = useState('')
      const [query, setQuery] = useState('')
      const [newestFirst, setNewestFirst] = useState(true)
      // 加载更早之后要滚到衔接处，否则「新的在前」时内容长在看不见的底部
      const [pendingScroll, setPendingScroll] = useState('')
      // 删除不可逆（有归档但要翻文件），点一次只问「确定？」，再点才真删
      const [confirmHash, setConfirmHash] = useState('')
      // 展开 / 菜单：每条只留一个「⋯」，点开才看到展开、屏蔽、删掉
      const [openHash, setOpenHash] = useState('')
      const [menuHash, setMenuHash] = useState('')
      // 按天折叠：key 是 2026-10-23 这种日期，没记录时默认只展开最新一天
      const [openDays, setOpenDays] = useState({})
      // 视图：event=只看摘要/事件（默认），raw=只看原始回合，all=全看
      const [kindMode, setKindMode] = useState('event')
      // 翻页：接口一页 100 条，更早的靠「加载更早」往前接
      const [older, setOlder] = useState([])
      const [loadingMore, setLoadingMore] = useState(false)
      const [moreDone, setMoreDone] = useState(false)

      const load = useCallback(async (session) => {
        setBusy(true)
        setError('')
        setOlder([])
        setMoreDone(false)
        setMenuHash('')
        try {
          const res = await callApi('session-memory', undefined, session ? { session } : undefined)
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取会话记忆失败')
          setData(res)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const act = async (action, payload, okText) => {
        setBusy(true)
        setError('')
        setNotice('')
        const sid = data && data.session
        try {
          const res = await callApi(action, { session: sid, ...(payload || {}) })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '操作失败')
          setNotice(res.message || okText || '完成')
          if (action === 'session-delete' && payload && payload.hash) {
            const drop = payload.hash
            setData((prev) => (prev && Array.isArray(prev.entries) ? { ...prev, entries: prev.entries.filter((e) => e.hash !== drop) } : prev))
            setOlder((prev) => prev.filter((e) => e.hash !== drop))
          }
          if (action === 'session-suppress' && payload && Array.isArray(payload.hashes)) {
            setData((prev) => {
              if (!prev) return prev
              const ov = prev.overview || {}
              return { ...prev, overview: { ...ov, suppressed: Array.from(new Set([...(ov.suppressed || []), ...payload.hashes])) } }
            })
          }
          if (action === 'session-unsuppress') {
            setData((prev) => {
              if (!prev) return prev
              const ov = prev.overview || {}
              const drop = payload && Array.isArray(payload.hashes) ? new Set(payload.hashes) : null
              return { ...prev, overview: { ...ov, suppressed: drop ? (ov.suppressed || []).filter((x) => !drop.has(x)) : [] } }
            })
          }
          setMenuHash('')
          await load(sid)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
          setBusy(false)
        }
      }

      // 切回页面 / 窗口重新聚焦时重拉一次，不停在旧列表
      useEffect(() => {
        const reload = () => {
          if (typeof document !== 'undefined' && document.hidden) return
          load(data && data.session)
        }
        if (typeof window !== 'undefined') window.addEventListener('focus', reload)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', reload)
        return () => {
          if (typeof window !== 'undefined') window.removeEventListener('focus', reload)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', reload)
        }
      }, [load, data && data.session])

      const serverEntries = (data && Array.isArray(data.entries)) ? data.entries : []
      const total = data && Number.isFinite(data.total) ? data.total : serverEntries.length
      const seen = new Set()
      const allEntries = [...older, ...serverEntries]
        .filter((it) => {
          const k = String(it.hash || it.ts)
          if (seen.has(k)) return false
          seen.add(k)
          return true
        })
        .sort((a, b) => String(a.ts).localeCompare(String(b.ts)))
      const hasMore = !moreDone && allEntries.length < total
      const suppressed = (data && data.overview && Array.isArray(data.overview.suppressed)) ? data.overview.suppressed : []
      const suppressedSet = new Set(suppressed)
      const sessions = (data && Array.isArray(data.sessions)) ? data.sessions : []
      const q = query.trim().toLowerCase()
      // 视图层：默认只看「摘要 / 事件」，原始回合收进另一种视图——一回合一条是流水账，不是记忆
      const kindPool = allEntries.filter((it) => {
        if (kindMode === 'all') return true
        if (kindMode === 'raw') return it.kind === 'turn'
        return it.kind !== 'turn' // 摘要 + 将来的事件条目
      })
      const hiddenByKind = allEntries.length - kindPool.length
      const entries = kindPool
        .filter((it) => !q || String(it.summary || '').toLowerCase().includes(q) || String(it.hash || '').toLowerCase().includes(q))
        .slice()
        .sort((a, b) => (newestFirst ? String(b.ts).localeCompare(String(a.ts)) : String(a.ts).localeCompare(String(b.ts))))
      const hiddenByFilter = kindPool.length - entries.length
      // 按天分组：条目太多时翻页也找不着，折叠成「每天一行」才看得清分布
      const dayKeyOf = (iso) => {
        const t = Date.parse(iso)
        if (!Number.isFinite(t)) return '未知日期'
        const d = new Date(t)
        return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()
      }
      const dayLabelOf = (iso) => {
        const t = Date.parse(iso)
        if (!Number.isFinite(t)) return '未知日期'
        const d = new Date(t)
        const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
        return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + week
      }
      const dayGroups = []
      for (const it of entries) {
        const key = dayKeyOf(it.ts)
        const last = dayGroups[dayGroups.length - 1]
        if (last && last.key === key) last.items.push(it)
        else dayGroups.push({ key, label: dayLabelOf(it.ts), items: [it] })
      }
      // 默认只展开最上面那天；搜索时全部展开（不然命中被折叠看不见）
      const isDayOpen = (key) => (q ? true : (openDays[key] !== undefined ? openDays[key] : key === (dayGroups[0] && dayGroups[0].key)))
      const toggleDay = (key) => setOpenDays({ ...openDays, [key]: !isDayOpen(key) })
      const allDaysOpen = dayGroups.length > 0 && dayGroups.every((g) => isDayOpen(g.key))
      const toggleAllDays = () => {
        if (allDaysOpen) {
          const next = {}
          for (const g of dayGroups) next[g.key] = false
          setOpenDays(next)
        } else {
          const next = {}
          for (const g of dayGroups) next[g.key] = true
          setOpenDays(next)
        }
      }
      const blockedBlocks = suppressed.filter((x) => BLOCK_LABELS[x])
      const blockedHashes = suppressed.filter((x) => !BLOCK_LABELS[x])
      const latestEntry = allEntries.length ? allEntries[allEntries.length - 1] : null

      const loadMore = async () => {
        if (!data || !data.session || loadingMore || !hasMore) return
        setLoadingMore(true)
        setError('')
        setNotice('')
        try {
          const oldest = allEntries.length ? allEntries[0] : null
          const cursor = oldest ? oldest.ts : ''
          const boundary = oldest ? String(oldest.hash || oldest.ts) : ''
          const res = await callApi('session-memory', undefined, {
            session: data.session,
            ...(cursor ? { before: cursor } : {}),
          })
          if (!res || res.ok !== true) throw new Error((res && res.error) || '加载更早失败')
          const got = Array.isArray(res.entries) ? res.entries : []
          if (!got.length) {
            setMoreDone(true)
            setNotice('没有更早的了')
          } else {
            setOlder((prev) => {
              const have = new Set([...prev, ...serverEntries].map((it) => String(it.hash || it.ts)))
              return [...prev, ...got.filter((it) => !have.has(String(it.hash || it.ts)))]
            })
            if (got.length < 100) setMoreDone(true)
            // 滚到衔接处：新的在前时，新加载的在下面，不滚过去看起来就像没加载
            setPendingScroll(boundary)
            setNotice('已加载更早 ' + String(got.length) + ' 条（接在' + (newestFirst ? '列表下方' : '列表上方') + '）')
          }
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setLoadingMore(false)
        }
      }

      // 加载完再滚：等这一帧渲染出来，元素才存在
      useEffect(() => {
        if (!pendingScroll) return
        const el = typeof document !== 'undefined'
          ? document.querySelector('[data-pmb-hash="' + pendingScroll + '"]')
          : null
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' })
        setPendingScroll('')
      }, [pendingScroll, older])

      const askDelete = (hash) => {
        if (confirmHash !== hash) {
          setConfirmHash(hash)
          setTimeout(() => setConfirmHash((cur) => (cur === hash ? '' : cur)), 5000)
          return
        }
        setConfirmHash('')
        act('session-delete', { hash }, '已删除（归档里可找回）')
      }

      // 布局零件：分组 + 「一行一件事」（左边标题和说明，右边控件）
      const sec = (title, ...kids) =>
        h('div', { className: 'pmb-sec' }, title ? h('div', { className: 'pmb-sec-h' }, title) : null, kids)
      const line = (label, note, control) =>
        h('div', { className: 'pmb-line' },
          h('div', { className: 'pmb-line-main' },
            h('div', { className: 'pmb-line-label' }, label),
            note ? h('div', { className: 'pmb-line-note' }, note) : null),
          h('div', { className: 'pmb-line-ctl' }, control))

      const head = h(
        'div',
        { className: 'pmb-head' },
        h('div', { className: 'pmb-title' }, '会话记忆'),
        h('div', { className: 'pmb-sub' }, '这里是本会话自己写下的片段。屏蔽只影响本会话注入，数据不删；删掉会先归档，可从归档找回。'),
      )

      const sessionSec = sec('当前会话',
        data
          ? h('div', { style: { display: 'contents' } },
              line('会话', '换会话＝换一张名单，下面的片段和屏蔽跟着换',
                h('select', {
                  className: 'pmb-input pmb-input-wide',
                  value: data.session,
                  disabled: busy,
                  onChange: (ev) => load(ev.target.value),
                  style: { width: 'min(100%,320px)' },
                },
                  sessions.map((x) => h('option', { key: x.id, value: x.id }, x.id + (x.ts ? '  ' + fmtLocal(x.ts) : ''))),
                  sessions.some((x) => x.id === data.session) ? null : h('option', { value: data.session }, data.session || '（还没有会话）'),
                )),
              line('状态', null,
                h('span', { className: 'pmb-line-note' },
                  (data.disabled ? '已暂停注入' : '注入正常') +
                    ' · 片段 ' + String(allEntries.length) + (total > allEntries.length ? ' / 共 ' + String(total) : '') + ' 条' +
                    (latestEntry ? ' · 最近一条 ' + (relTime(latestEntry.ts) || fmtLocal(latestEntry.ts)) : '') +
                    (suppressed.length ? ' · 屏蔽 ' + String(suppressed.length) + ' 项' : ''))),
              line('本会话注入', '暂停后这个会话不再注入记忆，但下面的操作仍然有效',
                h('button', { className: 'pmb-btn', disabled: busy, onClick: () => act('session-toggle', { enabled: !!data.disabled }) },
                  data.disabled ? '恢复注入' : '暂停注入')),
              line('刷新', '别的窗口改过之后，这里不会自动变',
                h('button', { className: 'pmb-btn', disabled: busy, onClick: () => load(data.session) }, '重新读取')),
            )
          : h(NOTE, null, '读取中…'),
      )

      const blockSec = data
        ? sec('屏蔽整块',
            h('div', { className: 'pmb-line' },
              h('div', { className: 'pmb-line-main' },
                h('div', { className: 'pmb-line-label' }, '整块记忆'),
                h('div', { className: 'pmb-line-note' }, '不想让某一整块进这个会话，就点一下；再点解除。')),
              h('div', { className: 'pmb-line-ctl' },
                ['core', 'state', 'social', 'persona'].map((key) => {
                  const on = suppressedSet.has(key)
                  return h('button', {
                    key,
                    className: 'pmb-btn' + (on ? ' pmb-btn-danger' : ''),
                    disabled: busy,
                    onClick: () => act(on ? 'session-unsuppress' : 'session-suppress', { hashes: [key] }, on ? '已解除 ' + blockLabel(key) : '已屏蔽 ' + blockLabel(key)),
                  }, on ? blockLabel(key) + '·已屏蔽' : blockLabel(key))
                }))),
            blockedHashes.length
              ? h('div', { className: 'pmb-line' },
                  h('div', { className: 'pmb-line-main' },
                    h('div', { className: 'pmb-line-label' }, '已屏蔽的片段'),
                    h('div', { className: 'pmb-line-note' }, '这些片段不进本会话注入，点「解除」放回去。')),
                  h('div', { className: 'pmb-line-ctl' },
                    blockedHashes.map((hash) =>
                      h('span', { key: hash, className: 'pmb-tag' },
                        hash.slice(0, 8) + ' ',
                        h('button', { className: 'pmb-btn', disabled: busy, onClick: () => act('session-unsuppress', { hashes: [hash] }, '已解除 ' + hash) }, '解除')))))
              : null)
        : null

      const maskedSpans = (data && data.overview && Array.isArray(data.overview.maskedSpans)) ? data.overview.maskedSpans : []
      const maskSec = data
        ? sec('对话屏蔽',
            h(DialogueMaskCard, { session: data.session, onMasked: () => load(data.session) }),
            maskedSpans.length
              ? h('div', { className: 'pmb-sub' },
                  '已经遮过 ' + String(maskedSpans.length) + ' 段：' +
                    maskedSpans.map((m) => '#' + String(m.seq) + ' 的占位（原 #' + String(m.fromSeq) + '–#' + String(m.toSeq) + '，' + String(m.shadowedCount) + ' 个节点' + (m.at ? '，' + fmtLocal(m.at) : '') + '）').join('；'))
              : null)
        : null

      const entriesSec = h('div', { className: 'pmb-sec' },
        h('div', { className: 'pmb-sec-h pmb-sec-h-row' },
          h('span', null, '片段' + (allEntries.length ? '（' + String(allEntries.length) + (total > allEntries.length ? ' / ' + String(total) : '') + '）' : '')),
          hasMore || loadingMore
            ? h('button', {
                className: 'pmb-btn',
                disabled: busy || loadingMore,
                onClick: () => loadMore(),
              }, loadingMore ? '加载中…' : '加载更早（还有 ' + String(Math.max(0, total - allEntries.length)) + ' 条）')
            : null,
        ),
        h('div', { className: 'pmb-line' },
          h('div', { className: 'pmb-line-main' },
            h('div', { className: 'pmb-line-label' }, '看哪些'),
            h('div', { className: 'pmb-line-note' },
              (kindMode === 'event'
                ? '默认只显示摘要与事件——一回合一条是流水账，原始回合收在「原始回合」里'
                : kindMode === 'raw'
                  ? '现在显示的是原始回合（每个回合一条），这里条目最多'
                  : '全部条目，含原始回合') +
                (hiddenByFilter > 0 ? '；筛掉 ' + String(hiddenByFilter) + ' 条' : ''))),
          h('div', { className: 'pmb-line-ctl' },
            h('select', {
              className: 'pmb-input',
              value: kindMode,
              disabled: busy,
              onChange: (ev) => setKindMode(ev.target.value),
              style: { width: 'auto', minWidth: '132px' },
            },
              h('option', { value: 'event' }, '摘要与事件（' + String(allEntries.filter((it) => it.kind !== 'turn').length) + '）'),
              h('option', { value: 'raw' }, '原始回合（' + String(allEntries.filter((it) => it.kind === 'turn').length) + '）'),
              h('option', { value: 'all' }, '全部（' + String(allEntries.length) + '）'),
            ),
            h('input', {
              className: 'pmb-search',
              type: 'search',
              placeholder: '搜文字或 hash',
              value: query,
              disabled: busy,
              onChange: (ev) => setQuery(ev.target.value),
            }),
            h('button', { className: 'pmb-btn', disabled: busy, onClick: () => setNewestFirst(!newestFirst) }, newestFirst ? '新的在前' : '旧的在前'),
            dayGroups.length > 1
              ? h('button', { className: 'pmb-btn', disabled: busy, onClick: () => toggleAllDays() }, allDaysOpen ? '全部收起' : '全部展开')
              : null)),
        // 事件层还没做：条目几乎全是原始回合时，说清楚为什么这页看起来这么空
        kindMode === 'event' && allEntries.length > 0 && allEntries.length - hiddenByKind <= Math.max(2, allEntries.length * 0.1)
          ? h('div', { className: 'pmb-line' },
              h('div', { className: 'pmb-line-main' },
                h('div', { className: 'pmb-line-note' },
                  '这个会话 ' + String(allEntries.length) + ' 条里只有 ' + String(allEntries.length - hiddenByKind) +
                    ' 条是摘要/事件——事件条目要等 0.30 数据层（同话题多回合合成一条）。现在可以先切到「原始回合」。')))
          : null,
        allEntries.length === 0
          ? h(NOTE, null, data ? '这个会话还没有片段（回合要跑过才写，或者本会话还没触发过摘要）。' : '读不到会话记忆接口。')
          : entries.length === 0
            ? h(NOTE, null,
                hiddenByKind > 0 && !q
                  ? '这个会话只有原始回合（' + String(hiddenByKind) + ' 条），还没有摘要或事件条目。切到「原始回合」就能看到它们。'
                  : '没有匹配「' + query.trim() + '」的片段。')
            : h('div', { className: 'pmb-list' },
                dayGroups.map((g) => {
                  const open = isDayOpen(g.key)
                  return h('div', { key: 'day-' + g.key, className: 'pmb-day' },
                    h('div', {
                      className: 'pmb-day-head',
                      role: 'button',
                      tabIndex: 0,
                      onClick: () => toggleDay(g.key),
                      onKeyDown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggleDay(g.key) } },
                    },
                      h('span', { className: 'pmb-day-arrow' }, open ? '▾' : '▸'),
                      h('span', { className: 'pmb-day-label' }, g.label),
                      h('span', { className: 'pmb-sub' }, String(g.items.length) + ' 条'),
                      open ? null : h('span', { className: 'pmb-hint' }, '点开'),
                    ),
                    open
                      ? h('div', { className: 'pmb-day-body' },
                          g.items.map((it) => {
                            const isSuppressed = suppressedSet.has(it.hash)
                            const isOpen = openHash === it.hash
                            const isMenu = menuHash === it.hash
                            return h('div', { key: it.hash || it.ts, className: 'pmb-item', 'data-pmb-hash': String(it.hash || it.ts) },
                              h('div', { className: 'pmb-item-head' },
                                h('span', { className: 'pmb-v', title: fmtLocal(it.ts) }, relTime(it.ts) || fmtLocal(it.ts)),
                                h('span', { className: 'pmb-tag' }, it.kind === 'auto-summary' ? '摘要' : '对话'),
                                it.kind === 'auto-summary' && it.reason ? h('span', { className: 'pmb-tag' }, reasonLabel(it.reason)) : null,
                                isSuppressed ? h('span', { className: 'pmb-tag pmb-tag-warn' }, '已屏蔽') : null,
                                h('span', { className: 'pmb-sub', title: it.hash }, String(it.hash || '').slice(0, 10)),
                                h('div', { className: 'pmb-line-ctl' },
                                  h('button', { className: 'pmb-btn', disabled: busy, onClick: () => setMenuHash(isMenu ? '' : it.hash) }, isMenu ? '收起' : '⋯'))),
                              isMenu
                                ? h('div', { className: 'pmb-row' },
                                    h('button', { className: 'pmb-btn', disabled: busy, onClick: () => setOpenHash(isOpen ? '' : it.hash) }, isOpen ? '收起正文' : '展开正文'),
                                    isSuppressed
                                      ? h('button', { className: 'pmb-btn', disabled: busy, onClick: () => act('session-unsuppress', { hashes: [it.hash] }, '已解除屏蔽') }, '解除屏蔽')
                                      : h('button', { className: 'pmb-btn', disabled: busy, onClick: () => act('session-suppress', { hashes: [it.hash] }, '已屏蔽，本会话不再注入') }, '屏蔽这条'),
                                    h('button', {
                                      className: 'pmb-btn' + (confirmHash === it.hash ? ' pmb-btn-danger' : ''),
                                      disabled: busy,
                                      onClick: () => askDelete(it.hash),
                                    }, confirmHash === it.hash ? '确认删除？' : '删掉这条'))
                                : null,
                              h('div', { className: 'pmb-item-text' + (isOpen ? ' pmb-open' : '') }, it.summary || ''),
                            )
                          }),
                        )
                      : null,
                  )
                }),
              ),
        hasMore || loadingMore
          ? h('div', { className: 'pmb-line' },
              h('div', { className: 'pmb-line-main' },
                h('div', { className: 'pmb-line-note' }, '更早的还没拉：数据都在，只是没显示')),
              h('div', { className: 'pmb-line-ctl' },
                h('button', { className: 'pmb-btn', disabled: busy || loadingMore, onClick: () => loadMore() },
                  loadingMore ? '加载中…' : '加载更早（还有 ' + String(Math.max(0, total - allEntries.length)) + ' 条）')))
          : null,
      )

      return h('div', { className: 'pmb' },
        head,
        error ? h('div', { className: 'pmb-err' }, error) : null,
        notice ? h('div', { className: 'pmb-ok' }, notice) : null,
        sessionSec,
        blockSec,
        maskSec,
        entriesSec,
      )
    }

    // ---------------------------------------------------------------
    // 页：值班台（sidebar「更多」入口 + 独立主面板 key = puppet-duty-board）
    // ---------------------------------------------------------------
    function DutyBoardPanel() {
      const { useState, useEffect, useCallback } = React
      const [data, setData] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const load = useCallback(async () => {
        setBusy(true)
        setError('')
        try {
          const res = await dutyBoardFetch()
          if (!res || res.ok !== true) throw new Error((res && res.error) || '读取值班台失败')
          setData(res)
        } catch (err) {
          setError(err && err.message ? err.message : String(err))
        } finally {
          setBusy(false)
        }
      }, [])
      useEffect(() => { load() }, [load])
      useEffect(() => {
        const t = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) load() }, 30000)
        return () => clearInterval(t)
      }, [load])


      const card = (title, rows, note) =>
        h('div', { className: 'pmb-card' },
          h('div', { className: 'pmb-title' }, title),
          h('div', { className: 'pmb-grid' }, rows.map((r) => h('div', { key: r[0], className: 'pmb-kv' }, h('div', { className: 'pmb-k' }, r[0]), h('div', { className: 'pmb-v' }, String(r[1]))))),
          note ? h('div', { className: 'pmb-sub' }, note) : null)

      const bili = (data && data.bili) || {}

      return h('div', { className: 'pmb-page' },
        h('div', { className: 'pmb-page-inner' },
        h('div', { className: 'pmb' },
        h('div', { className: 'pmb-head' },
          h('div', { className: 'pmb-title' }, '值班台'),
          h('div', { className: 'pmb-sub' }, '一条心跳：B站值班（QQ 观察器已于 2026-11-22 下线）。记忆的去设置页「记忆设置」看。每 30 秒自动刷新。'),
        ),
        error ? h('div', { className: 'pmb-err' }, error) : null,
        h('div', { className: 'pmb-actions' },
          h('button', { className: 'pmb-btn', disabled: busy, onClick: () => load() }, busy ? '读取中…' : '刷新'),
          data ? h('span', { className: 'pmb-sub' }, '更新于 ' + fmtLocal(data.at)) : null,
        ),
        card('B站值班', [
          ['配置', bili.configured ? '已配置' : '未配置'],
          ['最近报告', bili.lastReport ? (bili.lastReport.file + '（' + bili.lastReport.ago + '）') : '（还没跑过）'],
          ['最近日志', bili.lastLog ? String(bili.lastLog).slice(0, 90) : '（暂无）'],
        ], '报告在 ~/.dsh/bili-duty/out/'),
        )))
    }

    // 侧栏面板图标（sidebar.panellist 的 occupant 只画图标，label 由宿主读注册项）
    function DutyBoardIcon(props) {
      const size = (props && typeof props.size === 'number') ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': 'true', style: { display: 'block' },
      },
      h('rect', { x: 2.2, y: 2.2, width: 11.6, height: 11.6, rx: 2.6, stroke: 'currentColor', strokeWidth: 1.2 }),
      h('path', { d: 'M4.9 6.1h3.4M4.9 8.5h2.4', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }),
      h('path', { d: 'M9.2 9.4l1.3 1.4 2.1-2.4', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    // 侧栏「更多」里的一行：打开值班台 + 固定/收起。
    // 行必须用宿主的 MenuItemButton 画，否则放进菜单里就是一块白底按钮；
    // 固定状态和打开动作都走 owner props（entries/pinned/onOpen/onPinnedChange）。
    function DutyBoardMenuRow(props) {
      const MenuItemButton = primitives && primitives.MenuItemButton
      const IconCheck = primitives && primitives.IconCheckOutlineRegular
      const list = (props && props.entries) || []
      const mine = list.find((entry) => entry && entry.id === 'puppet-duty-board') ||
        { id: 'puppet-duty-board', label: '值班台', pinned: true, active: false }
      const openPanel = () => {
        if (props && props.onDismiss) props.onDismiss()
        if (props && props.onOpen) props.onOpen('puppet-duty-board')
      }
      const togglePin = () => {
        if (props && props.onPinnedChange) props.onPinnedChange('puppet-duty-board', !mine.pinned)
      }
      const row = (label, onSelect, icon) => MenuItemButton
        ? h(MenuItemButton, icon ? { onSelect, icon } : { onSelect }, label)
        : h('button', {
          type: 'button', className: 'pmb-btn',
          style: { width: '100%', textAlign: 'left' },
          onClick: onSelect,
        }, label)
      return h(React.Fragment, null,
        row(mine.active === true ? '值班台（当前页）' : '打开值班台', openPanel,
          IconCheck ? h(IconCheck, { size: 16, style: { opacity: mine.pinned ? 1 : 0 } }) : null),
        row(mine.pinned ? '值班台：收进「更多」' : '值班台：固定到侧栏', togglePin))
    }

    var __viewedImagesExtension = (function (require) {
    var React = require('react')
    var h = React.createElement
    var useCallback = React.useCallback
    var useEffect = React.useEffect
    var useMemo = React.useMemo
    var useRef = React.useRef
    var useState = React.useState

    var PACKAGE_NAME = '@dsh-local/view-176b31a0-c2e8-4bd1-9834-6e55f0ffa642'
    var VIEW_ID = PACKAGE_NAME + '/viewed-images'
    var NS = 'viewedImages176b31a0'
    var PROJECTION_KEY = 'view176b31a0ViewedImages'
    var EMPTY_LIST = []
    var EMPTY_PROVENANCE = {}
    var PROVENANCE_API = '/dsh-viewed-images-api'
    var SOURCE_FILTER_OPTIONS = [
      { value: 'all', label: 'filter.all' },
      { value: 'attachment', label: 'card.source.attachment' },
      { value: 'read_image', label: 'card.source.read_image' },
      { value: 'memory', label: 'card.source.memory' },
    ]
    var PROVENANCE_FILTER_OPTIONS = [
      { value: 'all', label: 'filter.all' },
      { value: 'with', label: 'filter.provenance.with' },
      { value: 'none', label: 'filter.provenance.none' },
    ]
    var QUOTE_FILTER_OPTIONS = [
      { value: 'all', label: 'filter.all' },
      { value: 'verbatim', label: 'filter.quote.verbatim' },
      { value: 'paraphrase', label: 'filter.quote.paraphrase' },
    ]

    var zh = {
      'view.label': '图片',
      'page.title': '图片',
      'page.count': '共 {count} 张',
      'page.hint': '本会话看过的图片 + 木偶记忆记下的图片 · 按时间倒序 · 出处取木偶记忆的图片记录 · 临时池上限 5000 张 / 2GB，超了清最旧',
      'page.emptyTitle': '还没有图片',
      'page.emptyText': '在此会话发送图片附件，或让助手读一张本地图片；木偶记忆记下的图片也会自动出现在这里。',
      'page.loading': '正在读取图片记录…',
      'filter.source': '来源',
      'filter.all': '全部',
      'filter.emptyTitle': '没有符合条件的图片',
      'filter.emptyText': '换个筛选，或点「全部」看回去。',
      'filter.clear': '看全部',
      'filter.provenance': '出处',
      'filter.provenance.with': '已记入木偶记忆',
      'filter.provenance.none': '未记入',
      'filter.quote': '引用',
      'filter.quote.verbatim': '原文',
      'filter.quote.paraphrase': '转述',
      'provenance.none': '未记入木偶记忆',
      'provenance.loadFailed': '木偶记忆出处没读到：',
      'image.alt': '{name} 的缩略图',
      'card.open': '查看大图',
      'card.openNamed': '查看大图：{name}',
      'card.source.attachment': '对话附件',
      'card.source.read_image': '读图',
      'card.source.memory': '记忆库',
      'card.unnamed': '未命名图片',
      'card.loading': '加载中…',
      'card.loadFailed': '加载失败，点击重试',
      'lightbox.dialog': '图片预览：{name}',
      'lightbox.close': '关闭预览',
      'lightbox.previous': '上一张',
      'lightbox.next': '下一张',
      'lightbox.position': '{index} / {total}',
      'lightbox.loading': '正在加载大图…',
      'lightbox.loadFailed': '大图加载失败',
      'lightbox.retry': '重试',
      'lightbox.imageAlt': '{name} 的大图',
    }

    var en = {
      'view.label': 'Images',
      'page.title': 'Images',
      'page.count': 'Total: {count}',
      'page.hint': 'Images viewed in this session + images saved in Puppet Memory · Newest first · Provenance comes from Puppet Memory image records · Temporary pool cap: 5000 images / 2GB, oldest evicted first',
      'page.emptyTitle': 'No viewed images yet',
      'page.emptyText': 'Send an image attachment in this session, or have the assistant view a local image with read_image, and it will appear here.',
      'page.loading': 'Loading this session’s image history…',
      'filter.source': 'Source',
      'filter.all': 'All',
      'filter.emptyTitle': 'No matching images',
      'filter.emptyText': 'Pick another filter, or choose All to go back.',
      'filter.clear': 'Show all',
      'filter.provenance': 'Provenance',
      'filter.provenance.with': 'In Puppet Memory',
      'filter.provenance.none': 'Not recorded',
      'filter.quote': 'Quote',
      'filter.quote.verbatim': 'Verbatim',
      'filter.quote.paraphrase': 'Paraphrase',
      'provenance.none': 'Not in Puppet Memory',
      'provenance.loadFailed': 'Puppet Memory provenance unavailable: ',
      'image.alt': 'Thumbnail of {name}',
      'card.open': 'View full image',
      'card.openNamed': 'View full image: {name}',
      'card.source.attachment': 'Attachment',
      'card.source.read_image': 'read_image',
      'card.source.memory': 'Memory library',
      'card.unnamed': 'Unnamed image',
      'card.loading': 'Loading…',
      'card.loadFailed': 'Could not load · Click to retry',
      'lightbox.dialog': 'Image preview: {name}',
      'lightbox.close': 'Close preview',
      'lightbox.previous': 'Previous image',
      'lightbox.next': 'Next image',
      'lightbox.position': '{index} / {total}',
      'lightbox.loading': 'Loading full image…',
      'lightbox.loadFailed': 'Could not load the full image',
      'lightbox.retry': 'Retry',
      'lightbox.imageAlt': 'Full view of {name}',
    }

    var CSS = `
.dsh-viw-root {
  --dsh-viw-clearance: calc(var(--dsh-composer-height, 152px) + 24px);
  isolation: isolate;
  z-index: 1;
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  overflow: hidden;
  width: 100%;
  margin-block: 1px calc(-1 * var(--dsh-composer-height, 152px));
  min-height: 0;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  font-family: inherit;
}
.dsh-viw-root *,
.dsh-viw-root *::before,
.dsh-viw-root *::after,
.dsh-viw-lightbox,
.dsh-viw-lightbox *,
.dsh-viw-lightbox *::before,
.dsh-viw-lightbox *::after {
  box-sizing: border-box;
}
.dsh-viw-scroller {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0 0 var(--dsh-viw-clearance);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-viw-page {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  padding: 24px clamp(16px, 3vw, 32px) 40px;
}
.dsh-viw-header {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 20px;
}
.dsh-viw-headingRow {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
}
.dsh-viw-title {
  margin: 0;
  font-size: 18px;
  line-height: 1.3;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--dsw-alias-label-primary);
}
.dsh-viw-count {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dsh-viw-hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}
.dsh-viw-filters {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 12px;
}
.dsh-viw-filterRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.dsh-viw-filterLabel {
  flex: 0 0 auto;
  min-width: 30px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
}
.dsh-viw-chip {
  -webkit-appearance: none;
  appearance: none;
  padding: 2px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11.5px;
  line-height: 1.55;
  cursor: pointer;
  white-space: nowrap;
}
.dsh-viw-chip:hover {
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.dsh-viw-chip[aria-pressed='true'] {
  border-color: var(--dsw-alias-brand-primary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, var(--dsw-alias-bg-layer-2));
  color: var(--dsw-alias-label-primary);
}
.dsh-viw-chipCount {
  margin-left: 3px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  font-size: 10.5px;
}
.dsh-viw-provenance {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.45;
  word-break: break-word;
}
.dsh-viw-provenanceTag {
  display: block;
}
.dsh-viw-provenanceNone {
  opacity: 0.72;
}
.dsh-viw-provenanceNotice {
  margin: 0;
  color: var(--dsw-alias-state-error-primary, #d94841);
  font-size: 11.5px;
  line-height: 1.5;
  word-break: break-word;
}
.dsh-viw-filterEmpty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 20px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
}
.dsh-viw-filterEmptyTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 500;
}
.dsh-viw-filterEmptyText {
  margin: 0;
}
.dsh-viw-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.dsh-viw-item {
  display: flex;
  min-width: 0;
}
.dsh-viw-card {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-2);
  transition: border-color 120ms ease, background-color 120ms ease;
}
.dsh-viw-card:hover {
  border-color: var(--dsw-alias-border-l2);
}
.dsh-viw-thumb {
  display: grid;
  place-items: center;
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  aspect-ratio: 4 / 3;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: zoom-in;
}
.dsh-viw-thumb:disabled {
  cursor: default;
  opacity: 1;
}
.dsh-viw-thumb[data-state='failed'] {
  cursor: pointer;
}
.dsh-viw-thumbImage {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 160ms ease;
}
@media (hover: hover) {
  .dsh-viw-thumb[data-state='ready']:hover .dsh-viw-thumbImage {
    transform: scale(1.025);
  }
}
.dsh-viw-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 100%;
  padding: 12px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
}
.dsh-viw-thumb[data-state='failed'] .dsh-viw-placeholder {
  color: var(--dsw-alias-state-error-primary);
}
.dsh-viw-spinner {
  display: inline-block;
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: dsh-viw-spin 0.8s linear infinite;
}
@keyframes dsh-viw-spin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-viw-spinner { animation: none; }
  .dsh-viw-thumbImage { transition: none; }
}
.dsh-viw-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 0 2px 2px;
}
.dsh-viw-nameButton {
  align-self: flex-start;
  -webkit-appearance: none;
  appearance: none;
  max-width: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-viw-nameButton:hover {
  color: var(--dsw-alias-brand-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.dsh-viw-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.5;
}
.dsh-viw-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 17px;
  white-space: nowrap;
}
.dsh-viw-badge[data-kind='read_image'] {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  color: var(--dsw-alias-brand-primary);
}
.dsh-viw-time {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.dsh-viw-path {
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-viw-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 64px 24px;
  color: var(--dsw-alias-label-secondary);
  text-align: center;
}
.dsh-viw-emptyIcon {
  display: block;
  width: 48px;
  height: 48px;
  margin-bottom: 2px;
  color: var(--dsw-alias-label-secondary);
}
.dsh-viw-emptyTitle {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}
.dsh-viw-emptyText {
  max-width: 380px;
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
}
.dsh-viw-root button:focus-visible,
.dsh-viw-lightbox button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-viw-lightbox {
  position: fixed;
  inset: 0;
  z-index: 1000;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
.dsh-viw-lightboxStage {
  position: absolute;
  inset: var(--dsh-frame-chrome-top, 0px) 0 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 56px;
}
.dsh-viw-lightboxMask {
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1, color-mix(in srgb, var(--dsw-alias-bg-base) 78%, transparent));
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}
.dsh-viw-lightboxFigure {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  max-height: 100%;
  min-height: 0;
  margin: 0;
  pointer-events: none;
}
.dsh-viw-lightboxImage {
  display: block;
  width: auto;
  height: auto;
  max-width: min(92vw, 1600px);
  max-height: calc(100vh - 200px);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  object-fit: contain;
  pointer-events: auto;
}
.dsh-viw-lightboxCaption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  max-width: min(90vw, 900px);
  max-height: 140px;
  padding: 10px 16px;
  overflow: auto;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  text-align: center;
  pointer-events: auto;
}
.dsh-viw-lightboxName {
  max-width: 100%;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.4;
  word-break: break-word;
}
.dsh-viw-lightboxMeta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 1.5;
}
.dsh-viw-lightboxCounter {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dsh-viw-lightboxPath {
  max-width: 100%;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.4;
  word-break: break-all;
}
.dsh-viw-lightboxStatus {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px 32px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  text-align: center;
  pointer-events: auto;
}
.dsh-viw-button {
  padding: 6px 14px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  cursor: pointer;
}
.dsh-viw-button:hover {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1));
}
.dsh-viw-lightboxClose {
  position: absolute;
  top: 20px;
  right: 20px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 50%;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.dsh-viw-lightboxNav {
  position: absolute;
  top: 50%;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 50%;
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  transform: translateY(-50%);
}
.dsh-viw-lightboxNav:hover {
  border-color: var(--dsw-alias-brand-primary);
}
.dsh-viw-lightboxNav[data-dir='prev'] { left: 16px; }
.dsh-viw-lightboxNav[data-dir='next'] { right: 16px; }
.dsh-viw-lightboxClose:hover {
  border-color: var(--dsw-alias-brand-primary);
}
@media (max-width: 560px) {
  .dsh-viw-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
  .dsh-viw-page { padding-top: 18px; }
  .dsh-viw-lightboxStage { padding: 52px 12px 76px; }
  .dsh-viw-lightboxNav { top: auto; bottom: 18px; transform: none; }
  .dsh-viw-lightboxNav[data-dir='prev'] { left: calc(50% - 52px); }
  .dsh-viw-lightboxNav[data-dir='next'] { right: calc(50% - 52px); }
  .dsh-viw-lightboxImage { max-height: calc(100vh - 250px); }
  .dsh-viw-lightboxClose { top: 12px; right: 12px; }
}
`

    function pad2(value) {
      return value < 10 ? '0' + value : String(value)
    }

    function formatTime(ms) {
      var date = new Date(ms)
      if (Number.isNaN(date.getTime())) return ''
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
        + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
    }

    function basenameOf(path) {
      if (typeof path !== 'string') return ''
      var trimmed = path.replace(/[\\/]+$/, '')
      var index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
      return index >= 0 ? trimmed.slice(index + 1) : trimmed
    }

    function displayNameOf(entry, t) {
      var name = entry.attachment && entry.attachment.name
      if (typeof name === 'string' && name.trim() !== '') return name
      var fallback = basenameOf(entry.path)
      return fallback !== '' ? fallback : t('card.unnamed')
    }

    function sourceLabelOf(kind, t) {
      return t(kind === 'attachment' ? 'card.source.attachment' : kind === 'memory' ? 'card.source.memory' : 'card.source.read_image')
    }

    function orderEntries(entries) {
      if (!Array.isArray(entries)) return EMPTY_LIST
      var list = entries.slice()
      list.sort(function (left, right) {
        return (right.time - left.time)
          || (right.seq - left.seq)
          || (left.index - right.index)
      })
      return list
    }

    function provenanceKeyOf(entry) {
      var id = entry && entry.attachment && typeof entry.attachment.attachmentId === 'string' ? entry.attachment.attachmentId : ''
      return id.indexOf('sha256:') === 0 ? id.slice(7).toLowerCase() : id.toLowerCase()
    }

    function provenanceOfEntry(entry, provenance) {
      var key = provenanceKeyOf(entry)
      if (key === '' || !provenance || !Object.prototype.hasOwnProperty.call(provenance, key)) return EMPTY_LIST
      var list = provenance[key]
      return Array.isArray(list) ? list : EMPTY_LIST
    }

    function CloseIcon() {
      return h('svg', {
        viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
    }

    function ChevronIcon(props) {
      return h('svg', {
        viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      }, h('path', { d: props.direction === 'prev' ? 'M14.5 5.5L8 12l6.5 6.5' : 'M9.5 5.5L16 12l-6.5 6.5' }))
    }

    function EmptyIcon() {
      return h('svg', {
        className: 'dsh-viw-emptyIcon', viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor',
        strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
      },
      h('rect', { x: 7, y: 10, width: 34, height: 28, rx: 5 }),
      h('circle', { cx: 17, cy: 19, r: 3, fill: 'currentColor', stroke: 'none' }),
      h('path', { d: 'M10 33l9-9 8 7 5-4 6 6' }))
    }

    /** Observe one element once and remember when it first enters the viewport. */
    function useOnScreen() {
      var state = useState(false)
      var seen = state[0]
      var setSeen = state[1]
      var ref = useRef(null)
      useEffect(function () {
        if (seen) return undefined
        var node = ref.current
        if (node === null) return undefined
        if (typeof IntersectionObserver !== 'function') {
          setSeen(true)
          return undefined
        }
        var observer = new IntersectionObserver(function (records) {
          for (var i = 0; i < records.length; i += 1) {
            if (records[i].isIntersecting) {
              setSeen(true)
              observer.disconnect()
              break
            }
          }
        }, { rootMargin: '240px 0px' })
        observer.observe(node)
        return function () { observer.disconnect() }
      }, [seen])
      return [ref, seen]
    }

    /**
     * Resolve one durable attachment through the Conversation's per-Session,
     * Gateway-authorized image URL cache. Loading starts only while `active`.
     */
    function useAttachmentUrl(attachment, loadImage, active) {
      var attachmentId = attachment.attachmentId
      var statePair = useState(function () {
        var initialUrl = null
        if (active && loadImage && typeof loadImage.peek === 'function') {
          try {
            initialUrl = loadImage.peek(attachment) || null
          } catch (error) {
            initialUrl = null
          }
        }
        return { id: attachmentId, loader: loadImage, url: initialUrl, failed: false }
      })
      var state = statePair[0]
      var setState = statePair[1]
      var attemptPair = useState(0)
      var attempt = attemptPair[0]
      var setAttempt = attemptPair[1]

      useEffect(function () {
        if (!active) return undefined
        var live = true
        var peeked = null
        if (loadImage && typeof loadImage.peek === 'function') {
          try {
            peeked = loadImage.peek(attachment) || null
          } catch (error) {
            peeked = null
          }
        }
        setState(function (previous) {
          if (previous.id === attachmentId && previous.loader === loadImage && previous.url === peeked && previous.failed === false) return previous
          return { id: attachmentId, loader: loadImage, url: peeked, failed: false }
        })
        if (peeked !== null) return function () { live = false }
        if (typeof loadImage !== 'function') {
          setState({ id: attachmentId, loader: loadImage, url: null, failed: true })
          return function () { live = false }
        }
        Promise.resolve().then(function () {
          return loadImage(attachment)
        }).then(function (url) {
          if (live) setState({ id: attachmentId, loader: loadImage, url: url, failed: false })
        }, function () {
          if (live) setState({ id: attachmentId, loader: loadImage, url: null, failed: true })
        })
        return function () { live = false }
      }, [active, attachmentId, loadImage, attempt])

      var retry = useCallback(function () {
        setAttempt(function (value) { return value + 1 })
      }, [])

      if (state.id !== attachmentId || state.loader !== loadImage) return { url: null, failed: false, retry: retry }
      return { url: state.url, failed: state.failed, retry: retry }
    }

    function ImageCard(props) {
      var entry = props.entry
      var loadImage = props.loadImage
      var t = props.t
      var onOpen = props.onOpen
      var provenance = props.provenance
      var screenPair = useOnScreen()
      var ref = screenPair[0]
      var onScreen = screenPair[1]
      var image = useAttachmentUrl(entry.attachment, loadImage, onScreen)
      var url = image.url
      var failed = image.failed
      var name = displayNameOf(entry, t)

      var placeholder
      if (failed) {
        placeholder = h('span', { className: 'dsh-viw-placeholder' }, h('span', null, t('card.loadFailed')))
      } else if (url === null) {
        placeholder = h('span', { className: 'dsh-viw-placeholder' },
          h('span', { className: 'dsh-viw-spinner', 'aria-hidden': 'true' }),
          h('span', null, t('card.loading')))
      }

      var thumbState = url !== null ? 'ready' : failed ? 'failed' : 'loading'
      return h('article', { className: 'dsh-viw-card' },
        h('button', {
          ref: ref,
          type: 'button',
          className: 'dsh-viw-thumb',
          'data-state': thumbState,
          disabled: url === null && !failed,
          onClick: function () {
            if (url !== null) onOpen(entry.id)
            else if (failed) image.retry()
          },
          'aria-label': url !== null ? t('card.openNamed', { name: name }) : failed ? t('card.loadFailed') : t('card.loading'),
          title: url !== null ? t('card.open') : failed ? t('card.loadFailed') : undefined,
        }, url !== null
          ? h('img', { className: 'dsh-viw-thumbImage', src: url, alt: '', draggable: false })
          : placeholder),
        h('div', { className: 'dsh-viw-info' },
          h('button', {
            type: 'button',
            className: 'dsh-viw-nameButton',
            title: name,
            onClick: function () { onOpen(entry.id) },
          }, name),
          h('div', { className: 'dsh-viw-meta' },
            h('span', { className: 'dsh-viw-badge', 'data-kind': entry.kind }, sourceLabelOf(entry.kind, t)),
            h('time', { className: 'dsh-viw-time', dateTime: new Date(entry.time).toISOString() }, formatTime(entry.time))),
          entry.kind === 'read_image' && typeof entry.path === 'string' && entry.path !== ''
            ? h('div', { className: 'dsh-viw-path', title: entry.path }, entry.path)
            : null,
          provenance === null
            ? null
            : provenance.length > 0
              ? h('div', { className: 'dsh-viw-provenance' },
                provenance.map(function (item, index) {
                  return h('span', {
                    key: index,
                    className: 'dsh-viw-provenanceTag',
                    title: item.note || item.title || item.url || undefined,
                  }, item.tag)
                }))
              : h('div', { className: 'dsh-viw-provenance dsh-viw-provenanceNone' }, t('provenance.none'))))
    }

    function Lightbox(props) {
      var entry = props.entry
      var loadImage = props.loadImage
      var t = props.t
      var onClose = props.onClose
      var onPrev = props.onPrev
      var onNext = props.onNext
      var position = props.position
      var total = props.total
      var closeRef = useRef(null)
      var image = useAttachmentUrl(entry.attachment, loadImage, true)
      var url = image.url
      var failed = image.failed
      var name = displayNameOf(entry, t)

      useEffect(function () {
        var previous = document.activeElement
        if (closeRef.current !== null) closeRef.current.focus()
        return function () {
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [])

      useEffect(function () {
        function onKeyDown(event) {
          if (event.defaultPrevented) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key === 'ArrowLeft' && total > 1) {
            event.preventDefault()
            onPrev()
            return
          }
          if (event.key === 'ArrowRight' && total > 1) {
            event.preventDefault()
            onNext()
            return
          }
          if (event.key === 'Tab') {
            event.preventDefault()
            if (closeRef.current !== null) closeRef.current.focus()
          }
        }
        window.addEventListener('keydown', onKeyDown, true)
        return function () { window.removeEventListener('keydown', onKeyDown, true) }
      }, [onClose, onPrev, onNext, total])

      var media
      if (url !== null) {
        media = h('img', { className: 'dsh-viw-lightboxImage', src: url, alt: t('lightbox.imageAlt', { name: name }), draggable: false })
      } else if (failed) {
        media = h('div', { className: 'dsh-viw-lightboxStatus' },
          h('span', null, t('lightbox.loadFailed')),
          h('button', { type: 'button', className: 'dsh-viw-button', onClick: image.retry }, t('lightbox.retry')))
      } else {
        media = h('div', { className: 'dsh-viw-lightboxStatus', role: 'status' },
          h('span', { className: 'dsh-viw-spinner', 'aria-hidden': 'true' }),
          h('span', null, t('lightbox.loading')))
      }

      return h('div', {
        className: 'dsh-viw-lightbox',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': t('lightbox.dialog', { name: name }),
      },
      h('div', { className: 'dsh-viw-lightboxStage' },
        h('div', { className: 'dsh-viw-lightboxMask', 'aria-hidden': 'true', onMouseDown: onClose }),
        h('figure', { className: 'dsh-viw-lightboxFigure' },
          media,
          h('figcaption', { className: 'dsh-viw-lightboxCaption' },
            h('span', { className: 'dsh-viw-lightboxName' }, name),
            h('span', { className: 'dsh-viw-lightboxMeta' },
              h('span', { className: 'dsh-viw-badge', 'data-kind': entry.kind }, sourceLabelOf(entry.kind, t)),
              h('time', { dateTime: new Date(entry.time).toISOString() }, formatTime(entry.time)),
              h('span', { className: 'dsh-viw-lightboxCounter' }, t('lightbox.position', { index: position + 1, total: total }))),
            entry.kind === 'read_image' && typeof entry.path === 'string' && entry.path !== ''
              ? h('span', { className: 'dsh-viw-lightboxPath' }, entry.path)
              : null)),
        h('button', {
          ref: closeRef,
          type: 'button',
          className: 'dsh-viw-lightboxClose',
          'aria-label': t('lightbox.close'),
          title: t('lightbox.close'),
          onClick: onClose,
        }, h(CloseIcon)),
        total > 1 ? h('button', {
          type: 'button',
          className: 'dsh-viw-lightboxNav',
          'data-dir': 'prev',
          'aria-label': t('lightbox.previous'),
          title: t('lightbox.previous'),
          tabIndex: -1,
          onClick: onPrev,
        }, h(ChevronIcon, { direction: 'prev' })) : null,
        total > 1 ? h('button', {
          type: 'button',
          className: 'dsh-viw-lightboxNav',
          'data-dir': 'next',
          'aria-label': t('lightbox.next'),
          title: t('lightbox.next'),
          tabIndex: -1,
          onClick: onNext,
        }, h(ChevronIcon, { direction: 'next' })) : null))
    }

    function LoadingState(props) {
      return h('div', { className: 'dsh-viw-empty', role: 'status' },
        h('span', { className: 'dsh-viw-spinner', 'aria-hidden': 'true' }),
        h('p', { className: 'dsh-viw-emptyText' }, props.t('page.loading')))
    }

    function EmptyState(props) {
      return h('div', { className: 'dsh-viw-empty' },
        h(EmptyIcon),
        h('p', { className: 'dsh-viw-emptyTitle' }, props.t('page.emptyTitle')),
        h('p', { className: 'dsh-viw-emptyText' }, props.t('page.emptyText')))
    }

    function ViewedImagesGallery(props) {
      var useProjection = props.useProjection
      var useDocumentPortal = props.useDocumentPortal
      var loadImage = props.loadImage
      var t = props.t
      var entries = useProjection(PROJECTION_KEY)
      var Portal = useDocumentPortal ? useDocumentPortal() : null
      var loaded = Array.isArray(entries)
      var sessionList = useMemo(function () {
        return loaded ? orderEntries(entries) : EMPTY_LIST
      }, [entries, loaded])

      var provenancePair = useState(null)
      var provenance = provenancePair[0]
      var setProvenance = provenancePair[1]
      var provenanceNoticePair = useState('')
      var provenanceNotice = provenanceNoticePair[0]
      var setProvenanceNotice = provenanceNoticePair[1]
      var sourceFilterPair = useState('all')
      var sourceFilter = sourceFilterPair[0]
      var setSourceFilter = sourceFilterPair[1]
      var provenanceFilterPair = useState('all')
      var provenanceFilter = provenanceFilterPair[0]
      var setProvenanceFilter = provenanceFilterPair[1]
      var quoteFilterPair = useState('all')
      var quoteFilter = quoteFilterPair[0]
      var setQuoteFilter = quoteFilterPair[1]
      var memoryImagesPair = useState(null)
      var memoryImages = memoryImagesPair[0]
      var setMemoryImages = memoryImagesPair[1]

      var memoryShas = useMemo(function () {
        var map = {}
        var items = Array.isArray(memoryImages) ? memoryImages : EMPTY_LIST
        for (var mi = 0; mi < items.length; mi += 1) {
          var key = String(items[mi].sha256 || items[mi].id || '').toLowerCase()
          if (/^[0-9a-f]{64}$/.test(key)) map[key] = true
        }
        return map
      }, [memoryImages])

      var list = useMemo(function () {
        if (!loaded) return EMPTY_LIST
        var combined = sessionList.slice()
        var items = Array.isArray(memoryImages) ? memoryImages : EMPTY_LIST
        if (items.length === 0) return combined
        for (var i = 0; i < combined.length; i += 1) {
          var existing = provenanceKeyOf(combined[i])
          if (existing && memoryShas[existing]) combined[i] = Object.assign({}, combined[i], { inMemory: true })
        }
        var seen = {}
        for (var si = 0; si < combined.length; si += 1) {
          var key = provenanceKeyOf(combined[si])
          if (key) seen[key] = true
        }
        for (var m = 0; m < items.length; m += 1) {
          var item = items[m]
          var sha = String(item.sha256 || item.id || '').toLowerCase()
          if (!/^[0-9a-f]{64}$/.test(sha) || seen[sha]) continue
          seen[sha] = true
          var when = Number(item.time)
          if (!Number.isFinite(when)) when = Date.parse(item.addedAt) || 0
          combined.push({
            id: 'memory:' + sha,
            kind: 'memory',
            time: when,
            seq: 0,
            index: 0,
            path: String(item.name || item.file || sha),
            attachment: {
              attachmentId: 'sha256:' + sha,
              name: String(item.name || item.file || sha),
              bytes: Number(item.bytes) || 0,
              width: 0, height: 0,
              mediaType: 'image/*',
              memoryAsset: true,
            },
          })
        }
        return orderEntries(combined)
      }, [sessionList, loaded, memoryImages, memoryShas])

      useEffect(function () {
        var live = true
        if (typeof fetch !== 'function') return undefined
        fetch(PROVENANCE_API, { method: 'GET', credentials: 'same-origin', cache: 'no-store' })
          .then(function (response) {
            return response.text().then(function (text) {
              var data = null
              try { data = JSON.parse(text) } catch (error) {}
              return { status: response.status, data: data }
            })
          })
          .then(function (outcome) {
            if (!live) return
            if (outcome.data && outcome.data.ok === true && outcome.data.provenance && typeof outcome.data.provenance === 'object') {
              setProvenance(outcome.data.provenance)
              setMemoryImages(Array.isArray(outcome.data.memoryImages) ? outcome.data.memoryImages : EMPTY_LIST)
              setProvenanceNotice('')
            } else {
              setProvenanceNotice(t('provenance.loadFailed') + 'HTTP ' + outcome.status)
            }
          })
          .catch(function (error) {
            if (live) setProvenanceNotice(t('provenance.loadFailed') + (error && error.message ? error.message : String(error)))
          })
        return function () { live = false }
      }, [])

      var sourceCounts = { all: list.length, attachment: 0, read_image: 0, memory: Array.isArray(memoryImages) ? memoryImages.length : 0 }
      for (var countIndex = 0; countIndex < list.length; countIndex += 1) {
        var counted = list[countIndex]
        if (counted.kind === 'attachment' || counted.kind === 'read_image') sourceCounts[counted.kind] += 1
      }
      var provenanceCounts = { all: list.length, with: 0, none: 0 }
      var quoteCounts = { all: list.length, verbatim: 0, paraphrase: 0 }
      if (provenance !== null) {
        for (var pvIndex = 0; pvIndex < list.length; pvIndex += 1) {
          var pvRows = provenanceOfEntry(list[pvIndex], provenance) || EMPTY_LIST
          if (pvRows.length > 0) provenanceCounts.with += 1
          else provenanceCounts.none += 1
          if (pvRows.some(function (x) { return x && x.quote === 'verbatim' })) quoteCounts.verbatim += 1
          if (pvRows.some(function (x) { return x && x.quote === 'paraphrase' })) quoteCounts.paraphrase += 1
        }
      }

      var visibleList = useMemo(function () {
        if (!loaded) return EMPTY_LIST
        return list.filter(function (entry) {
          if (sourceFilter === 'memory') { if (!memoryShas[provenanceKeyOf(entry)]) return false }
          else if (sourceFilter !== 'all' && entry.kind !== sourceFilter) return false
          if (provenanceFilter !== 'all' || quoteFilter !== 'all') {
            var pvRows = provenance === null ? EMPTY_LIST : (provenanceOfEntry(entry, provenance) || EMPTY_LIST)
            if (provenanceFilter === 'with' && pvRows.length === 0) return false
            if (provenanceFilter === 'none' && pvRows.length > 0) return false
            if (quoteFilter === 'verbatim' && !pvRows.some(function (x) { return x && x.quote === 'verbatim' })) return false
            if (quoteFilter === 'paraphrase' && !pvRows.some(function (x) { return x && x.quote === 'paraphrase' })) return false
          }
          return true
        })
      }, [list, loaded, sourceFilter, provenance, provenanceFilter, quoteFilter, memoryShas])

      var selectedPair = useState(null)
      var selectedId = selectedPair[0]
      var setSelectedId = selectedPair[1]

      var selectedIndex = -1
      if (selectedId !== null) {
        for (var i = 0; i < visibleList.length; i += 1) {
          if (visibleList[i].id === selectedId) {
            selectedIndex = i
            break
          }
        }
      }
      var selectedEntry = selectedIndex >= 0 ? visibleList[selectedIndex] : null

      var openEntry = useCallback(function (id) { setSelectedId(id) }, [])
      var closeLightbox = useCallback(function () { setSelectedId(null) }, [])
      var step = useCallback(function (delta) {
        setSelectedId(function (current) {
          if (current === null || visibleList.length === 0) return null
          var index = -1
          for (var j = 0; j < visibleList.length; j += 1) {
            if (visibleList[j].id === current) { index = j; break }
          }
          if (index < 0) return null
          return visibleList[(index + delta + visibleList.length) % visibleList.length].id
        })
      }, [visibleList])
      var goPrev = useCallback(function () { step(-1) }, [step])
      var goNext = useCallback(function () { step(1) }, [step])

      var filterControls = null
      if (loaded && list.length > 0) {
        var makeFilterRow = function (labelKey, options, activeValue, setValue, counts) {
          return h('div', { className: 'dsh-viw-filterRow', role: 'group', 'aria-label': t(labelKey) },
            h('span', { className: 'dsh-viw-filterLabel' }, t(labelKey)),
            options.map(function (option) {
              return h('button', {
                key: option.value,
                type: 'button',
                className: 'dsh-viw-chip',
                'aria-pressed': activeValue === option.value,
                onClick: function () { setValue(option.value) },
              }, t(option.label), h('span', { className: 'dsh-viw-chipCount' }, String(counts[option.value] || 0)))
            }))
        }
        filterControls = h('div', { className: 'dsh-viw-filters' },
          makeFilterRow('filter.source', SOURCE_FILTER_OPTIONS, sourceFilter, setSourceFilter, sourceCounts),
          provenance === null ? null : makeFilterRow('filter.provenance', PROVENANCE_FILTER_OPTIONS, provenanceFilter, setProvenanceFilter, provenanceCounts),
          provenance === null ? null : makeFilterRow('filter.quote', QUOTE_FILTER_OPTIONS, quoteFilter, setQuoteFilter, quoteCounts))
      }

      var body
      if (!loaded) {
        body = h(LoadingState, { t: t })
      } else if (list.length === 0) {
        body = h(EmptyState, { t: t })
      } else if (visibleList.length === 0) {
        body = h('div', { className: 'dsh-viw-filterEmpty' },
          h('p', { className: 'dsh-viw-filterEmptyTitle' }, t('filter.emptyTitle')),
          h('p', { className: 'dsh-viw-filterEmptyText' }, t('filter.emptyText')),
          h('button', {
            type: 'button',
            className: 'dsh-viw-button',
            onClick: function () { setSourceFilter('all'); setProvenanceFilter('all'); setQuoteFilter('all') },
          }, t('filter.clear')))
      } else {
        body = h('ul', { className: 'dsh-viw-grid' },
          visibleList.map(function (entry, index) {
            return h('li', { key: entry.id, className: 'dsh-viw-item' },
              h(ImageCard, {
                entry: entry,
                index: index,
                loadImage: loadImage,
                t: t,
                onOpen: openEntry,
                provenance: provenance === null ? null : provenanceOfEntry(entry, provenance),
              }))
          }))
      }

      var root = h('div', { className: 'dsh-viw-root' },
        h('div', { className: 'dsh-viw-scroller' },
          h('div', { className: 'dsh-viw-page' },
            h('header', { className: 'dsh-viw-header' },
              h('div', { className: 'dsh-viw-headingRow' },
                h('h2', { className: 'dsh-viw-title' }, t('page.title')),
                loaded
                  ? h('span', { className: 'dsh-viw-count', 'aria-live': 'polite' }, t('page.count', { count: list.length }))
                  : null),
              h('p', { className: 'dsh-viw-hint' }, t('page.hint')),
              provenanceNotice ? h('p', { className: 'dsh-viw-provenanceNotice' }, provenanceNotice) : null),
            filterControls,
            body)))
      var lightbox = null
      if (selectedEntry !== null) {
        var dialog = h(Lightbox, {
          entry: selectedEntry,
          loadImage: loadImage,
          t: t,
          onClose: closeLightbox,
          onPrev: goPrev,
          onNext: goNext,
          position: selectedIndex,
          total: visibleList.length,
        })
        lightbox = Portal ? h(Portal, null, dialog) : dialog
      }

      return h(React.Fragment, null, h('style', null, CSS), root, lightbox)
    }

    /**
     * Remount the gallery for each Session binding: a Session switch must drop
     * pending loaded URLs, the open lightbox and keyboard listeners of the old
     * Session, while the scoped useProjection hook reads the new Session.
     */
    function ViewedImagesView(props) {
      return h(ViewedImagesGallery, Object.assign({}, props, { key: props.sessionId }))
    }

    function apply(ctx) {
      ctx.effect(function () {
        return ctx.locale.register(NS, { zh: zh, en: en })
      }, 'viewed-images: locale dictionaries')

      var t = ctx.locale.bind(NS)
      ctx.slots.inject('conversation.view', function () {
        return ctx.slots.register({
          name: 'conversation.view',
          id: VIEW_ID,
          order: 15,
          locale: NS,
          label: function () { return t('view.label') },
          inject: function (sessionId) {
            var memoryImageUrl = function (attachment) {
              var sha = String(attachment && attachment.attachmentId || '').replace(/^sha256:/, '').toLowerCase()
              return PROVENANCE_API + '?image=' + encodeURIComponent(sha)
            }
            var loadImage = function (attachment) {
              if (attachment && attachment.memoryAsset) return Promise.resolve(memoryImageUrl(attachment))
              return ctx.uiConversation.imageUrl(sessionId, attachment)
            }
            loadImage.peek = function (attachment) {
              if (attachment && attachment.memoryAsset) return memoryImageUrl(attachment)
              return ctx.uiConversation.peekImageUrl(sessionId, attachment)
            }
            return { loadImage: loadImage }
          },
        }, ViewedImagesView)
      })
    }

      return { apply: apply, inject: ['slots', 'locale', 'uiConversation'] }
    })(require)

    // === 2027-01-02：每条用户消息旁的「屏蔽」入口 ===
    // 宿主只给 conversation.chat.user-actions 槽传 messageId（没有 sessionId / seq）：
    //   · conversation.chat.turnTail 是 session 作用域 → 挂一个渲染 null 的桥拿 sessionId；
    //   · dialogue-view 的节点带 messageId（= event.data.id）→ 用它反查当前 surface 的 seq。
    // 点「屏蔽」→ 核对「只遮这条 / 这条起全遮掉」的实际范围 → 确认 → 走原来的 dialogue-mask 接口。
    var maskStore = { sessionId: null, view: null, listeners: new Set(), loadToken: 0, timer: null, pendingSid: null, pollTimer: null }

    function maskNotify() {
      maskStore.listeners.forEach(function (fn) { try { fn() } catch (err) { /* 单个订阅者失败不影响其他 */ } })
    }

    function maskSigOf(nodes) {
      var parts = []
      for (var i = 0; i < nodes.length; i += 1) {
        var n = nodes[i] || {}
        parts.push(String(n.seq) + '|' + String(n.type || '') + '|' + String(n.messageId || '') + '|' + (n.locked ? '1' : '0'))
      }
      return parts.join(',')
    }

    function maskSetSession(sid) {
      var next = sid || null
      if (maskStore.sessionId === next) return
      maskStore.sessionId = next
      maskStore.view = null
      maskStore.loadToken += 1
      if (maskStore.timer) { clearTimeout(maskStore.timer); maskStore.timer = null }
      maskStore.pendingSid = null
      maskNotify()
      if (next) maskRefresh(next)
    }

    // 多个 turnTail 桥会在同一刻挂载/更新：150ms 内合成一次 dialogue-view
    function maskRefresh(sid) {
      var want = sid || maskStore.sessionId
      if (!want) return
      maskStore.pendingSid = want
      if (maskStore.timer) return
      maskStore.timer = setTimeout(function () {
        maskStore.timer = null
        var target = maskStore.pendingSid
        maskStore.pendingSid = null
        if (!target || target !== maskStore.sessionId) return
        var token = ++maskStore.loadToken
        callApi('dialogue-view', undefined, { session: target }).then(function (r) {
          if (token !== maskStore.loadToken || target !== maskStore.sessionId) return
          var ok = !!r && r.ok === true
          var nodes = ok && Array.isArray(r.nodes) ? r.nodes : []
          var live = ok && r.live === true
          var byId = new Map()
          for (var i = 0; i < nodes.length; i += 1) {
            var n = nodes[i]
            if (n && typeof n.messageId === 'string' && n.messageId !== '') byId.set(n.messageId, n)
          }
          var nextView = { live: live, nodes: nodes, byId: byId, error: ok ? '' : String((r && r.error) || '读取当前对话失败') }
          var prev = maskStore.view
          var nextSig = maskSigOf(nodes) + '|' + (live ? '1' : '0') + '|' + nextView.error
          var prevSig = prev ? (maskSigOf(prev.nodes) + '|' + (prev.live ? '1' : '0') + '|' + prev.error) : null
          if (nextSig !== prevSig) { maskStore.view = nextView; maskNotify() }
        })
      }, 150)
    }

    function MaskBridgeWithSession(props) {
      var snapshotId = props.useSession(function (snapshot) {
        return snapshot && typeof snapshot.sessionId === 'string' ? snapshot.sessionId : null
      })
      return h(MaskBridgeCore, Object.assign({}, props, { resolvedId: snapshotId }))
    }

    function MaskBridge(props) {
      var direct = typeof props.sessionId === 'string' && props.sessionId !== '' ? props.sessionId : null
      if (direct !== null) return h(MaskBridgeCore, Object.assign({}, props, { resolvedId: direct }))
      if (typeof props.useSession === 'function') return h(MaskBridgeWithSession, props)
      return h(MaskBridgeCore, Object.assign({}, props, { resolvedId: null }))
    }

    // 渲染 null：只为从 turnTail 的 session 作用域 props 里拿到当前会话 id
    function MaskBridgeCore(props) {
      var current = typeof props.resolvedId === 'string' && props.resolvedId !== '' ? props.resolvedId : null
      var seq = Number.isInteger(props.seq) ? props.seq : null
      React.useEffect(function () { maskSetSession(current) }, [current])
      React.useEffect(function () { if (current !== null) maskRefresh(current) }, [current, seq])
      return null
    }

    function useMaskTick() {
      var st = React.useState(0)
      var bump = st[1]
      React.useEffect(function () {
        var fn = function () { bump(function (n) { return n + 1 }) }
        maskStore.listeners.add(fn)
        return function () { maskStore.listeners.delete(fn) }
      }, [])
      return st[0]
    }

    function MaskActionButton(props) {
      useMaskTick()
      var st = React.useState(null) // { sid, messageId, seq, preview }
      var opened = st[0]
      var setOpened = st[1]
      var messageId = typeof props.messageId === 'string' && props.messageId !== '' ? props.messageId : null
      var sid = maskStore.sessionId
      var view = maskStore.view
      var node = messageId && sid && view && view.live && view.byId ? view.byId.get(messageId) : null
      if (!node && !opened) return null
      var EyeOff = primitives && primitives.IconEyeOffOutlineRegular
      return h(React.Fragment, null,
        node ? h('button', {
          type: 'button',
          className: 'pmb-mask-act',
          'data-puppet-mask-action': '1',
          title: '屏蔽这条消息（模型以后看不到，原文仍在）',
          'aria-label': '屏蔽这条消息',
          onClick: function (ev) {
            ev.preventDefault()
            ev.stopPropagation()
            setOpened({ sid: sid, messageId: messageId, seq: node.seq, preview: node.preview || '' })
            maskRefresh(sid)
          },
        }, EyeOff ? h(EyeOff, { size: 14 }) : null, h('span', null, '屏蔽')) : null,
        opened ? h(MaskConfirmDialog, { target: opened, onClose: function () { setOpened(null) } }) : null)
    }

    function MaskConfirmDialog(props) {
      var target = props.target
      var onClose = props.onClose
      var stagePair = React.useState('checking') // checking | pick | done | error
      var stage = stagePair[0], setStage = stagePair[1]
      var errPair = React.useState(''), err = errPair[0], setErr = errPair[1]
      var prePair = React.useState(null), pre = prePair[0], setPre = prePair[1]
      var pickPair = React.useState(''), choice = pickPair[0], setChoice = pickPair[1]
      var reasonPair = React.useState(''), reason = reasonPair[0], setReason = reasonPair[1]
      var busyPair = React.useState(false), busy = busyPair[0], setBusy = busyPair[1]
      var donePair = React.useState(null), done = donePair[0], setDone = donePair[1]
      var req = React.useRef(0)
      var alive = React.useRef(true)

      React.useEffect(function () {
        alive.current = true
        var my = ++req.current
        ;(async function () {
          var v = await callApi('dialogue-view', undefined, { session: target.sid })
          if (my !== req.current) return
          if (!v || v.ok !== true) { setErr(String((v && v.error) || '读取当前对话失败')); setStage('error'); return }
          if (v.live !== true) { setErr('这个会话现在没有活在宿主里（没打开，或不是当前窗口）。切回那个会话再试。'); setStage('error'); return }
          var nodes = Array.isArray(v.nodes) ? v.nodes : []
          var me = null
          for (var i = 0; i < nodes.length; i += 1) if (nodes[i] && nodes[i].messageId === target.messageId) { me = nodes[i]; break }
          if (!me) { setErr('这条消息已经不在模型当前的上下文里了（可能被压缩或屏蔽过）。'); setStage('error'); return }
          var last = nodes[nodes.length - 1]
          var one = await callApi('dialogue-mask-preview', { session: target.sid, fromSeq: me.seq, toSeq: me.seq })
          if (my !== req.current) return
          var rest = last
            ? await callApi('dialogue-mask-preview', { session: target.sid, fromSeq: me.seq, toSeq: last.seq })
            : { ok: false, error: '当前上下文里没有其他记录了' }
          if (my !== req.current) return
          setPre({ one: one, rest: rest, preview: me.preview || target.preview || '' })
          if (!one || one.ok !== true) { setErr(String((one && one.error) || '没法计算屏蔽范围')); setStage('error'); return }
          setStage('pick')
        })().catch(function (e) { if (my === req.current) { setErr(String((e && e.message) || e || '预览失败')); setStage('error') } })
        return function () { alive.current = false; req.current += 1 }
      }, [])

      function close() { if (busy) return; onClose() }

      function confirm() {
        if (busy || !choice || !pre) return
        var p = pre[choice]
        if (!p || p.ok !== true) return
        setBusy(true)
        setErr('')
        callApi('dialogue-mask', { session: target.sid, fromSeq: p.fromSeq, toSeq: p.toSeq, reason: String(reason || '').trim() }).then(function (r) {
          if (!alive.current) return
          setBusy(false)
          if (!r || r.ok !== true) { setErr(String((r && r.error) || '屏蔽失败')); return }
          setDone({ shadowedCount: r.shadowedCount, fromSeq: r.fromSeq, toSeq: r.toSeq, aligned: r.aligned === true })
          setStage('done')
          maskRefresh(target.sid)
        })
      }

      var parts = []
      if (stage === 'checking') parts.push(h('div', { key: 'wait', className: 'pmb-line-note' }, '正在核对模型现在看得到的对话…'))
      if (stage === 'error') parts.push(h('div', { key: 'err', className: 'pmb-err' }, err || '出错了'))
      if (stage === 'pick' && pre) {
        var quoteText = pre.preview || '（没有文字）'
        var oneOk = !!(pre.one && pre.one.ok === true)
        var restOk = !!(pre.rest && pre.rest.ok === true)
        parts.push(h('div', { key: 'q', className: 'pmb-mask-quote' }, quoteText))
        parts.push(h('div', { key: 'n', className: 'pmb-line-note' }, '屏蔽只改「发给模型的历史」：原文还在界面和会话日志里；之后模型看不到这段，也引用不到；不能恢复。'))
        parts.push(h('div', { key: 'opts', role: 'radiogroup', 'aria-label': '屏蔽范围', style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('button', { type: 'button', role: 'radio', 'aria-checked': choice === 'one', className: 'pmb-mask-opt', 'data-on': choice === 'one' ? '1' : '0', disabled: !oneOk || busy, onClick: function () { setChoice('one'); setErr('') } },
            h('span', { className: 'pmb-mask-opt-t' }, '只遮这条'),
            h('span', { className: 'pmb-mask-opt-s' }, oneOk ? ('把这条消息换成一行占位（' + String(pre.one.shadowedCount) + ' 条记录）。') : '这条现在没法屏蔽。')),
          h('button', { type: 'button', role: 'radio', 'aria-checked': choice === 'rest', className: 'pmb-mask-opt', 'data-on': choice === 'rest' ? '1' : '0', disabled: !restOk || busy, onClick: function () { setChoice('rest'); setErr('') } },
            h('span', { className: 'pmb-mask-opt-t' }, '这条起全遮掉'),
            h('span', { className: 'pmb-mask-opt-s' }, restOk ? ('从这条一直到当前上下文末尾，换成一行占位（共 ' + String(pre.rest.shadowedCount) + ' 条记录）。') : ('这条往后的范围现在没法遮' + (pre.rest && pre.rest.error ? '：' + pre.rest.error : '。'))))))
        if (choice) {
          parts.push(h('input', {
            key: 'reason', type: 'text', className: 'pmb-input', value: reason, maxLength: 200,
            placeholder: '原因（可不填，只记在本会话留痕里）', 'aria-label': '屏蔽原因（可不填）',
            style: { width: '100%', boxSizing: 'border-box' },
            onChange: function (ev) { setReason(ev.target.value) },
          }))
        }
        if (err) parts.push(h('div', { key: 'err2', className: 'pmb-err' }, err))
      }
      if (stage === 'done') {
        parts.push(h('div', { key: 'ok', className: 'pmb-ok' }, '已把 ' + String(done ? done.shadowedCount : '') + ' 条记录从模型上下文里换成占位。'))
        parts.push(h('div', { key: 'dn', className: 'pmb-line-note' }, '之后的请求不再带这段，模型也引用不到。原文仍然留在界面和会话日志里。'))
      }

      var footer
      if (stage === 'done') {
        footer = h('button', { type: 'button', className: 'pmb-btn pmb-btn-primary', onClick: close }, '关闭')
      } else if (stage === 'pick') {
        footer = h(React.Fragment, null,
          h('button', { type: 'button', className: 'pmb-btn', disabled: busy, onClick: close }, '取消'),
          h('button', { type: 'button', className: 'pmb-btn pmb-btn-primary', disabled: busy || !choice, onClick: confirm }, busy ? '屏蔽中…' : '确认屏蔽'))
      } else {
        footer = h('button', { type: 'button', className: 'pmb-btn', onClick: close }, stage === 'checking' ? '取消' : '关闭')
      }

      var title = stage === 'done' ? '已屏蔽' : '屏蔽这条对话？'
      var body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: 0 } }, parts)
      var Modal = primitives && primitives.Modal
      if (typeof Modal === 'function') {
        return h(Modal, {
          open: true, onClose: close, title: title, closeLabel: '关闭',
          tone: stage === 'done' || stage === 'error' ? undefined : 'warning',
          footer: footer,
        }, body)
      }
      // 宿主原语不可用时退回一个自带遮罩（没有 primitives 也能用）
      return h('div', { className: 'pmb-mask-fallback', onMouseDown: function (ev) { if (ev.target === ev.currentTarget) close() } },
        h('div', { className: 'pmb-mask-fallback-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'pmb-title' }, title),
          body,
          h('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: '8px' } }, footer)))
    }

    function apply(ctx) {
      if (typeof document !== 'undefined') {
        const style = document.createElement('style')
        style.dataset.dshPuppetMemoryBackup = '1'
        style.textContent = CSS
        document.head.appendChild(style)
        if (typeof ctx.effect === 'function') {
          ctx.effect(() => () => style.remove(), 'dsh-puppet-memory: 面板样式')
        }
      }
      const slots = typeof ctx.get === 'function' ? ctx.get('slots') : ctx.slots
      if (slots === undefined || slots === null) return
      slots.inject('settings.section', () => {
        // 两个独立设置页：一个页面一个 list 条目，互不挤在一起
        // v1.1：四个页面合并成一页（顶部 tab 切换），设置列表里只占一行
        slots.register(
          { name: 'settings.section', id: 'puppet-memory', order: 25, label: '记忆设置' },
          (props) => h(MemorySettingsPanel, props),
        )

        // v0.49.x（2026-11-21 丹阳定）：插件更新并进「记忆设置」的第五个 tab，不再单独占侧栏一行

        // 值班台是同一包里的独立组件（dsh-puppet-memory/duty）。
        // 组件被关掉时 /dsh-puppet-memory-duty 根本不存在，所以先探一次再注册：
        // 探不到就一行都不出现（侧栏行、更多菜单、主面板都不注册）。
        dutyAvailable().then((on) => {
          if (!on) return
          // 侧栏面板行（sidebar.panellist 才进侧栏列表、才有固定状态）
          slots.inject('sidebar.panellist', () => slots.register(
            { name: 'sidebar.panellist', id: 'puppet-duty-board', order: 40, label: '值班台' },
            DutyBoardIcon,
          ))
          // 「更多」菜单里的入口，行样式用宿主原语
          slots.inject('sidebar.panellist.actions', () => slots.register(
            { name: 'sidebar.panellist.actions', id: 'puppet-duty-board.actions', order: 40, label: '值班台' },
            DutyBoardMenuRow,
          ))
          // 面板本体：main 是 keyed slot，key 必须与上面 id 一致
          slots.inject('main', () => slots.register(
            { name: 'main', key: 'puppet-duty-board' },
            DutyBoardPanel,
          ))
        })
      })
      // 2027-01-02：每条用户消息动作栏的「屏蔽」入口（conversation.chat.* 是 session 作用域的宿主槽）
      try {
        slots.inject('conversation.chat.turnTail', () => slots.register(
          { name: 'conversation.chat.turnTail', id: 'puppet-memory-mask-bridge', order: 80, label: '对话屏蔽' },
          MaskBridge,
        ))
        slots.inject('conversation.chat.user-actions', () => slots.register(
          { name: 'conversation.chat.user-actions', id: 'puppet-memory-mask', order: 80, label: '屏蔽' },
          MaskActionButton,
        ))
      } catch (err) { console.error('[dsh-puppet-memory] 对话屏蔽入口注册失败:', err) }
      // 兜底刷新：新回合进来时 turnTail 挂载会触发一次；再加一个低频轮询，界面可见时才对一次节点表
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        if (maskStore.pollTimer) clearInterval(maskStore.pollTimer)
        maskStore.pollTimer = setInterval(function () {
          if (document.visibilityState === 'hidden') return
          if (maskStore.sessionId) maskRefresh(maskStore.sessionId)
        }, 5000)
        if (typeof ctx.effect === 'function') {
          ctx.effect(function () {
            return function () {
              if (maskStore.pollTimer) { clearInterval(maskStore.pollTimer); maskStore.pollTimer = null }
            }
          }, 'dsh-puppet-memory: 对话屏蔽按钮刷新')
        }
      }
      try { if (ctx.locale && typeof ctx.locale.bind === 'function' && ctx.uiConversation) __viewedImagesExtension.apply(ctx) } catch (err) { console.error('[dsh-puppet-memory] viewed-images client 挂载失败:', err) }
    }

    exports.apply = apply
    exports.inject = ['slots', 'locale', 'uiConversation']
    return module.exports
  },
})
