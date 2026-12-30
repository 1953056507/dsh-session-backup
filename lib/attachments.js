import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  ensureDir,
  errorMessage,
  hashFile,
  pathExists,
  resolveInside,
  sanitizeMessage,
  sha256Hex,
} from './util.js'

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Collect direct image/file attachment blocks from one declared content
 * array. Only declared first-party fields are inspected; unknown payloads are
 * preserved untouched in the session snapshot and never treated as refs.
 */
function collectRefsFromContent(content, images, files) {
  if (!Array.isArray(content)) return
  for (const value of content) {
    if (!isObject(value)) continue
    const block = value
    if (block.type === 'image' && isObject(block.attachment)) {
      const ref = block.attachment
      if (typeof ref.attachmentId === 'string' && ref.attachmentId.length > 0 && typeof ref.mediaType === 'string') {
        images.set(ref.attachmentId, ref)
      }
    }
    if (block.type === 'file' && isObject(block.attachment)) {
      const ref = block.attachment
      if (typeof ref.attachmentId === 'string' && ref.attachmentId.length > 0 && typeof ref.name === 'string') {
        files.set(`${ref.attachmentId}\u0000${ref.name}`, ref)
      }
    }
  }
}

function collectEventRefs(event, images, files) {
  if (!isObject(event) || !isObject(event.data)) return
  const data = event.data
  switch (event.type) {
    case 'user/message':
    case 'tool/ptc-dispatch':
      collectRefsFromContent(data.content, images, files)
      return
    case 'system/message':
    case 'developer/message':
    case 'tool/result':
    case 'team/message/queued':
      collectRefsFromContent(data.message?.content, images, files)
      return
    case 'agent/inbox/spliced':
      if (Array.isArray(data.inserted)) {
        for (const message of data.inserted) {
          if (isObject(message)) collectRefsFromContent(message.content, images, files)
        }
      }
      return
    case 'compaction/summary':
      collectRefsFromContent(data.summary, images, files)
      collectRefsFromContent(data.rawOutput, images, files)
      return
    case 'assistant/message':
      collectRefsFromContent(data.message?.content, images, files)
      break
    case 'assistant/attempt':
      break
    default:
      return
  }
  if (Array.isArray(data.stream)) {
    for (const record of data.stream) {
      if (isObject(record) && record.type === 'chunk' && isObject(record.chunk)
        && record.chunk.type === 'block-end') {
        collectRefsFromContent([record.chunk.block], images, files)
      }
    }
  }
}

function imageKey(ref) {
  return `image:${JSON.stringify(String(ref.attachmentId))}`
}

function fileKey(ref) {
  return `file:${JSON.stringify([String(ref.attachmentId), String(ref.name)])}`
}

/**
 * Return a deterministic map of attachment key -> { kind, ref } for one
 * session's complete raw event list.
 */
export function collectAttachmentRefsFromEvents(events) {
  const images = new Map()
  const files = new Map()
  for (const event of events ?? []) collectEventRefs(event, images, files)
  const refs = new Map()
  for (const ref of images.values()) refs.set(imageKey(ref), { kind: 'image', ref })
  for (const ref of files.values()) refs.set(fileKey(ref), { kind: 'file', ref })
  return refs
}

function assertDigestMatches(ref, actualSha) {
  const id = String(ref?.attachmentId ?? '')
  if (id.startsWith('sha256:') && id.slice('sha256:'.length).toLowerCase() !== actualSha) {
    throw new Error('附件摘要与引用不一致')
  }
}

async function publishBlobFromTemp(stagingDir, tempPath, sha256, bytes) {
  const relativeBlob = `attachments/${sha256}.bin`
  const destination = resolveInside(stagingDir, relativeBlob)
  await ensureDir(dirname(destination))
  if (await pathExists(destination)) {
    await rm(tempPath, { force: true })
  } else {
    try {
      await rename(tempPath, destination)
    } catch (error) {
      if (await pathExists(destination)) await rm(tempPath, { force: true })
      else throw error
    }
  }
  return { blob: relativeBlob, bytes, sha256 }
}

/**
 * Read and store one image through the attachment service. The bytes are
 * content-addressed inside the staging snapshot; unchanged bytes are stored
 * once even when several refs name them.
 */
export async function storeImageAttachment(attachments, ref, stagingDir, signal) {
  if (!attachments || typeof attachments.readImage !== 'function') {
    throw new Error('当前环境未提供图片读取接口')
  }
  const stored = await attachments.readImage(ref, signal)
  const data = Buffer.from(stored?.data ?? [])
  const sha256 = sha256Hex(data)
  assertDigestMatches(ref, sha256)
  return publishBlobFromTemp(stagingDir, await writeTempBytes(stagingDir, data), sha256, data.length)
}

async function writeTempBytes(stagingDir, data) {
  const tempDir = resolveInside(stagingDir, 'temp')
  await ensureDir(tempDir)
  const tempPath = join(tempDir, `${randomUUID()}.part`)
  await writeFile(tempPath, data, { flag: 'wx' })
  return tempPath
}

/**
 * Stream and store one generic file attachment. Hashing happens while bytes
 * are written to the snapshot temp directory, so large uploads are never
 * buffered in memory in full.
 */
