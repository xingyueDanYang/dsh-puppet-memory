import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceViewedImages,
  emptyViewedImagesState,
  readImageAttachment,
  readImagePath,
  viewedImagesProjection,
  viewedImagesStateSchema,
  viewedImagesViewSchema,
} from '../viewed-images/lib/viewed-images.js'

const image = (overrides = {}) => ({
  attachmentId: 'sha256:image-one',
  mediaType: 'image/png',
  bytes: 1234,
  width: 640,
  height: 480,
  name: 'photo.png',
  ...overrides,
})

const userMessage = (seq, time, content, sourceKind = 'user') => ({
  type: 'user/message',
  seq,
  time,
  data: {
    id: `m-${seq}`,
    role: 'user',
    source: { kind: sourceKind },
    content,
  },
})

const toolCall = (seq, time, name, callId) => ({
  type: 'tool/call',
  seq,
  time,
  data: { turn: 1, step: 1, callId, name, arguments: '{}' },
})

const toolResult = (seq, time, callId, content, options = {}) => ({
  type: 'tool/result',
  seq,
  time,
  data: {
    turn: 1,
    step: 1,
    message: {
      id: `r-${seq}`,
      role: 'tool',
      toolCallId: callId,
      source: { kind: 'tool', callId },
      content,
      isError: options.isError === true,
    },
    ...(options.meta === undefined ? {} : { meta: options.meta }),
  },
})

const ptcDispatch = (seq, time, name, content, options = {}) => ({
  type: 'tool/ptc-dispatch',
  seq,
  time,
  data: {
    rootCallId: 'root',
    parentCallId: 'root',
    subCallId: `sub-${seq}`,
    name,
    arguments: {},
    isError: options.isError === true,
    content,
    ...(options.meta === undefined ? {} : { meta: options.meta }),
  },
})

const readImageResult = (path = 'C:\\pics\\photo.png') => [
  { type: 'text', text: `<path>${path}</path>\n<type>image</type>\n<content>\nimage/png image, 640x480 px, 1234 bytes\n</content>` },
  { type: 'image', attachment: image({ name: 'photo.png' }) },
]

test('init returns a fresh empty state', () => {
  const one = emptyViewedImagesState()
  const two = emptyViewedImagesState()
  assert.deepEqual(one, { entries: [], pendingReads: [] })
  assert.notEqual(one, two)
  assert.notEqual(one.entries, two.entries)
  assert.notEqual(one.pendingReads, two.pendingReads)
})

test('a human user message contributes its image attachments in content order', () => {
  const state = emptyViewedImagesState()
  const event = userMessage(12, 1700000000000, [
    { type: 'text', text: 'look' },
    { type: 'image', attachment: image() },
    { type: 'image', attachment: image({ attachmentId: 'sha256:two', name: 'other.jpg', mediaType: 'image/jpeg' }) },
  ])
  const next = advanceViewedImages(state, event)
  assert.equal(next.entries.length, 2)
  assert.deepEqual(next.pendingReads, [])
  assert.deepEqual(next.entries[0], {
    id: '12:1',
    kind: 'attachment',
    time: 1700000000000,
    seq: 12,
    index: 1,
    attachment: {
      attachmentId: 'sha256:image-one',
      mediaType: 'image/png',
      bytes: 1234,
      width: 640,
      height: 480,
      name: 'photo.png',
    },
  })
  assert.equal(next.entries[1].id, '12:2')
  assert.equal(next.entries[1].kind, 'attachment')
  assert.equal(next.entries[0].path, undefined)
  assert.equal(state.entries.length, 0)
})

test('non-user sources, text-only messages and malformed attachments add nothing', () => {
  const state = emptyViewedImagesState()
  assert.equal(advanceViewedImages(state, userMessage(1, 1, [{ type: 'image', attachment: image() }], 'ptc-mode')), state)
  assert.equal(advanceViewedImages(state, userMessage(1, 1, [{ type: 'image', attachment: image() }], 'agent-message')), state)
  assert.equal(advanceViewedImages(state, userMessage(1, 1, [{ type: 'text', text: 'hi' }])), state)
  assert.equal(advanceViewedImages(state, userMessage(1, 1, [{ type: 'image', attachment: image({ mediaType: 'image/svg+xml' }) }])), state)
  assert.equal(advanceViewedImages(state, userMessage(1, 1, [{ type: 'image', attachment: image({ attachmentId: '' }) }])), state)
  assert.equal(advanceViewedImages(state, { type: 'assistant/message', seq: 1, time: 1, data: {} }), state)
  assert.equal(advanceViewedImages(state, { type: 'step/start', seq: 1, time: 1, data: {} }), state)
})

test('a native read_image call is paired with its successful result by callId', () => {
  let state = emptyViewedImagesState()
  state = advanceViewedImages(state, toolCall(20, 1000, 'bash', 'c0'))
  assert.deepEqual(state.pendingReads, [])
  state = advanceViewedImages(state, toolCall(21, 1001, 'read_image', 'c1'))
  assert.deepEqual(state.pendingReads, ['c1'])
  assert.equal(state.entries.length, 0)
  state = advanceViewedImages(state, toolCall(22, 1002, 'read_image', 'c2'))
  assert.deepEqual(state.pendingReads, ['c1', 'c2'])
  const result = toolResult(23, 1003, 'c1', readImageResult('/tmp/a.png'), { meta: { path: '/tmp/a.png' } })
  state = advanceViewedImages(state, result)
  assert.deepEqual(state.pendingReads, ['c2'])
  assert.equal(state.entries.length, 1)
  assert.equal(state.entries[0].kind, 'read_image')
  assert.equal(state.entries[0].id, '23:1')
  assert.equal(state.entries[0].time, 1003)
  assert.equal(state.entries[0].path, '/tmp/a.png')
  assert.equal(state.entries[0].attachment.attachmentId, 'sha256:image-one')
})

