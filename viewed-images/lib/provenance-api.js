/**
 * Read-only loopback endpoint: the Viewed images tab fetches image provenance
 * (the same 木偶记忆 records: author/platform/url/quote) for its cards.
 */
import { readMemoryImageProvenance } from './memory-provenance.js'

export const VIEWED_IMAGES_PROVENANCE_API = '/dsh-viewed-images-api'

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

export function createProvenanceHandler(options = {}) {
  return async function provenanceHandler(req, res) {
    try {
      if (!isLoopbackRequest(req)) return sendJson(res, 403, { ok: false, error: 'loopback only' })
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (url.pathname !== VIEWED_IMAGES_PROVENANCE_API) return sendJson(res, 404, { ok: false, error: 'not found' })
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, error: 'method not allowed' })
      return sendJson(res, 200, { ok: true, provenance: readMemoryImageProvenance(options.memoryDir) })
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
