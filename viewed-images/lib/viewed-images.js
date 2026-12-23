/**
 * Pure fold and schemas for the `view176b31a0ViewedImages` session projection.
 *
 * The fold is deliberately narrow:
 *   - a `user/message` whose source is the human user (`source.kind === 'user'`)
 *     contributes its image blocks;
 *   - a successful `read_image` tool result contributes its image blocks. A
 *     native dispatch pairs `tool/call` with `tool/result` by `callId`; a PTC
 *     sub-dispatch arrives complete as one `tool/ptc-dispatch` event.
 *
 * Images returned by other tools, images in synthetic PTC context messages,
 * draft/unsubmitted attachments and other Sessions' logs are not part of this
 * projection. The state is plain JSON so the projection cache can checkpoint it.
 *
 * @module @dsh-local/view-176b31a0-c2e8-4bd1-9834-6e55f0ffa642/lib/viewed-images
 */

/** Projection key shared with the Client half (which reads `useProjection(KEY)`). */
export const VIEWED_IMAGES_PROJECTION_KEY = 'view176b31a0ViewedImages'

/** Bump when the fold state shape or fold semantics change. */
export const VIEWED_IMAGES_STATE_VERSION = 1

/** Media types an `ImageAttachmentRef` can carry in this deployment. */
const IMAGE_MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

/** @param {unknown} value */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param {unknown} value */
function isNonNegativeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

/** @param {unknown} value */
function isPositiveInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/**
 * Validate and copy the display-relevant fields of an ImageAttachmentRef.
 * Returns undefined for anything that is not a usable durable image reference.
 * @param {unknown} value
 * @returns {{ attachmentId: string, mediaType: string, bytes: number, width: number, height: number, name?: string, originalDimensions?: { width: number, height: number } } | undefined}
 */
export function readImageAttachment(value) {
  if (!isRecord(value)) return undefined
  const { attachmentId, mediaType, bytes, width, height, name, originalDimensions } = value
  if (typeof attachmentId !== 'string' || attachmentId.length === 0) return undefined
  if (typeof mediaType !== 'string' || !IMAGE_MEDIA_TYPES.has(mediaType)) return undefined
  if (!isNonNegativeInteger(bytes)) return undefined
  if (!isPositiveInteger(width) || !isPositiveInteger(height)) return undefined
  if (name !== undefined && typeof name !== 'string') return undefined
  let original
  if (originalDimensions !== undefined) {
    if (!isRecord(originalDimensions)) return undefined
    if (!isPositiveInteger(originalDimensions.width) || !isPositiveInteger(originalDimensions.height)) return undefined
    original = { width: originalDimensions.width, height: originalDimensions.height }
  }
  const attachment = { attachmentId, mediaType, bytes, width, height }
  if (name !== undefined) attachment.name = name
  if (original !== undefined) attachment.originalDimensions = original
  return attachment
}

/**
 * Resolve the path a read_image result names. The tool's presentation `meta`
 * is preferred; the model-facing `<path>` envelope is a fallback for records
 * written without presentation meta.
 * @param {unknown} data - `tool/result` data or `tool/ptc-dispatch` data.
 * @param {unknown} [fallbackContent] - content to inspect when `data.content` is absent (e.g. `tool/result.message.content`).
 * @returns {string | undefined}
 */
export function readImagePath(data, fallbackContent) {
  if (isRecord(data) && isRecord(data.meta)) {
    const path = data.meta.path
    if (typeof path === 'string' && path.trim() !== '') return path
  }
  const content = isRecord(data) && Array.isArray(data.content)
    ? data.content
    : Array.isArray(fallbackContent) ? fallbackContent : undefined
  if (content === undefined) return undefined
  for (const block of content) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    const match = /<path>([\s\S]*?)<\/path>/.exec(block.text)
    if (match !== null && match[1].trim() !== '') return match[1].trim()
  }
  return undefined
}

/**
 * Build one viewed-image record from an image block.
 * @param {{ seq: number, time: number }} event
 * @param {'attachment' | 'read_image'} kind
 * @param {unknown} attachment
 * @param {number} blockIndex - index of the block within its event content; gives the record a stable id.
 * @param {string | undefined} path
 */
function makeEntry(event, kind, attachment, blockIndex, path) {
  const clean = readImageAttachment(attachment)
  if (clean === undefined) return undefined
  if (!isNonNegativeInteger(event.seq)) return undefined
  if (typeof event.time !== 'number' || !Number.isFinite(event.time)) return undefined
  const entry = {
    id: `${event.seq}:${blockIndex}`,
    kind,
    time: event.time,
    seq: event.seq,
    index: blockIndex,
    attachment: clean,
  }
  if (typeof path === 'string' && path.length > 0) entry.path = path
  return entry
}

/**
 * Collect image blocks from one content array.
 * @param {{ seq: number, time: number }} event
 * @param {unknown} content
 * @param {'attachment' | 'read_image'} kind
 * @param {string | undefined} path
 */
function entriesFromContent(event, content, kind, path) {
  if (!Array.isArray(content)) return []
  const entries = []
  for (let blockIndex = 0; blockIndex < content.length; blockIndex += 1) {
    const block = content[blockIndex]
    if (!isRecord(block) || block.type !== 'image') continue
    const entry = makeEntry(event, kind, block.attachment, blockIndex, path)
    if (entry !== undefined) entries.push(entry)
  }
  return entries
}