test('results for unknown calls, error results and non-read_image calls do not add images', () => {
  let state = emptyViewedImagesState()
  // A result without a pending read_image call is out of scope.
  assert.equal(advanceViewedImages(state, toolResult(1, 2, 'unknown', readImageResult())), state)
  state = advanceViewedImages(state, toolCall(2, 3, 'read_image', 'c1'))
  // Error: pending is consumed, no entry is added.
  state = advanceViewedImages(state, toolResult(3, 4, 'c1', [{ type: 'text', text: 'failed' }], { isError: true }))
  assert.deepEqual(state.pendingReads, [])
  assert.equal(state.entries.length, 0)

  state = advanceViewedImages(state, toolCall(4, 5, 'read_image', 'c2'))
  // Success with no image block: pending consumed, no entry.
  const before = state
  state = advanceViewedImages(state, toolResult(5, 6, 'c2', [{ type: 'text', text: 'no image' }]))
  assert.deepEqual(state.pendingReads, [])
  assert.equal(state.entries, before.entries)
  assert.equal(state.entries.length, 0)

  // A non-read_image tool that emits an image is out of scope.
  state = advanceViewedImages(state, toolCall(6, 7, 'bili_frames', 'c3'))
  assert.equal(advanceViewedImages(state, toolResult(7, 8, 'c3', readImageResult())), state)
})

test('a PTC nested read_image dispatch contributes its image without native pending state', () => {
  let state = emptyViewedImagesState()
  const event = ptcDispatch(40, 2000, 'read_image', readImageResult('/e/pics/x.png'), { meta: { path: '/e/pics/x.png' } })
  state = advanceViewedImages(state, event)
  assert.equal(state.entries.length, 1)
  assert.equal(state.entries[0].kind, 'read_image')
  assert.equal(state.entries[0].path, '/e/pics/x.png')
  assert.equal(state.entries[0].id, '40:1')
  assert.deepEqual(state.pendingReads, [])
  assert.deepEqual(state.entries[0].attachment.name, 'photo.png')

  assert.equal(advanceViewedImages(state, ptcDispatch(41, 2001, 'read_image', readImageResult(), { isError: true })), state)
  assert.equal(advanceViewedImages(state, ptcDispatch(42, 2002, 'bash', readImageResult())), state)
})

test('path falls back to the <path> envelope when presentation meta is absent', () => {
  let state = emptyViewedImagesState()
  state = advanceViewedImages(state, toolCall(5, 1, 'read_image', 'c1'))
  state = advanceViewedImages(state, toolResult(6, 2, 'c1', readImageResult('D:\\photos\\fallback name.png')))
  assert.equal(state.entries[0].path, 'D:\\photos\\fallback name.png')
  assert.equal(readImagePath({ meta: { path: '  ' }, content: [{ type: 'text', text: '<path>/a/b.png</path>' }] }), '/a/b.png')
  assert.equal(readImagePath({}, [{ type: 'text', text: 'no envelope' }]), undefined)
})

test('turn end drops pending calls so abandoned read_image calls cannot grow forever', () => {
  let state = emptyViewedImagesState()
  state = advanceViewedImages(state, toolCall(1, 1, 'read_image', 'c1'))
  const cleared = advanceViewedImages(state, { type: 'turn/end', seq: 2, time: 2, data: { turn: 1, reason: 'cancelled' } })
  assert.deepEqual(cleared.pendingReads, [])
  assert.equal(cleared.entries, state.entries)
  const again = advanceViewedImages(cleared, { type: 'turn/end', seq: 3, time: 3, data: { turn: 2, reason: 'completed' } })
  assert.equal(again, cleared)
})

test('the projection exposes the entries array through a validated, non-summary wire view', () => {
  const initial = viewedImagesProjection.init()
  assert.equal(viewedImagesProjection.key, 'view176b31a0ViewedImages')
  assert.equal(viewedImagesProjection.stateVersion, 1)
  assert.equal(viewedImagesProjection.wire.summary, false)
  assert.equal(viewedImagesProjection.wire.view(initial), initial.entries)
  const state = advanceViewedImages(initial, userMessage(1, 1, [{ type: 'image', attachment: image() }]))
  assert.equal(viewedImagesProjection.wire.view(state), state.entries)
  assert.equal(viewedImagesViewSchema.parse(state.entries), state.entries)
})

test('the host entry awaits registration on the sessionProjections service', async () => {
  const host = await import('../viewed-images/index.js')
  assert.deepEqual(Array.from(host.inject), ['sessionProjections'])
  assert.equal(host.name, 'viewed-images')
  assert.equal(typeof host.apply, 'function')
  let registered
  const ctx = {
    sessionProjections: {
      register(definition) {
        registered = definition
        return Promise.resolve()
      },
    },
  }
  await host.apply(ctx)
  assert.equal(registered, viewedImagesProjection)
})

test('state and view schemas reject malformed persisted values', () => {
  assert.equal(viewedImagesStateSchema.parse(emptyViewedImagesState()).entries.length, 0)
  assert.throws(() => viewedImagesStateSchema.parse(null))
  assert.throws(() => viewedImagesStateSchema.parse({ entries: [], pendingReads: [1] }))
  assert.throws(() => viewedImagesViewSchema.parse([{ id: '1:0', kind: 'other' }]))
  assert.throws(() => viewedImagesViewSchema.parse('not-an-array'))
  assert.equal(readImageAttachment(image()).name, 'photo.png')
  assert.equal(readImageAttachment(image({ bytes: -1 })), undefined)
  assert.equal(readImageAttachment(image({ originalDimensions: { width: 0, height: 1 } })), undefined)
})
