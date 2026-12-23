/**
 * Host half of the "Viewed images" bundle.
 *
 * Registers one read-only session projection that folds the images the model
 * actually saw: image attachments in user messages and images returned by
 * successful `read_image` calls (native or through the PTC dispatch log).
 * It also enforces the owner-approved temporary image pool limits (5000 images / 2 GiB,
 * oldest first) and exposes a read-only loopback API that mirrors 木偶记忆's image provenance records.
 */
import { viewedImagesProjection } from './lib/viewed-images.js'
import { trimTempImagePool } from './lib/image-pool.js'
import { mountProvenanceApi } from './lib/provenance-api.js'

/** Cordis plugin name. */
export const name = 'viewed-images'

/** The session projection registry is the only Host service this bundle needs. */
export const inject = ['sessionProjections']

/** How often the cheap directory scan is allowed to run. */
const TRIM_CHECK_INTERVAL_MS = 5 * 60 * 1000
let lastTrimAt = 0

/** Enforce the approved temporary-pool limits: 5000 images and 2 GiB, oldest first. */
function maybeTrimImages() {
  const now = Date.now()
  if (now - lastTrimAt < TRIM_CHECK_INTERVAL_MS) return
  lastTrimAt = now
  try {
    trimTempImagePool()
  } catch (err) {
    try { console.warn('[viewed-images] temporary image pool trim failed:', err && err.message ? err.message : err) } catch {}
  }
}

/**
 * Register the `view176b31a0ViewedImages` projection unit.
 * The registration lives on this plugin's fiber, so unloading the bundle
 * removes the projection together with its values.
 * @param ctx - Host plugin context.
 * @returns when the projection registration is ready.
 */
export async function apply(ctx) {
  await ctx.sessionProjections.register(viewedImagesProjection)
  mountProvenanceApi(ctx)
  maybeTrimImages()
  if (typeof ctx.on === 'function') {
    ctx.on('agent/pre-step', async (_event, next) => {
      if (typeof next === 'function') {
        const decision = await next()
        maybeTrimImages()
        return decision
      }
      maybeTrimImages()
    })
  }
}