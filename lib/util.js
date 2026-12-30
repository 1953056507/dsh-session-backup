import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

export const SNAPSHOT_ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{6}$/
export const SHA256_PATTERN = /^[0-9a-f]{64}$/

export class BackupError extends Error {
  constructor(message, code = 'BACKUP_FAILED', statusCode = 400, cause) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'BackupError'
    this.code = code
    this.statusCode = statusCode
  }
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function errorMessage(error) {
  return error instanceof Error ? error.message : String(error ?? '')
}

export function sanitizeMessage(value, fallback = '操作失败') {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]+/gu, ' ').replace(/\s+/gu, ' ').trim()
  if (text.length === 0) return fallback
  return text.length > 300 ? `${text.slice(0, 297)}...` : text
}

export function sanitizeNote(value, maxLength = 160) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new BackupError('备注必须是文本。', 'INVALID_NOTE', 400)
  const note = value.replace(/[\u0000-\u001f\u007f]+/gu, ' ').replace(/\s+/gu, ' ').trim()
  if (note.length > maxLength) throw new BackupError(`备注不能超过 ${maxLength} 个字符。`, 'INVALID_NOTE', 400)
  return note
}

export function normalizeStringIds(value, fieldName = 'sessionIds') {
  if (!Array.isArray(value)) throw new BackupError(`${fieldName} 必须是字符串数组。`, 'INVALID_ARGUMENT', 400)
  const ids = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0 || item.length > 512) {
      throw new BackupError(`${fieldName} 中包含无效的会话 ID。`, 'INVALID_ARGUMENT', 400)
    }
    if (!seen.has(item)) {
      seen.add(item)
      ids.push(item)
    }
  }
  if (ids.length === 0) throw new BackupError(`${fieldName} 不能为空数组。`, 'INVALID_ARGUMENT', 400)
  return ids
}

export function assertSnapshotId(snapshotId) {
  if (typeof snapshotId !== 'string' || !SNAPSHOT_ID_PATTERN.test(snapshotId)) {
    throw new BackupError('无效的快照 ID。', 'INVALID_SNAPSHOT_ID', 400)
  }
  return snapshotId
}

export function resolveInside(root, relativePath) {
  if (typeof relativePath !== 'string' || relativePath.length === 0 || relativePath.includes('\u0000')) {
    throw new BackupError('快照清单包含无效的相对路径。', 'SNAPSHOT_CORRUPT', 409)
  }
  if (isAbsolute(relativePath)) {
    throw new BackupError('快照清单包含绝对路径，已拒绝。', 'SNAPSHOT_CORRUPT', 409)
  }
  const base = resolve(root)
  const target = resolve(base, relativePath)
  const rel = relative(base, target)
  if (rel === '' || rel === '..' || rel.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(rel)) {
    throw new BackupError('快照清单路径越出快照目录，已拒绝。', 'SNAPSHOT_CORRUPT', 409)
  }
  return target
}

export async function ensureDir(path) {
  await mkdir(path, { recursive: true })
}

export async function pathExists(path) {
  try {
    await stat(path)
    return true
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') return false
    throw error
  }
}

export function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

export async function hashFile(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function writeJsonFile(path, value) {
  await ensureDir(dirname(path))
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

/**
 * Replace one destination file with verified bytes. Read-only files (the
 * attachment store marks objects read-only) are removed before the rename
 * fallback on Windows.
 */
export async function replaceFileFromTemp(tempPath, destination, { readonly = true } = {}) {
  if (readonly) {
    try { await chmod(tempPath, 0o444) } catch { /* best effort on filesystems without POSIX modes */ }
  }
  try {
    await rename(tempPath, destination)
  } catch (error) {
    if (!error || typeof error !== 'object' || !['EEXIST', 'EPERM', 'EACCES'].includes(error.code)) throw error
    await rm(destination, { force: true })
    await rename(tempPath, destination)
  }
}

export function generateStagingTempFile(directory, name) {
  return resolve(directory, `${name}.dshsb-${randomUUID()}.tmp`)
}

export function formatBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let amount = value
  let index = 0
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024
    index += 1
  }
  const digits = index === 0 ? 0 : amount >= 10 ? 1 : 2
  return `${amount.toFixed(digits)} ${units[index]}`
}

export function toIso(value) {
  const ms = typeof value === 'number' ? value : Date.parse(String(value ?? ''))
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}
