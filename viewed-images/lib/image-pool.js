/**
 * Temporary image pool limits for the Viewed images bundle.
 *
 * DSH's attachment store is append-only by design. The owner asked for a
 * small, explicit policy for the *temporary* pool only: keep at most 5000
 * image objects and at most 2 GiB, and evict the oldest objects when either
 * limit is exceeded. Memory assets (`~/.dsh/memory/assets`) are a different
 * store and are never counted or touched here.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const TEMP_IMAGE_LIMITS = Object.freeze({
  maxImages: 5000,
  maxBytes: 2 * 1024 * 1024 * 1024,
})

/** Default DSH attachment object directory. DSH_HOME is honoured for ports/tests. */
export function attachmentsObjectsDir(env = process.env) {
  const home = env && env.DSH_HOME ? env.DSH_HOME : path.join(os.homedir(), '.dsh')
  return path.join(home, 'attachments', 'v1', 'objects')
}

function imageHeader(buffer) {
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true
  if (buffer.length >= 6 && buffer.subarray(0, 6).toString('ascii') === 'GIF87a') return true
  if (buffer.length >= 6 && buffer.subarray(0, 6).toString('ascii') === 'GIF89a') return true
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return true
  return false
}

function isImageFile(file) {
  try {
    const fd = fs.openSync(file, 'r')
    try {
      const buf = Buffer.alloc(12)
      const n = fs.readSync(fd, buf, 0, buf.length, 0)
      return imageHeader(buf.subarray(0, n))
    } finally { fs.closeSync(fd) }
  } catch { return false }
}

/**
 * Enumerate canonical, regular image objects under a DSH attachment objects dir.
 * Layout is `<two hex>/<64 hex>`; unknown files and links are left alone.
 */
export function scanTempImagePool(objectsDir = attachmentsObjectsDir()) {
  const files = []
  let entries
  try { entries = fs.readdirSync(objectsDir, { withFileTypes: true }) } catch { entries = [] }
  for (const shard of entries) {
    if (!shard.isDirectory() || !/^[0-9a-f]{2}$/.test(shard.name)) continue
    const shardDir = path.join(objectsDir, shard.name)
    let children = []
    try { children = fs.readdirSync(shardDir, { withFileTypes: true }) } catch { continue }
    for (const child of children) {
      if (!child.isFile() || !/^[0-9a-f]{64}$/.test(child.name)) continue
      const filePath = path.join(shardDir, child.name)
      try {
        const st = fs.statSync(filePath)
        if (!st.isFile()) continue
        if (!isImageFile(filePath)) continue
        files.push({ path: filePath, size: st.size, mtimeMs: st.mtimeMs })
      } catch { /* object disappeared concurrently */ }
    }
  }
  files.sort((a, b) => a.mtimeMs - b.mtimeMs || a.path.localeCompare(b.path))
  let bytes = 0
  for (const f of files) bytes += f.size
  return {
    dir: objectsDir,
    files,
    count: files.length,
    bytes,
    oldestAt: files.length ? files[0].mtimeMs : null,
    newestAt: files.length ? files[files.length - 1].mtimeMs : null,
  }
}

/**
 * Enforce both limits (whichever is reached first). Oldest objects by mtime
 * go first until the pool is back inside both limits. A dryRun only reports
 * the plan and never unlinks anything.
 */
export function trimTempImagePool(options = {}) {
  const objectsDir = options.objectsDir || attachmentsObjectsDir()
  const maxImages = options.maxImages ?? TEMP_IMAGE_LIMITS.maxImages
  const maxBytes = options.maxBytes ?? TEMP_IMAGE_LIMITS.maxBytes
  const dryRun = options.dryRun === true
  const before = scanTempImagePool(objectsDir)
  let count = before.count
  let bytes = before.bytes
  const removed = []
  for (const f of before.files) {
    if (count <= maxImages && bytes <= maxBytes) break
    if (!dryRun) {
      try { fs.unlinkSync(f.path) } catch (err) { continue }
    }
    count -= 1
    bytes -= f.size
    removed.push({ path: f.path, size: f.size, mtimeMs: f.mtimeMs })
  }
  return {
    ok: true,
    dryRun,
    before: { count: before.count, bytes: before.bytes },
    after: { count, bytes },
    removed: removed.length,
    removedBytes: removed.reduce((n, f) => n + f.size, 0),
    oldestRemovedAt: removed.length ? removed[0].mtimeMs : null,
    newestRemovedAt: removed.length ? removed[removed.length - 1].mtimeMs : null,
  }
}

/** One-line summary for command-line checks and logs. */
export function tempImagePoolSummary() {
  const s = scanTempImagePool()
  return { count: s.count, bytes: s.bytes, maxImages: TEMP_IMAGE_LIMITS.maxImages, maxBytes: TEMP_IMAGE_LIMITS.maxBytes, dir: s.dir }
}
