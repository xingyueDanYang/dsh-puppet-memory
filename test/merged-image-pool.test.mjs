import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { attachmentsObjectsDir, scanTempImagePool, trimTempImagePool, TEMP_IMAGE_LIMITS } from '../viewed-images/lib/image-pool.js'

function makePool() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'viewed-images-pool-'))
  const objects = path.join(root, 'attachments', 'v1', 'objects')
  fs.mkdirSync(objects, { recursive: true })
  return { root, objects }
}

function addImage(objects, hex, size = 40, mtimeSeconds = 1) {
  const dir = path.join(objects, hex.slice(0, 2))
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, hex)
  const buf = Buffer.alloc(size, 7)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf)
  fs.writeFileSync(file, buf)
  fs.utimesSync(file, new Date(mtimeSeconds * 1000), new Date(mtimeSeconds * 1000))
  return file
}

const hex = (n) => n.toString(16).padStart(64, '0')

test('defaults are exactly the approved 5000 images / 2 GiB', () => {
  assert.equal(TEMP_IMAGE_LIMITS.maxImages, 5000)
  assert.equal(TEMP_IMAGE_LIMITS.maxBytes, 2 * 1024 * 1024 * 1024)
})

test('DSH_HOME determines the scanned attachment object directory', () => {
  assert.equal(attachmentsObjectsDir({ DSH_HOME: 'C:/tmp/dsh' }), path.join('C:/tmp/dsh', 'attachments', 'v1', 'objects'))
})

test('scan counts only canonical image objects and reports total bytes', () => {
  const { objects } = makePool()
  addImage(objects, hex(1), 40, 10)
  addImage(objects, hex(2), 50, 20)
  // Unknown extra files are not part of the image pool and are never deleted.
  fs.mkdirSync(path.join(objects, '00'), { recursive: true })
  fs.writeFileSync(path.join(objects, '00', 'not-a-sha.txt'), 'x')
  fs.writeFileSync(path.join(objects, '00', hex(3)), 'not an image')
  const s = scanTempImagePool(objects)
  assert.equal(s.count, 2)
  assert.equal(s.bytes, 90)
  assert.equal(s.files[0].mtimeMs, 10000)
})

test('under both limits (current pool state) leaves every file untouched', () => {
  const { objects } = makePool()
  addImage(objects, hex(1), 40, 10)
  addImage(objects, hex(2), 50, 20)
  const r = trimTempImagePool({ objectsDir: objects, maxImages: 5, maxBytes: 10000 })
  assert.deepEqual(r.before, { count: 2, bytes: 90 })
  assert.deepEqual(r.after, { count: 2, bytes: 90 })
  assert.equal(r.removed, 0)
  assert.equal(scanTempImagePool(objects).count, 2)
})

test('image-count cap deletes the oldest images first until count is inside the limit', () => {
  const { objects } = makePool()
  for (let i = 1; i <= 5; i += 1) addImage(objects, hex(i), 40, i)
  const r = trimTempImagePool({ objectsDir: objects, maxImages: 3, maxBytes: 1_000_000 })
  assert.equal(r.before.count, 5)
  assert.equal(r.after.count, 3)
  assert.equal(r.removed, 2)
  assert.equal(scanTempImagePool(objects).files[0].mtimeMs, 3000)
  assert.ok(r.removedBytes > 0)
})

test('byte cap deletes oldest images until total is at or below the byte limit', () => {
  const { objects } = makePool()
  for (let i = 1; i <= 4; i += 1) addImage(objects, hex(i), 100, i)
  const r = trimTempImagePool({ objectsDir: objects, maxImages: 99, maxBytes: 250 })
  assert.equal(r.after.count, 2)
  assert.equal(r.after.bytes, 200)
  assert.equal(r.removed, 2)
})

test('dryRun reports the same plan but changes nothing', () => {
  const { objects } = makePool()
  for (let i = 1; i <= 4; i += 1) addImage(objects, hex(i), 40, i)
  const before = fs.readdirSync(objects, { recursive: true }).sort()
  const r = trimTempImagePool({ objectsDir: objects, maxImages: 2, maxBytes: 1_000_000, dryRun: true })
  assert.equal(r.removed, 2)
  assert.equal(r.after.count, 2)
  assert.deepEqual(fs.readdirSync(objects, { recursive: true }).sort(), before)
})

test('a trim limits only the passed pool directory, never a sibling memory assets tree', () => {
  const { root, objects } = makePool()
  for (let i = 1; i <= 3; i += 1) addImage(objects, hex(i), 100, i)
  const mem = path.join(root, 'memory', 'assets')
  fs.mkdirSync(mem, { recursive: true })
  const kept = path.join(mem, 'important.png')
  fs.writeFileSync(kept, Buffer.from('important'))
  trimTempImagePool({ objectsDir: objects, maxImages: 1, maxBytes: 1_000_000 })
  assert.equal(scanTempImagePool(objects).count, 1)
  assert.equal(fs.readFileSync(kept, 'utf8'), 'important')
})

test('a normal-sized pool is inside both approved limits', () => {
  const { objects } = makePool()
  for (let i = 1; i <= 3; i += 1) addImage(objects, hex(i), 40, i)
  const s = scanTempImagePool(objects)
  assert.ok(s.count > 0 && s.count <= TEMP_IMAGE_LIMITS.maxImages, `count ${s.count}`)
  assert.ok(s.bytes <= TEMP_IMAGE_LIMITS.maxBytes, `bytes ${s.bytes}`)
})