/** @returns {{ entries: unknown[], pendingReads: string[] }} */
export function emptyViewedImagesState() {
  return { entries: [], pendingReads: [] }
}

/**
 * Pure projection transition. Every event that does not change the derived
 * image history or the pending native read_image calls returns the same state
 * reference, which is what lets the projection framework suppress publication.
 * @param {{ entries: any[], pendingReads: string[] }} state
 * @param {{ type: string, seq: number, time: number, data: any }} event
 */
export function advanceViewedImages(state, event) {
  if (!isRecord(event)) return state
  switch (event.type) {
    case 'user/message': {
      const message = event.data
      if (!isRecord(message) || !isRecord(message.source) || message.source.kind !== 'user') return state
      const added = entriesFromContent(event, message.content, 'attachment', undefined)
      if (added.length === 0) return state
      return { ...state, entries: state.entries.concat(added) }
    }
    case 'tool/call': {
      const call = event.data
      if (!isRecord(call) || call.name !== 'read_image') return state
      if (typeof call.callId !== 'string' || call.callId.length === 0) return state
      if (state.pendingReads.includes(call.callId)) return state
      return { ...state, pendingReads: state.pendingReads.concat(call.callId) }
    }
    case 'tool/result': {
      const result = event.data
      const message = isRecord(result) ? result.message : undefined
      if (!isRecord(message)) return state
      const callId = isRecord(message.source) ? message.source.callId : undefined
      if (typeof callId !== 'string' || callId.length === 0) return state
      const pendingIndex = state.pendingReads.indexOf(callId)
      if (pendingIndex < 0) return state
      const pendingReads = state.pendingReads.slice()
      pendingReads.splice(pendingIndex, 1)
      if (message.isError === true) return { ...state, pendingReads }
      const path = readImagePath({ meta: result.meta }, message.content)
      const added = entriesFromContent(event, message.content, 'read_image', path)
      if (added.length === 0) return { ...state, pendingReads }
      return { ...state, pendingReads, entries: state.entries.concat(added) }
    }
    case 'tool/ptc-dispatch': {
      const dispatch = event.data
      if (!isRecord(dispatch) || dispatch.name !== 'read_image' || dispatch.isError === true) return state
      const path = readImagePath(dispatch, dispatch.content)
      const added = entriesFromContent(event, dispatch.content, 'read_image', path)
      if (added.length === 0) return state
      return { ...state, entries: state.entries.concat(added) }
    }
    case 'turn/end':
      // A call that never produced a result (cancelled/failed turn) must not
      // keep pending ids around forever.
      return state.pendingReads.length === 0 ? state : { ...state, pendingReads: [] }
    default:
      return state
  }
}

/** Throw when a persisted entry does not have the shape this unit writes. */
function assertEntry(entry) {
  if (!isRecord(entry)) throw new Error('viewedImages: entry is not an object')
  if (typeof entry.id !== 'string' || entry.id.length === 0) throw new Error('viewedImages: entry.id is invalid')
  if (entry.kind !== 'attachment' && entry.kind !== 'read_image') throw new Error('viewedImages: entry.kind is invalid')
  if (typeof entry.time !== 'number' || !Number.isFinite(entry.time)) throw new Error('viewedImages: entry.time is invalid')
  if (!isNonNegativeInteger(entry.seq)) throw new Error('viewedImages: entry.seq is invalid')
  if (!isNonNegativeInteger(entry.index)) throw new Error('viewedImages: entry.index is invalid')
  if (readImageAttachment(entry.attachment) === undefined) throw new Error('viewedImages: entry.attachment is invalid')
  if (entry.path !== undefined && typeof entry.path !== 'string') throw new Error('viewedImages: entry.path is invalid')
}

/**
 * Minimal structural schema object for the persisted projection state.
 * The projection registry only calls `parse`; no external runtime is needed.
 */
export const viewedImagesStateSchema = {
  parse(value) {
    if (!isRecord(value)) throw new Error('viewedImages: state is not an object')
    if (!Array.isArray(value.entries)) throw new Error('viewedImages: state.entries is not an array')
    if (!Array.isArray(value.pendingReads)) throw new Error('viewedImages: state.pendingReads is not an array')
    for (const entry of value.entries) assertEntry(entry)
    for (const callId of value.pendingReads) {
      if (typeof callId !== 'string' || callId.length === 0) throw new Error('viewedImages: state.pendingReads is invalid')
    }
    return value
  },
}

/**
 * Minimal structural schema object for the wire view (the entry list).
 * The projection registry only calls `parse`.
 */
export const viewedImagesViewSchema = {
  parse(value) {
    if (!Array.isArray(value)) throw new Error('viewedImages: view is not an array')
    for (const entry of value) assertEntry(entry)
    return value
  },
}

/**
 * The session projection unit registered on `ctx.sessionProjections`.
 * `wire.view` returns the state's own `entries` array so unchanged pending-call
 * bookkeeping cannot cause a client-visible update; the client sorts a copy by
 * time, newest first.
 */
export const viewedImagesProjection = {
  key: VIEWED_IMAGES_PROJECTION_KEY,
  stateVersion: VIEWED_IMAGES_STATE_VERSION,
  stateSchema: viewedImagesStateSchema,
  init: emptyViewedImagesState,
  apply: advanceViewedImages,
  wire: {
    viewSchema: viewedImagesViewSchema,
    view: state => state.entries,
    summary: false,
  },
}
