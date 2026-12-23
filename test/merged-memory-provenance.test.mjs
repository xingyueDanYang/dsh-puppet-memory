import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { sourceTag, readMemoryImageProvenance, memoryDir } from '../viewed-images/lib/memory-provenance.js'
import { createProvenanceHandler, VIEWED_IMAGES_PROVENANCE_API } from '../viewed-images/lib/provenance-api.js'

const A = 'a'.repeat(64)
const B = 'b'.repeat(64)
const AUDIO = 'c'.repeat(64)

function makeMemory() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'viewed-images-prov-'))
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true })
  fs.mkdirSync(path.join(root, 'behavior'), { recursive: true })
  fs.writeFileSync(path.join(root, 'assets', 'index.json'), JSON.stringify({ images: {
    'a.png': { sha256: A, name: 'a.png' },
    'b.png': { sha256: B, name: 'b.png' },
    'a.mp3': { sha256: AUDIO, name: 'a.mp3', type: 'audio' },
  } }))
  const rows = [
    { kind: 'source', asset: 'a.png', author: '丹阳', id: '1', platform: 'bilibili', url: 'https://example.test/a', quote: 'verbatim', type: 'image', note: '原帖' },
    { kind: 'source', asset: 'b.png', author: '无出处（自述）', type: 'image', note: '历史迁移，未登记出处' },
    { kind: 'source', asset: 'a.mp3', author: '某音频作者', type: 'audio' },
  ]
  fs.writeFileSync(path.join(root, 'behavior', 'sources.jsonl'), rows.map(x => JSON.stringify(x)).join('\n') + '\n')
  return root
}

test('sourceTag mirrors 木偶记忆 wording for authored and no-source image rows', () => {
  assert.equal(sourceTag({ author: '丹阳', id: '1', quote: 'verbatim', type: 'image' }), '〔出处：丹阳@1 · 图片 · 原文〕')
  assert.equal(sourceTag({ author: '无出处（自述）', type: 'image' }), '〔出处：无出处（自述） · 图片〕')
  assert.equal(sourceTag({ author: 'PDXen', platform: 'pixiv', quote: 'paraphrase', type: 'image' }), '〔出处：PDXen · 图片 · 转述〕')
})

test('provenance is keyed by the memory image sha256 and joins the existing sources.jsonl rows', () => {
  const root = makeMemory()
  const p = readMemoryImageProvenance(root)
  assert.deepEqual(Object.keys(p).sort(), [A, B].sort())
  assert.equal(p[A][0].tag, '〔出处：丹阳@1 · 图片 · 原文〕')
  assert.equal(p[A][0].author, '丹阳')
  assert.equal(p[A][0].note, '原帖')
  assert.equal(p[B][0].tag, '〔出处：无出处（自述） · 图片〕')
  assert.equal(p[AUDIO], undefined)
})

test('missing memory files read as an empty provenance map, not an error', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'viewed-images-prov-empty-'))
  assert.deepEqual(readMemoryImageProvenance(empty), {})
})

test('real memory has image provenance records keyed by 64-hex sha256', () => {
  const p = readMemoryImageProvenance(memoryDir())
  const keys = Object.keys(p)
  assert.ok(keys.length > 0)
  assert.ok(keys.every(k => /^[0-9a-f]{64}$/.test(k)))
  assert.ok(p[keys[0]][0].tag.includes('出处：'))
})

test('provenance API is read-only GET over loopback', async () => {
  const root = makeMemory()
  const server = http.createServer(createProvenanceHandler({ memoryDir: root }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + VIEWED_IMAGES_PROVENANCE_API
  try {
    let r = await fetch(base)
    assert.equal(r.status, 200)
    const body = await r.json()
    assert.equal(body.ok, true)
    assert.equal(body.provenance[A][0].tag, '〔出处：丹阳@1 · 图片 · 原文〕')
    r = await fetch(base, { method: 'POST' })
    assert.equal(r.status, 405)
  } finally { await new Promise(resolve => server.close(resolve)) }
})
