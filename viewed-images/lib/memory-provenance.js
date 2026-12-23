/**
 * Read the image provenance that 木偶记忆 (dsh-puppet-memory) already records.
 *
 * There is no separate image taxonomy in memory. Images carry provenance rows
 * in behavior/sources.jsonl (author, platform, id, url, quote, title, note),
 * joined to assets/index.json by sha256. This module mirrors the same source
 * wording and returns rows keyed by the sha256 used in attachmentIds.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const NO_SOURCE = '无出处（自述）'

export function memoryDir(env = process.env) {
  const home = env && env.DSH_HOME ? env.DSH_HOME : path.join(os.homedir(), '.dsh')
  return path.join(home, 'memory')
}

function cleanQuote(value) {
  const q = String(value || '').trim().toLowerCase()
  return q === 'verbatim' || q === 'paraphrase' ? q : ''
}

function quoteLabel(value) {
  const q = cleanQuote(value)
  return q === 'verbatim' ? '原文' : q === 'paraphrase' ? '转述' : ''
}

function sourceWho(row) {
  const author = String(row && row.author || '').trim()
  const id = String(row && row.id || '').trim()
  if (author && id) return author + '@' + id
  if (author) return author
  if (id) return id
  const url = String(row && row.url || '').trim()
  if (url) return url
  return String(row && (row.title || row.note) || '').trim() || String(row && (row.asset || row.hash) || '').trim()
}

function sourceKindLabel(row) {
  const type = String(row && row.type || '').toLowerCase()
  if (type === 'image') return '图片'
  if (type === 'audio') return '音频'
  if (type === 'text') return '文字'
  if (type === 'page') return '网页'
  return type
}

/** Mirror 木偶记忆's compact source wording (e.g. 〔出处：… · 图片 · 原文〕). */
export function sourceTag(row) {
  const kind = sourceKindLabel(row)
  const q = quoteLabel(row && row.quote)
  const bits = []
  if (kind && kind !== '视频') bits.push(kind)
  if (q) bits.push(q)
  return '〔' + (kind === '视频' ? '▶视频出处' : '出处') + '：' + sourceWho(row) + (bits.length ? ' · ' + bits.join(' · ') : '') + '〕'
}

function parseJsonl(text) {
  const out = []
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip a damaged line, never fail the viewer */ }
  }
  return out
}

/**
 * Return { sha256: [{ tag, author, id, platform, url, quote, title, note, type, date, ts }] }
 * for every image asset with a provenance row. Images absent from memory are not included.
 */
export function readMemoryImageProvenance(root = memoryDir()) {
  let index = {}
  try { index = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'index.json'), 'utf8')).images || {} } catch { return {} }
  let sourceRows = []
  try { sourceRows = parseJsonl(fs.readFileSync(path.join(root, 'behavior', 'sources.jsonl'), 'utf8')) } catch { return {} }

  const shaByAsset = new Map()
  for (const [asset, meta] of Object.entries(index)) {
    if (!meta || meta.type === 'audio') continue
    const sha = String(meta.sha256 || '').toLowerCase()
    if (/^[0-9a-f]{64}$/.test(sha)) shaByAsset.set(asset, sha)
  }
  const byAsset = new Map()
  for (const row of sourceRows) {
    if (!row || !row.asset || !shaByAsset.has(row.asset)) continue
    if (row.type === 'audio' || row.type === 'text') continue
    if (!byAsset.has(row.asset)) byAsset.set(row.asset, [])
    byAsset.get(row.asset).push(row)
  }
  const out = {}
  for (const [asset, sha] of shaByAsset) {
    const rows = byAsset.get(asset) || []
    if (!rows.length) continue
    out[sha] = rows.map(row => {
      const item = { tag: sourceTag(row) }
      for (const f of ['author', 'id', 'platform', 'url', 'quote', 'title', 'note', 'type', 'date', 'ts']) {
        if (row[f] !== undefined && row[f] !== null && row[f] !== '') item[f] = row[f]
      }
      return item
    })
  }
  return out
}