export async function storeFileAttachment(attachments, ref, stagingDir, signal) {
  if (!attachments || typeof attachments.readFileStream !== 'function') {
    throw new Error('当前环境未提供文件读取接口')
  }
  const tempDir = resolveInside(stagingDir, 'temp')
  await ensureDir(tempDir)
  const tempPath = join(tempDir, `${randomUUID()}.part`)
  const hash = createHash('sha256')
  let bytes = 0
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      hash.update(buffer)
      bytes += buffer.length
      callback(null, buffer)
    },
  })
  await pipeline(
    Readable.from(attachments.readFileStream(ref, signal)),
    meter,
    createWriteStream(tempPath, { flags: 'wx' }),
  )
  const sha256 = hash.digest('hex')
  assertDigestMatches(ref, sha256)
  if (typeof ref.bytes === 'number' && Number.isFinite(ref.bytes) && ref.bytes !== bytes) {
    await rm(tempPath, { force: true })
    throw new Error('附件字节数与引用不一致')
  }
  return publishBlobFromTemp(stagingDir, tempPath, sha256, bytes)
}

/**
 * The local attachment backend stores files as read-only aliases under
 * `<root>/files/<prefix>/<digest>/<name>` and keeps one canonical object under
 * `<root>/file-objects/<prefix>/<digest>`. Restore both so later saves and
 * reads remain consistent.
 */
export function canonicalFileObjectPath(aliasPath, ref) {
  const raw = String(ref?.attachmentId ?? '')
  const match = /^sha256:([0-9a-fA-F]{64})$/u.exec(raw)
  if (!match) return null
  const digest = match[1].toLowerCase()
  const resolved = resolve(aliasPath)
  const digestDir = dirname(resolved)
  const prefixDir = dirname(digestDir)
  const filesDir = dirname(prefixDir)
  const root = dirname(filesDir)
  if (digestDir.split(/[\\/]/u).at(-1)?.toLowerCase() !== digest) return null
  if (prefixDir.split(/[\\/]/u).at(-1)?.toLowerCase() !== digest.slice(0, 2)) return null
  if (filesDir.split(/[\\/]/u).at(-1)?.toLowerCase() !== 'files') return null
  return join(root, 'file-objects', digest.slice(0, 2), digest)
}

async function writeVerifiedBlob(blobPath, destination, expectedSha256) {
  try {
    const existing = await stat(destination)
    if (existing.isFile() && await hashFile(destination) === expectedSha256) return
  } catch {
    // Missing or unreadable destinations are replaced below.
  }
  await ensureDir(dirname(destination))
  const tempPath = `${destination}.dshsb-${randomUUID()}.tmp`
  const hash = createHash('sha256')
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      hash.update(buffer)
      callback(null, buffer)
    },
  })
  try {
    await pipeline(createReadStream(blobPath), meter, createWriteStream(tempPath, { flags: 'wx' }))
    if (hash.digest('hex') !== expectedSha256) throw new Error('附件备份数据校验失败')
    try {
      await rename(tempPath, destination)
    } catch (error) {
      if (!error || typeof error !== 'object' || !['EEXIST', 'EPERM', 'EACCES'].includes(error.code)) throw error
      await rm(destination, { force: true })
      await rename(tempPath, destination)
    }
    try { await chmod(destination, 0o444) } catch { /* best effort */ }
  } finally {
    await rm(tempPath, { force: true }).catch(() => {})
  }
}

/**
 * Restore one backed-up attachment blob through the mounted attachment
 * service's local host paths. Returns `{ ok:false, reason }` when the backend
 * cannot expose local paths, so the caller can continue restoring sessions
 * with a warning instead of failing the whole snapshot.
 */
export async function restoreAttachmentBlob(attachments, entry, snapshotDir) {
  if (!attachments) return { ok: false, code: 'attachments_unavailable' }
  const targets = []
  if (entry.kind === 'image') {
    if (typeof attachments.imageHostPath !== 'function') {
      return { ok: false, code: 'image_backend_unsupported' }
    }
    try {
      const target = attachments.imageHostPath(entry.ref)
      if (typeof target !== 'string' || target.length === 0) {
        return { ok: false, code: 'image_path_unavailable' }
      }
      targets.push(target)
    } catch (error) {
      return { ok: false, code: 'image_ref_invalid', detail: sanitizeMessage(errorMessage(error)) }
    }
  } else if (entry.kind === 'file') {
    if (typeof attachments.fileHostPath !== 'function') {
      return { ok: false, code: 'file_backend_unsupported' }
    }
    try {
      const alias = attachments.fileHostPath(entry.ref)
      if (typeof alias !== 'string' || alias.length === 0) {
        return { ok: false, code: 'file_path_unavailable' }
      }
      targets.push(alias)
      const objectPath = canonicalFileObjectPath(alias, entry.ref)
      if (objectPath !== null) targets.push(objectPath)
    } catch (error) {
      return { ok: false, code: 'file_ref_invalid', detail: sanitizeMessage(errorMessage(error)) }
    }
  } else {
    return { ok: false, code: 'unknown_kind' }
  }
  const blobPath = resolveInside(snapshotDir, entry.blob)
  try {
    for (const target of targets) await writeVerifiedBlob(blobPath, target, entry.sha256)
    return { ok: true, paths: targets }
  } catch (error) {
    return { ok: false, code: 'write_failed', detail: sanitizeMessage(errorMessage(error)) }
  }
}
