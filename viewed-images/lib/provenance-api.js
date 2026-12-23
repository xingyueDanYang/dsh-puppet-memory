/**
 * Read-only loopback endpoint for the 图片 tab: provenance rows from 木偶记忆 + the
 * old image assets (assets/index.json) and their bytes. All data comes from the
 * existing memory store; no new registry or manual flag is required.
 */
import fs from 'node:fs'
import path from 'node:path'
import { memoryDir, readMemoryImageProvenance } from './memory-provenance.js'

export const VIEWED_IMAGES_PROVENANCE_API = '/dsh-viewed-images-api'

const MEMORY_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp'])
const MEMORY_IMAGE_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.bmp': 'image/bmp' }

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function isLoopbackRequest(req) {
  const host = String(req.headers.host || '')
  let hostname = host
  try { hostname = new URL('http://' + host).hostname.toLowerCase() } catch {}
  if (hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '::1' && hostname !== '[::1]') return false
  const origin = req.headers.origin
  if (origin !== undefined) {
    try { if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) return false } catch { return false }
  }
  return true
}

/** Enumerate the image files that 木偶记忆 already saves under assets/ (newest first). */
export function readMemoryImages(root = memoryDir()) {
  const assets = path.join(root, 'assets')
  let index = null
  try { index = JSON.parse(fs.readFileSync(path.join(assets, 'index.json'), 'utf8')) } catch { return [] }
  if (!index || !index.images || typeof index.images !== 'object') return []
  const out = []
  for (const [file, meta] of Object.entries(index.images)) {
    if (!meta || typeof meta !== 'object') continue
    const ext = path.extname(file).toLowerCase()
    if (meta.type === 'audio' || !MEMORY_IMAGE_EXTS.has(ext)) continue
    if (path.basename(file) !== file) continue
    const sha = String(meta.sha256 || '').toLowerCase()
    if (!/^[0-9a-f]{64}$/.test(sha)) continue
    let st
    try { st = fs.statSync(path.join(assets, file)); if (!st.isFile()) continue } catch { continue }
    const addedMs = Date.parse(meta.addedAt)
    out.push({
      id: sha, sha256: sha, file, name: String(meta.name || file),
      bytes: Number(meta.bytes) || st.size,
      addedAt: Number.isFinite(addedMs) ? new Date(addedMs).toISOString() : new Date(st.mtimeMs).toISOString(),
      time: Number.isFinite(addedMs) ? addedMs : st.mtimeMs,
    })
  }
  out.sort((a, b) => (b.time - a.time) || a.name.localeCompare(b.name))
  return out
}

export function createProvenanceHandler(options = {}) {
  const memoryRoot = () => options.memoryDir || memoryDir()
  return async function provenanceHandler(req, res) {
    try {
      if (!isLoopbackRequest(req)) return sendJson(res, 403, { ok: false, error: 'loopback only' })
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (url.pathname !== VIEWED_IMAGES_PROVENANCE_API) return sendJson(res, 404, { ok: false, error: 'not found' })
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
      const imageSha = url.searchParams.get('image')
      if (imageSha !== null) {
        const sha = String(imageSha).toLowerCase()
        if (!/^[0-9a-f]{64}$/.test(sha)) return sendJson(res, 400, { ok: false, error: 'bad image sha256' })
        const assets = path.join(memoryRoot(), 'assets')
        const item = readMemoryImages(memoryRoot()).find((x) => x.sha256 === sha)
        if (!item) return sendJson(res, 404, { ok: false, error: 'image not found' })
        const file = path.resolve(assets, item.file)
        if (!file.startsWith(path.resolve(assets) + path.sep)) return sendJson(res, 400, { ok: false, error: 'bad asset path' })
        let data
        try { data = fs.readFileSync(file) } catch { return sendJson(res, 404, { ok: false, error: 'image not readable' }) }
        const mime = MEMORY_IMAGE_MIME[path.extname(item.file).toLowerCase()] || 'application/octet-stream'
        res.writeHead(200, { 'Content-Type': mime, 'Content-Length': data.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
        res.end(data)
        return
      }
      return sendJson(res, 200, { ok: true, provenance: readMemoryImageProvenance(memoryRoot()), memoryImages: readMemoryImages(memoryRoot()) })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err && err.message ? err.message : String(err) })
    }
  }
}

export function mountProvenanceApi(ctx) {
  const handler = createProvenanceHandler()
  const attach = (service) => {
    try {
      const dispose = service.register({ kind: 'exact', path: VIEWED_IMAGES_PROVENANCE_API, handler })
      return typeof dispose === 'function' ? dispose : () => {}
    } catch (err) {
      try { console.warn('[viewed-images] provenance API registration failed:', err && err.message ? err.message : err) } catch {}
      return () => {}
    }
  }
  let service = null
  try { service = ctx.webServer } catch {}
  if (!service && typeof ctx.get === 'function') { try { service = ctx.get('webServer') } catch {} }
  if (service && typeof service.register === 'function') {
    if (typeof ctx.effect === 'function') ctx.effect(() => attach(service), 'viewed-images: provenance API')
    else attach(service)
    return
  }
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['webServer'], (sub) => {
        const svc = sub && (sub.webServer || (typeof sub.get === 'function' ? sub.get('webServer') : null))
        if (!svc || typeof svc.register !== 'function') return
        if (typeof sub.effect === 'function') sub.effect(() => attach(svc), 'viewed-images: provenance API')
        else attach(svc)
      })
    } catch (err) {
      try { console.warn('[viewed-images] provenance API mount failed:', err && err.message ? err.message : err) } catch {}
    }
  }
}
