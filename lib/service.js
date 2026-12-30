import { randomBytes } from 'node:crypto'
import { copyFile, cp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import {
  BackupError,
  SHA256_PATTERN,
  SNAPSHOT_ID_PATTERN,
  assertSnapshotId,
  ensureDir,
  errorMessage,
  formatBytes,
  hashFile,
  isPlainObject,
  normalizeStringIds,
  pathExists,
  resolveInside,
  sanitizeMessage,
  sanitizeNote,
  sha256Hex,
  toIso,
} from './util.js'
import {
  collectAttachmentRefsFromEvents,
  restoreAttachmentBlob,
  storeFileAttachment,
  storeImageAttachment,
} from './attachments.js'
import {
  AUTO_BACKUP_MIN_MAX,
  DEFAULTS,
  MAX_SNAPSHOTS_MAX,
  MAX_SNAPSHOTS_MIN,
  readConfigValue,
} from './config.js'
import { normalizeGitBranch, normalizeGitProxy, normalizeGitRemote, prepareGitWorkdir, runGit } from './git.js'

export const BACKUP_FORMAT = 'dsh-session-backup'
export const BACKUP_VERSION = 1
export const SESSION_SNAPSHOT_FORMAT = 'dsh-session-backup-session'
export const PLUGIN_VERSION = '1.1.1'

const MAX_NOTE_LENGTH = 160
const DEFAULT_MAX_SNAPSHOTS = DEFAULTS.maxSnapshots
const AUTO_RETRY_FLOOR_MS = 5 * 60 * 1000
const STALE_STAGING_MS = 6 * 60 * 60 * 1000
const GIT_README = [
  '# DSH session backup vault',
  '',
  'This repository stores snapshots pushed by the DSH `dsh-session-backup` plugin.',
  '',
  '- `snapshots/<id>/` contains a manifest, session JSON files and referenced attachments.',
  '- This repository is intended to be **private**: snapshots contain complete session transcripts and attachments.',
  '- Never add tokens, passwords or private keys to this repository.',
  '',
].join('\n')

export function resolveDshHome(env = process.env) {
  const configured = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  return resolve(configured.length > 0 ? configured : join(homedir(), '.dsh'))
}

export function extractTitleFromEvents(events) {
  let title = null
  for (const event of events ?? []) {
    if (event?.type === 'session/title' && typeof event.data?.title === 'string') {
      const candidate = event.data.title.trim()
      if (candidate.length > 0) title = candidate
    }
  }
  return title
}

function latestEventTime(events, createdAt) {
  let latest = Number.isFinite(Number(createdAt)) ? Number(createdAt) : 0
  for (const event of events ?? []) {
    if (Number.isFinite(Number(event?.time)) && Number(event.time) > latest) latest = Number(event.time)
  }
  return latest
}

async function readLogicalSession(ctx, sessionId) {
  const sessionQuery = getService(ctx, 'sessionQuery')
  if (sessionQuery && typeof sessionQuery.readSession === 'function') {
    const snapshot = await sessionQuery.readSession(sessionId)
    if (!isPlainObject(snapshot) || !isPlainObject(snapshot.session) || !Array.isArray(snapshot.events)) {
      throw new Error('会话读取服务返回了无法识别的结果')
    }
    return {
      header: snapshot.session,
      inheritedEventCount: Number(snapshot.inheritedEventCount) || 0,
      events: snapshot.events,
    }
  }
  const persistence = getService(ctx, 'sessionPersistence')
  if (!persistence || typeof persistence.open !== 'function') {
    throw new Error('缺少会话持久化服务')
  }
  const handle = await persistence.open(sessionId, 'read')
  try {
    const read = await handle.read(0, undefined)
    if (!Array.isArray(read?.events)) throw new Error('会话读取句柄返回了无法识别的结果')
    return {
      header: handle.header,
      inheritedEventCount: Number(handle.inheritedEventCount) || 0,
      events: read.events,
    }
  } finally {
    try { await handle.close() } catch { /* the read already finished */ }
  }
}

function getService(ctx, name) {
  if (!ctx) return undefined
  if (typeof ctx.get === 'function') {
    try {
      const service = ctx.get(name)
      if (service !== undefined) return service
    } catch { /* fall through to a direct property read */ }
  }
  try { return ctx[name] } catch { return undefined }
}

async function buildWorkspaceMap(registry) {
  const map = new Map()
  if (!registry || typeof registry.list !== 'function') return map
  let workspaces = []
  try { workspaces = await registry.list() } catch { return map }
  for (const workspace of workspaces ?? []) {
    let workspacePath = null
    try {
      if (registry.environments && typeof registry.environments.mainDirectory === 'function') {
        workspacePath = registry.environments.mainDirectory(workspace.defaultEnvironmentId) ?? null
      }
    } catch { workspacePath = null }
    for (const sessionId of workspace.sessionIds ?? []) {
      map.set(String(sessionId), {
        workspaceId: String(workspace.id),
        workspaceTitle: typeof workspace.title === 'string' ? workspace.title : null,
        workspacePath,
      })
    }
  }
  return map
}

function generateSnapshotId(now = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`
    + `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  return `${stamp}-${randomBytes(3).toString('hex')}`
}

function normalizeInteger(value, label, minimum, maximum) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)
    || value < minimum || value > maximum) {
    throw new BackupError(`${label} 必须是 ${minimum} 到 ${maximum} 之间的整数。`, 'INVALID_ARGUMENT', 400)
  }
  return value
}

/**
 * Host-side owner for session snapshots. All mutations run through one
 * in-process write queue, and backups/tests share these methods so the HTTP
 * API and agent tool never implement different policies.
 */
export class SessionBackupService {
  #ctx
  #config
  #backupRoot
  #gitCacheRoot
  #queue = Promise.resolve()
  #autoBusy = false
  #lastAutoAttemptAt = null
  #lastAutoError = null

  constructor(ctx, config = {}, options = {}) {
    this.#ctx = ctx
    this.#config = config ?? {}
    const configuredDir = options.backupDir ?? readConfigValue(this.#config.backupDir, '')
    const cleaned = typeof configuredDir === 'string' ? configuredDir.trim() : ''
    const dshHome = resolve(options.dshHome ?? resolveDshHome(options.env ?? process.env))
    this.#backupRoot = resolve(cleaned.length > 0 ? cleaned : join(dshHome, 'backups', 'session-backup'))
    this.#gitCacheRoot = resolve(options.gitCacheDir ?? join(dshHome, 'backups', 'session-backup-git'))
    this.version = options.version ?? PLUGIN_VERSION
  }

  getBackupDir() {
    return this.#backupRoot
  }

  getSettings() {
    const rawAuto = Number(readConfigValue(this.#config.autoBackupMinutes, DEFAULTS.autoBackupMinutes))
    const rawMax = Number(readConfigValue(this.#config.maxSnapshots, DEFAULT_MAX_SNAPSHOTS))
    const autoBackupMinutes = Number.isInteger(rawAuto)
      ? Math.min(AUTO_BACKUP_MIN_MAX, Math.max(0, rawAuto))
      : DEFAULTS.autoBackupMinutes
    const maxSnapshots = Number.isInteger(rawMax)
      ? Math.min(MAX_SNAPSHOTS_MAX, Math.max(MAX_SNAPSHOTS_MIN, rawMax))
      : DEFAULT_MAX_SNAPSHOTS
    const rawRemote = readConfigValue(this.#config.gitRemote, DEFAULTS.gitRemote)
    const gitRemote = typeof rawRemote === 'string' ? rawRemote.trim() : ''
    const rawBranch = readConfigValue(this.#config.gitBranch, DEFAULTS.gitBranch)
    const gitBranch = typeof rawBranch === 'string' && rawBranch.trim().length > 0 ? rawBranch.trim() : DEFAULTS.gitBranch
    const gitAutoPush = gitRemote.length > 0 && readConfigValue(this.#config.gitAutoPush, DEFAULTS.gitAutoPush) === true
    const rawProxy = readConfigValue(this.#config.gitProxy, DEFAULTS.gitProxy)
    const gitProxy = typeof rawProxy === 'string' ? rawProxy.trim() : ''
    return { autoBackupMinutes, maxSnapshots, backupDir: this.#backupRoot, gitRemote, gitBranch, gitAutoPush, gitProxy }
  }

  #get(name) {
    return getService(this.#ctx, name)
  }

  #require(name, message = '所需的 DSH 服务不可用') {
    const service = this.#get(name)
    if (service === undefined || service === null) {
      throw new BackupError(message, 'SERVICE_UNAVAILABLE', 503)
    }
    return service
  }

  #canEditSettings() {
    const entry = this.#ctx?.fiber?.entry
    const editor = this.#get('configEditor')
    return Boolean(entry) && Boolean(editor) && typeof editor.edit === 'function'
  }

  #log(level, message) {
    try {
      const logger = this.#ctx?.logger
      if (logger && typeof logger[level] === 'function') logger[level](message)
      else if (level === 'error') console.error(message)
      else if (level === 'warn') console.warn(message)
    } catch { /* diagnostics must never change operation outcomes */ }
  }

  #withLock(task) {
    const run = this.#queue.then(task, task)
    this.#queue = run.then(() => undefined, () => undefined)
    return run
  }

  #snapshotDir(snapshotId) {
    return resolveInside(this.#backupRoot, assertSnapshotId(snapshotId))
  }

  #summaryOf(manifest) {
    const sessions = Array.isArray(manifest.sessions) ? manifest.sessions : []
    const attachments = Array.isArray(manifest.attachments) ? manifest.attachments : []
    const missingAttachments = Array.isArray(manifest.missingAttachments) ? manifest.missingAttachments : []
    const blobs = new Map()
    for (const item of attachments) {
      if (typeof item.blob !== 'string' || !Number.isFinite(item.bytes)) continue
      if (!blobs.has(item.blob)) blobs.set(item.blob, item.bytes)
    }
    const sessionBytes = sessions.reduce((sum, item) => sum + (Number.isFinite(item.sizeBytes) ? item.sizeBytes : 0), 0)
    const attachmentBytes = [...blobs.values()].reduce((sum, bytes) => sum + bytes, 0)
    const createdAtMs = Date.parse(String(manifest.createdAt ?? ''))
    return {
      id: manifest.snapshotId,
      valid: true,
      corrupt: false,
      createdAt: toIso(createdAtMs) ?? new Date(0).toISOString(),
      createdAtMs: Number.isFinite(createdAtMs) ? createdAtMs : 0,
      note: typeof manifest.note === 'string' ? manifest.note : '',
      trigger: manifest.trigger === 'auto' ? 'auto' : 'manual',
      sessionCount: sessions.length,
      attachmentCount: attachments.length,
      uniqueAttachmentCount: blobs.size,
      missingAttachmentCount: missingAttachments.length,
      sessionBytes,
      attachmentBytes,
      totalBytes: sessionBytes + attachmentBytes,
      titles: sessions.slice(0, 3).map((item) => item.title || '未命名会话'),
    }
  }

  #validateManifest(manifest, snapshotId, dir) {
    const fail = (detail) => {
      throw new BackupError(`快照清单无效：${detail}`, 'SNAPSHOT_CORRUPT', 409)
    }
    if (!isPlainObject(manifest)) fail('根节点不是对象')
    if (manifest.format !== BACKUP_FORMAT) fail('格式标识不匹配')
    if (manifest.version !== BACKUP_VERSION) fail('备份版本不受支持')
    if (manifest.snapshotId !== snapshotId) fail('快照 ID 与清单不一致')
    if (typeof manifest.createdAt !== 'string' || !Number.isFinite(Date.parse(manifest.createdAt))) fail('创建时间无效')
    if (typeof manifest.note !== 'string' || manifest.note.length > MAX_NOTE_LENGTH) fail('备注字段无效')
    if (manifest.trigger !== 'manual' && manifest.trigger !== 'auto') fail('触发方式无效')
    if (!Array.isArray(manifest.sessions)) fail('sessions 必须是数组')
    if (!Array.isArray(manifest.attachments)) fail('attachments 必须是数组')
    if (manifest.missingAttachments !== undefined && !Array.isArray(manifest.missingAttachments)) {
      fail('missingAttachments 必须是数组')
    }
    const seenSessions = new Set()
    for (const session of manifest.sessions) {
      if (!isPlainObject(session)) fail('会话条目不是对象')
      if (typeof session.id !== 'string' || session.id.length === 0) fail('会话 ID 无效')
      if (seenSessions.has(session.id)) fail(`会话 ID 重复：${session.id}`)
      seenSessions.add(session.id)
      if (typeof session.file !== 'string' || session.file.length === 0) fail(`会话 ${session.id} 缺少文件路径`)
      resolveInside(dir, session.file)
      if (typeof session.sha256 !== 'string' || !SHA256_PATTERN.test(session.sha256)) fail(`会话 ${session.id} 的校验和无效`)
      for (const field of ['sizeBytes', 'eventCount', 'inheritedEventCount']) {
        if (!Number.isInteger(session[field]) || session[field] < 0) fail(`会话 ${session.id} 的 ${field} 无效`)
      }
      if (!Number.isFinite(session.createdAt) || !Number.isFinite(session.updatedAt)) fail(`会话 ${session.id} 的时间戳无效`)
      if (session.title !== null && session.title !== undefined && typeof session.title !== 'string') fail(`会话 ${session.id} 的标题无效`)
      if (session.cwd !== null && session.cwd !== undefined && typeof session.cwd !== 'string') fail(`会话 ${session.id} 的工作目录无效`)
      for (const field of ['workspaceId', 'workspaceTitle', 'workspacePath']) {
        if (session[field] !== null && session[field] !== undefined && typeof session[field] !== 'string') {
          fail(`会话 ${session.id} 的 ${field} 无效`)
        }
      }
      if (!Array.isArray(session.attachmentKeys) || session.attachmentKeys.some((key) => typeof key !== 'string')) {
        fail(`会话 ${session.id} 的附件引用列表无效`)
      }
    }
    const seenAttachments = new Set()
    for (const entry of manifest.attachments) {
      if (!isPlainObject(entry)) fail('附件条目不是对象')
      if (typeof entry.key !== 'string' || entry.key.length === 0) fail('附件键无效')
      if (seenAttachments.has(entry.key)) fail(`附件键重复：${entry.key}`)
      seenAttachments.add(entry.key)
      if (entry.kind !== 'image' && entry.kind !== 'file') fail(`附件 ${entry.key} 的类型无效`)
      if (!isPlainObject(entry.ref) || typeof entry.ref.attachmentId !== 'string' || entry.ref.attachmentId.length === 0) {
        fail(`附件 ${entry.key} 的引用无效`)
      }
      if (entry.kind === 'image' && typeof entry.ref.mediaType !== 'string') fail(`图片附件 ${entry.key} 缺少 mediaType`)
      if (entry.kind === 'file' && typeof entry.ref.name !== 'string') fail(`文件附件 ${entry.key} 缺少 name`)
      if (typeof entry.blob !== 'string' || entry.blob.length === 0) fail(`附件 ${entry.key} 缺少 blob 路径`)
      resolveInside(dir, entry.blob)
      if (typeof entry.sha256 !== 'string' || !SHA256_PATTERN.test(entry.sha256)) fail(`附件 ${entry.key} 的校验和无效`)
      if (!Number.isInteger(entry.bytes) || entry.bytes < 0) fail(`附件 ${entry.key} 的字节数无效`)
    }
    for (const item of manifest.missingAttachments ?? []) {
      if (!isPlainObject(item) || typeof item.key !== 'string') fail('缺失附件记录无效')
    }
  }

  async #loadManifest(snapshotId) {
    const id = assertSnapshotId(snapshotId)
    const dir = this.#snapshotDir(id)
    if (!await pathExists(dir)) {
      throw new BackupError('找不到这份备份快照，可能已被删除。', 'SNAPSHOT_NOT_FOUND', 404)
    }
    let raw
    try {
      raw = await readFile(join(dir, 'manifest.json'), 'utf8')
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'ENOENT') {
        throw new BackupError('快照缺少 manifest.json，无法读取。', 'SNAPSHOT_CORRUPT', 409)
      }
      throw new BackupError('无法读取快照清单。', 'SNAPSHOT_CORRUPT', 409, error)
    }
    let manifest
    try {
      manifest = JSON.parse(raw)
    } catch (error) {
      throw new BackupError('快照清单不是有效的 JSON。', 'SNAPSHOT_CORRUPT', 409, error)
    }
    this.#validateManifest(manifest, id, dir)
    return { manifest, dir }
  }

  async #listSnapshotSummaries() {
    let entries
    try {
      entries = await readdir(this.#backupRoot, { withFileTypes: true })
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'ENOENT') return []
      throw new BackupError('无法读取备份目录。', 'BACKUP_DIR_UNREADABLE', 500, error)
    }
    const ids = entries
      .filter((entry) => entry.isDirectory() && SNAPSHOT_ID_PATTERN.test(entry.name))
      .map((entry) => entry.name)
    const summaries = []
    for (const id of ids) {
      try {
        const { manifest } = await this.#loadManifest(id)
        summaries.push(this.#summaryOf(manifest))
      } catch (error) {
        let createdAtMs = 0
        let createdAt = new Date(0).toISOString()
        try {
          const info = await stat(this.#snapshotDir(id))
          createdAtMs = info.mtimeMs
          createdAt = new Date(info.mtimeMs).toISOString()
        } catch { /* keep epoch fallback */ }
        summaries.push({
          id,
          valid: false,
          corrupt: true,
          createdAt,
          createdAtMs,
          note: '',
          trigger: 'manual',
          sessionCount: 0,
          attachmentCount: 0,
          uniqueAttachmentCount: 0,
          missingAttachmentCount: 0,
          sessionBytes: 0,
          attachmentBytes: 0,
          totalBytes: 0,
          titles: [],
          error: sanitizeMessage(errorMessage(error), '快照不可读取'),
        })
      }
    }
    summaries.sort((left, right) => {
      if (left.valid !== right.valid) return left.valid ? -1 : 1
      return (right.createdAtMs - left.createdAtMs) || left.id.localeCompare(right.id)
    })
    return summaries
  }

  async state() {
    const snapshots = await this.#listSnapshotSummaries()
    const valid = snapshots.filter((item) => item.valid)
    const persistence = this.#get('sessionPersistence')
    let currentSessionCount = 0
    if (persistence && typeof persistence.list === 'function') {
      try {
        currentSessionCount = (await persistence.list()).length
      } catch { currentSessionCount = 0 }
    }
    const liveSessions = this.#get('sessions')
    let liveCount = 0
    if (liveSessions && typeof liveSessions.list === 'function') {
      try { liveCount = liveSessions.list().length } catch { liveCount = 0 }
    }
    const stats = {
      snapshotCount: valid.length,
      corruptSnapshotCount: snapshots.length - valid.length,
      protectedSessions: valid.reduce((sum, item) => sum + item.sessionCount, 0),
      totalBytes: valid.reduce((sum, item) => sum + item.totalBytes, 0),
    }
    return {
      ok: true,
      version: this.version,
      backupDir: this.#backupRoot,
      settings: this.getSettings(),
      settingsWritable: this.#canEditSettings(),
      current: { sessionCount: currentSessionCount, liveCount },
      stats,
      snapshots,
      auto: {
        lastAttemptAt: this.#lastAutoAttemptAt === null ? null : new Date(this.#lastAutoAttemptAt).toISOString(),
        lastError: this.#lastAutoError,
      },
      message: `当前有 ${currentSessionCount} 个会话、${valid.length} 份备份快照。`,
    }
  }

  async listBackups({ limit = 20 } = {}) {
    normalizeInteger(limit, 'limit', 1, 100)
    const summaries = await this.#listSnapshotSummaries()
    const selected = summaries.slice(0, limit)
    const lines = []
    for (const item of selected) {
      if (!item.valid) {
        lines.push(`- ${item.id}：快照损坏（${item.error}）`)
        continue
      }
      const note = item.note ? `，备注：${item.note}` : ''
      lines.push(`- ${item.id}：${item.sessionCount} 个会话 · ${item.attachmentCount} 个附件 · ${formatBytes(item.totalBytes)} · ${item.createdAt}${note}`)
    }
    const message = selected.length === 0
      ? '尚无备份快照。'
      : `共 ${summaries.length} 份备份快照：\n${lines.join('\n')}`
    return {
      ok: true,
      message,
      backupDir: this.#backupRoot,
      total: summaries.length,
      snapshots: selected,
      settings: this.getSettings(),
    }
  }

  async #cleanupStaleStaging() {
    try {
      const entries = await readdir(this.#backupRoot, { withFileTypes: true })
      const cutoff = Date.now() - STALE_STAGING_MS
      for (const entry of entries) {
        if (!entry.isDirectory() || !entry.name.startsWith('.staging-')) continue
        const path = join(this.#backupRoot, entry.name)
        const info = await stat(path)
        if (info.mtimeMs < cutoff) await rm(path, { recursive: true, force: true })
      }
    } catch { /* best-effort housekeeping */ }
  }

  async #pruneOldSnapshots(maxSnapshots, keepId) {
    const summaries = (await this.#listSnapshotSummaries()).filter((item) => item.valid)
    const keep = summaries.slice(0, maxSnapshots).map((item) => item.id)
    if (keepId && !keep.includes(keepId)) {
      if (keep.length >= maxSnapshots && keep.length > 0) keep[keep.length - 1] = keepId
      else keep.push(keepId)
    }
    const keepSet = new Set(keep)
    const removed = []
    for (const item of summaries) {
      if (keepSet.has(item.id)) continue
      try {
        await rm(this.#snapshotDir(item.id), { recursive: true, force: true })
        removed.push(item.id)
      } catch (error) {
        this.#log('warn', `[session-backup] 清理旧快照 ${item.id} 失败：${sanitizeMessage(errorMessage(error))}`)
      }
    }
    return removed
  }

  async createBackup({ sessionIds, note, trigger = 'manual' } = {}) {
    const cleanNote = sanitizeNote(note, MAX_NOTE_LENGTH)
    const triggerValue = trigger === 'auto' ? 'auto' : 'manual'
    return this.#withLock(async () => {
      const persistence = this.#require('sessionPersistence', '会话持久化服务不可用，无法创建备份。')
      let storedSessions
      try {
        storedSessions = await persistence.list()
      } catch (error) {
        throw new BackupError('无法读取当前会话列表。', 'LIST_FAILED', 503, error)
      }
      let selected
      if (sessionIds === undefined || sessionIds === null) {
        selected = [...storedSessions]
      } else {
        const wanted = normalizeStringIds(sessionIds)
        const byId = new Map(storedSessions.map((item) => [String(item.header.id), item]))
        const unknown = wanted.filter((id) => !byId.has(id))
        if (unknown.length > 0) {
          throw new BackupError(`找不到要备份的会话：${unknown.slice(0, 3).join('、')}`, 'SESSION_NOT_FOUND', 404)
        }
        selected = wanted.map((id) => byId.get(id))
      }
      if (selected.length === 0) {
        throw new BackupError('当前没有可备份的会话。', 'NO_SESSIONS', 409)
      }

      const liveStore = this.#get('sessions')
      for (const item of selected) {
        const id = String(item.header.id)
        const live = liveStore && typeof liveStore.get === 'function' ? liveStore.get(id) : undefined
        if (live && typeof liveStore.flush === 'function') {
          try {
            await liveStore.flush(live)
          } catch (error) {
            throw new BackupError(`无法刷新会话 ${id} 的日志，备份已取消。`, 'FLUSH_FAILED', 503, error)
          }
        }
      }

      const workspaceMap = await buildWorkspaceMap(this.#get('workspaceRegistry'))
      const attachments = this.#get('attachments')
      const snapshotId = generateSnapshotId()
      const stagingDir = join(this.#backupRoot, `.staging-${snapshotId}`)
      const finalDir = this.#snapshotDir(snapshotId)
      await ensureDir(join(stagingDir, 'sessions'))
      await ensureDir(join(stagingDir, 'attachments'))
      await ensureDir(join(stagingDir, 'temp'))
      await this.#cleanupStaleStaging()

      try {
        const sessionEntries = []
        const refs = new Map()
        const missingAttachments = []
        const warnings = []

        for (let index = 0; index < selected.length; index += 1) {
          const stored = selected[index]
          const id = String(stored.header.id)
          let logical
          try {
            logical = await readLogicalSession(this.#ctx, id)
          } catch (error) {
            throw new BackupError(`读取会话 ${id} 失败：${sanitizeMessage(errorMessage(error))}`, 'SESSION_READ_FAILED', 500, error)
          }
          if (!isPlainObject(logical.header) || String(logical.header.id) !== id) {
            throw new BackupError(`会话 ${id} 的读取结果与请求不一致，备份已取消。`, 'SESSION_READ_FAILED', 500)
          }
          if (!Number.isInteger(logical.inheritedEventCount) || logical.inheritedEventCount < 0) {
            throw new BackupError(`会话 ${id} 的继承事件计数无效，备份已取消。`, 'SESSION_READ_FAILED', 500)
          }
          const title = extractTitleFromEvents(logical.events)
          const refMap = collectAttachmentRefsFromEvents(logical.events)
          for (const [key, item] of refMap) {
            if (!refs.has(key)) refs.set(key, item)
          }
          const payload = {
            format: SESSION_SNAPSHOT_FORMAT,
            version: 1,
            id,
            header: logical.header,
            inheritedEventCount: logical.inheritedEventCount,
            events: logical.events,
            title,
          }
          const content = Buffer.from(`${JSON.stringify(payload)}\n`, 'utf8')
          const file = `sessions/${String(index + 1).padStart(4, '0')}.json`
          await writeFile(resolveInside(stagingDir, file), content, { flags: 'wx' })
          const createdMs = Number(logical.header.createdAt) || 0
          const updatedMs = latestEventTime(logical.events, createdMs)
          const workspace = workspaceMap.get(id)
          sessionEntries.push({
            id,
            title,
            file,
            sha256: sha256Hex(content),
            sizeBytes: content.length,
            eventCount: logical.events.length,
            inheritedEventCount: logical.inheritedEventCount,
            createdAt: createdMs,
            updatedAt: updatedMs,
            cwd: typeof logical.header.cwd === 'string' ? logical.header.cwd : null,
            workspaceId: workspace?.workspaceId ?? null,
            workspaceTitle: workspace?.workspaceTitle ?? null,
            workspacePath: workspace?.workspacePath ?? null,
            attachmentKeys: [...refMap.keys()],
          })
        }

        const attachmentEntries = []
        if (refs.size > 0) {
          if (!attachments) {
            for (const [key, item] of refs) {
              missingAttachments.push({
                key,
                kind: item.kind,
                attachmentId: String(item.ref?.attachmentId ?? ''),
                name: item.kind === 'file' ? String(item.ref?.name ?? '') : undefined,
                reason: '当前环境未提供附件服务',
              })
            }
          } else {
            for (const [key, item] of [...refs.entries()].sort(([left], [right]) => left.localeCompare(right))) {
              try {
                const storedBlob = item.kind === 'image'
                  ? await storeImageAttachment(attachments, item.ref, stagingDir)
                  : await storeFileAttachment(attachments, item.ref, stagingDir)
                attachmentEntries.push({
                  key,
                  kind: item.kind,
                  ref: item.ref,
                  blob: storedBlob.blob,
                  bytes: storedBlob.bytes,
                  sha256: storedBlob.sha256,
                })
              } catch (error) {
                missingAttachments.push({
                  key,
                  kind: item.kind,
                  attachmentId: String(item.ref?.attachmentId ?? ''),
                  ...(item.kind === 'file' ? { name: String(item.ref?.name ?? '') } : {}),
                  reason: sanitizeMessage(errorMessage(error), '附件读取失败'),
                })
              }
            }
          }
        }

        const manifest = {
          format: BACKUP_FORMAT,
          version: BACKUP_VERSION,
          snapshotId,
          createdAt: new Date().toISOString(),
          note: cleanNote,
          trigger: triggerValue,
          sessions: sessionEntries,
          attachments: attachmentEntries,
          missingAttachments,
        }
        const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
        await writeFile(join(stagingDir, 'manifest.json'), manifestText, { flags: 'wx' })
        await rename(stagingDir, finalDir)

        let pruned = []
        try {
          pruned = await this.#pruneOldSnapshots(this.getSettings().maxSnapshots, snapshotId)
        } catch (error) {
          warnings.push(`清理旧快照失败：${sanitizeMessage(errorMessage(error))}`)
        }
        const summary = this.#summaryOf(manifest)
        const missingWarnings = missingAttachments.map((item) =>
          `附件 ${item.attachmentId || item.key} 未备份：${item.reason}`)
        let message = `已创建快照 ${snapshotId}：${summary.sessionCount} 个会话、${summary.attachmentCount} 个附件，共 ${formatBytes(summary.totalBytes)}。`
        if (missingAttachments.length > 0) message += ` 另有 ${missingAttachments.length} 个附件在备份时不可用，已记录在清单中。`
        if (pruned.length > 0) message += ` 已按保留策略清理 ${pruned.length} 个旧快照。`
        if (warnings.length > 0) message += ` ${warnings.join(' ')}`
        let git = null
        const finalSettings = this.getSettings()
        if (finalSettings.gitAutoPush && finalSettings.gitRemote.length > 0) {
          try {
            const pushed = await this.#pushToGitLocked(finalSettings)
            git = { ok: true, ...pushed }
            message += pushed.pushed
              ? ` 已自动推送到 Git 仓库（${pushed.branch}）。`
              : ' Git 仓库已是最新。'
          } catch (error) {
            const gitMessage = sanitizeMessage(errorMessage(error), 'Git 推送失败')
            const gitCode = error instanceof BackupError ? error.code : 'GIT_PUSH_FAILED'
            git = { ok: false, code: gitCode, message: gitMessage }
            message += ` Git 自动推送失败：${gitMessage}`
            warnings.push(`Git 自动推送失败：${gitMessage}`)
          }
        }
        return {
          ok: true,
          message,
          snapshot: summary,
          pruned,
          warnings: [...missingWarnings, ...warnings],
          git,
        }
      } catch (error) {
        await rm(stagingDir, { recursive: true, force: true }).catch(() => {})
        if (error instanceof BackupError) throw error
        throw new BackupError(`创建备份失败：${sanitizeMessage(errorMessage(error))}`, 'BACKUP_FAILED', 500, error)
      }
    })
  }

  async inspectBackup({ snapshotId } = {}) {
    const { manifest, dir } = await this.#loadManifest(snapshotId)
    const current = this.#get('sessionPersistence')
    const existingIds = new Set()
    if (current && typeof current.list === 'function') {
      try {
        for (const item of await current.list()) existingIds.add(String(item.header.id))
      } catch { /* comparison is best-effort; manifest remains readable */ }
    }
    const liveStore = this.#get('sessions')
    const liveIds = new Set()
    if (liveStore && typeof liveStore.list === 'function') {
      try {
        for (const item of liveStore.list()) liveIds.add(String(item.id))
      } catch { /* best-effort */ }
    }
    const sessions = manifest.sessions.map((item) => ({
      id: item.id,
      title: item.title || '未命名会话',
      cwd: item.cwd ?? null,
      workspaceId: item.workspaceId ?? null,
      workspaceTitle: item.workspaceTitle ?? null,
      workspacePath: item.workspacePath ?? null,
      createdAt: toIso(item.createdAt) ?? new Date(0).toISOString(),
      createdAtMs: item.createdAt,
      updatedAt: toIso(item.updatedAt) ?? new Date(0).toISOString(),
      updatedAtMs: item.updatedAt,
      eventCount: item.eventCount,
      inheritedEventCount: item.inheritedEventCount,
      sizeBytes: item.sizeBytes,
      attachmentCount: item.attachmentKeys.length,
      exists: existingIds.has(item.id),
      live: liveIds.has(item.id),
    }))
    sessions.sort((left, right) => (right.updatedAtMs - left.updatedAtMs) || left.id.localeCompare(right.id))
    const summary = this.#summaryOf(manifest)
    return {
      ok: true,
      message: `快照 ${snapshotId} 包含 ${sessions.length} 个会话、${summary.attachmentCount} 个附件（${formatBytes(summary.totalBytes)}）。`,
      snapshot: summary,
      sessions,
      missingAttachments: manifest.missingAttachments ?? [],
    }
  }

  async #attachRestoredSession(entry, header, addWarning) {
    const registry = this.#get('workspaceRegistry')
    if (!registry) return
    let workspace = null
    if (entry.workspaceId && typeof registry.get === 'function') {
      try { workspace = registry.get(entry.workspaceId) ?? null } catch { workspace = null }
    }
    if (!workspace && entry.workspacePath && typeof registry.resolveByPath === 'function') {
      try { workspace = await registry.resolveByPath(entry.workspacePath) ?? null } catch { workspace = null }
    }
    const isChild = header.origin === 'subagent' || header.origin === 'side'
    if (!workspace && !entry.workspaceId && !isChild && typeof header.cwd === 'string' && header.cwd.length > 0) {
      if (typeof registry.resolveByPath === 'function') {
        try { workspace = await registry.resolveByPath(header.cwd) ?? null } catch { workspace = null }
      }
      if (!workspace && typeof registry.create === 'function') {
        try {
          const info = await stat(header.cwd)
          if (info.isDirectory()) {
            workspace = await registry.create(header.cwd, entry.workspaceTitle || basename(header.cwd))
          }
        } catch { workspace = null }
      }
    }
    if (!workspace) return
    try {
      if (typeof workspace.detachSession === 'function') {
        try { await workspace.detachSession(entry.id) } catch { /* a missing account is fine */ }
      }
      await workspace.attachSession(entry.id)
    } catch (error) {
      let owner = null
      try {
        owner = typeof registry.resolveBySession === 'function' ? registry.resolveBySession(entry.id) : null
      } catch { owner = null }
      if (!owner) {
        addWarning({
          code: 'workspaceAttach',
          sessionId: entry.id,
          title: entry.title || entry.id,
          detail: sanitizeMessage(errorMessage(error)),
        })
        return
      }
      workspace = owner
    }
    if (typeof registry.unarchiveSession === 'function') {
      try { await registry.unarchiveSession(entry.id) } catch { /* visibility best-effort */ }
    }
  }

  /**
   * Populate DSH's durable projection cache for a freshly restored cold
   * session. The cache backs the sidebar's zero-I/O title and blank-state
   * reads; without it a restored session is listed by its id and recovers its
   * title only after the user opens it once. `prepare` constructs an
   * unentered Session only for this checkpoint and never announces or enters
   * it into the live store.
   */
  async #checkpointRestoredSession(data, entry, addWarning) {
    const sessions = this.#get('sessions')
    const cache = this.#get('sessionProjectionCache')
    if (!sessions || typeof sessions.prepare !== 'function'
      || !cache || typeof cache.write !== 'function') {
      return
    }
    try {
      const prepared = sessions.prepare(data, { mode: 'restore' })
      await cache.write(prepared)
    } catch (error) {
      addWarning({
        code: 'checkpoint',
        sessionId: entry.id,
        title: entry.title || entry.id,
        detail: sanitizeMessage(errorMessage(error)),
      })
    }
  }

  async restoreBackup({ snapshotId, sessionIds, replace = false } = {}) {
    return this.#withLock(async () => {
      const { manifest, dir } = await this.#loadManifest(snapshotId)
      let selected
      if (sessionIds === undefined || sessionIds === null) {
        selected = [...manifest.sessions]
      } else {
        const wanted = normalizeStringIds(sessionIds)
        const wantedSet = new Set(wanted)
        const known = new Set(manifest.sessions.map((item) => item.id))
        const unknown = wanted.filter((id) => !known.has(id))
        if (unknown.length > 0) {
          throw new BackupError(`快照中找不到这些会话：${unknown.slice(0, 3).join('、')}`, 'SESSION_NOT_FOUND', 404)
        }
        selected = manifest.sessions.filter((item) => wantedSet.has(item.id))
      }
      if (selected.length === 0) {
        throw new BackupError('快照中没有可恢复的会话。', 'NO_SESSIONS', 409)
      }
      selected.sort((left, right) => (left.createdAt - right.createdAt) || left.id.localeCompare(right.id))

      // Preflight every selected session and every referenced attachment blob
      // before touching the live store.
      const payloads = new Map()
      for (const entry of selected) {
        let content
        try {
          content = await readFile(resolveInside(dir, entry.file))
        } catch (error) {
          throw new BackupError(`无法读取会话 ${entry.id} 的快照文件，已取消恢复。`, 'SNAPSHOT_CORRUPT', 409, error)
        }
        if (content.length !== entry.sizeBytes || sha256Hex(content) !== entry.sha256) {
          throw new BackupError(`会话 ${entry.id} 的文件完整性校验失败，已取消恢复。`, 'SNAPSHOT_CORRUPT', 409)
        }
        let payload
        try {
          payload = JSON.parse(content.toString('utf8'))
        } catch (error) {
          throw new BackupError(`会话 ${entry.id} 的快照文件不是有效 JSON，已取消恢复。`, 'SNAPSHOT_CORRUPT', 409, error)
        }
        if (!isPlainObject(payload)
          || payload.format !== SESSION_SNAPSHOT_FORMAT
          || payload.version !== 1
          || payload.id !== entry.id
          || !isPlainObject(payload.header)
          || String(payload.header.id) !== entry.id
          || !Array.isArray(payload.events)
          || payload.events.length !== entry.eventCount
          || !Number.isInteger(payload.inheritedEventCount)
          || payload.inheritedEventCount < 0) {
          throw new BackupError(`会话 ${entry.id} 的快照数据格式无效，已取消恢复。`, 'SNAPSHOT_CORRUPT', 409)
        }
        payloads.set(entry.id, payload)
      }

      const attachments = this.#get('attachments')
      const attachmentsByKey = new Map(manifest.attachments.map((item) => [item.key, item]))
      const neededKeys = new Set()
      for (const entry of selected) {
        for (const key of entry.attachmentKeys) neededKeys.add(key)
      }
      const verifiedBlobs = new Set()
      for (const key of neededKeys) {
        const item = attachmentsByKey.get(key)
        if (!item) continue
        if (verifiedBlobs.has(item.blob)) continue
        const blobPath = resolveInside(dir, item.blob)
        let info
        try {
          info = await stat(blobPath)
        } catch (error) {
          throw new BackupError(`快照缺少附件数据（${item.ref?.attachmentId || key}），已取消恢复。`, 'SNAPSHOT_CORRUPT', 409, error)
        }
        if (!info.isFile() || info.size !== item.bytes || await hashFile(blobPath) !== item.sha256) {
          throw new BackupError(`附件 ${item.ref?.attachmentId || key} 的完整性校验失败，已取消恢复。`, 'SNAPSHOT_CORRUPT', 409)
        }
        verifiedBlobs.add(item.blob)
      }

      const persistence = this.#require('sessionPersistence', '会话持久化服务不可用，无法恢复备份。')
      const sessionData = this.#require('sessionData', '会话数据服务不可用，无法恢复备份。')
      let currentList
      try {
        currentList = await persistence.list()
      } catch (error) {
        throw new BackupError('无法读取当前会话列表。', 'LIST_FAILED', 503, error)
      }
      const existingIds = new Set(currentList.map((item) => String(item.header.id)))
      const liveStore = this.#get('sessions')
      const liveIds = new Set()
      if (liveStore && typeof liveStore.list === 'function') {
        try {
          for (const item of liveStore.list()) liveIds.add(String(item.id))
        } catch { /* fall through to reservation refusal */ }
      }
      const replaceExisting = replace === true
      const restoreList = []
      const skipped = []
      const failed = []
      const restored = []
      const warnings = []
      const warningSeen = new Set()
      const addWarning = (warning) => {
        const key = JSON.stringify(warning)
        if (warningSeen.has(key)) return
        warningSeen.add(key)
        warnings.push(warning)
      }

      for (const entry of selected) {
        if (liveIds.has(entry.id)) {
          skipped.push({ id: entry.id, title: entry.title || '未命名会话', reason: 'live' })
          continue
        }
        if (!existingIds.has(entry.id)) {
          restoreList.push(entry)
          continue
        }
        if (!replaceExisting) {
          skipped.push({ id: entry.id, title: entry.title || '未命名会话', reason: 'exists' })
          continue
        }
        restoreList.push(entry)
      }

      const missingKeys = new Map((manifest.missingAttachments ?? []).map((item) => [item.key, item]))
      for (const entry of restoreList) {
        const payload = payloads.get(entry.id)
        if (existingIds.has(entry.id)) {
          let reservation
          try {
            reservation = await persistence.reserveDeletion(entry.id)
            try {
              await reservation.delete()
            } catch (error) {
              await reservation.release().catch(() => {})
              throw error
            }
          } catch (error) {
            skipped.push({
              id: entry.id,
              title: entry.title || '未命名会话',
              reason: liveIds.has(entry.id) ? 'live' : 'active',
              message: sanitizeMessage(errorMessage(error)),
            })
            continue
          }
        }

        let data
        try {
          data = await sessionData.create(payload.header, {
            seed: payload.events,
            inheritedEventCount: payload.inheritedEventCount,
          })
          await data.flush()
          await this.#checkpointRestoredSession(data, entry, addWarning)
          await data.close()
        } catch (error) {
          try { await data?.close?.() } catch { /* already failing */ }
          failed.push({
            id: entry.id,
            title: entry.title || '未命名会话',
            message: sanitizeMessage(errorMessage(error), '写入会话失败'),
          })
          continue
        }

        for (const key of entry.attachmentKeys) {
          const item = attachmentsByKey.get(key)
          if (!item) {
            addWarning({
              code: 'attachmentMissing',
              sessionId: entry.id,
              title: entry.title || entry.id,
              backupMissing: missingKeys.has(key),
            })
            continue
          }
          try {
            const result = await restoreAttachmentBlob(attachments, item, dir)
            if (!result.ok) {
              addWarning({
                code: 'attachmentRestore',
                sessionId: entry.id,
                title: entry.title || entry.id,
                reason: result.code,
              })
            }
          } catch (error) {
            addWarning({
              code: 'attachmentRestore',
              sessionId: entry.id,
              title: entry.title || entry.id,
              reason: 'write_failed',
              detail: sanitizeMessage(errorMessage(error)),
            })
          }
        }

        try {
          await this.#attachRestoredSession(entry, payload.header, addWarning)
        } catch (error) {
          addWarning({
            code: 'workspaceAttach',
            sessionId: entry.id,
            title: entry.title || entry.id,
            detail: sanitizeMessage(errorMessage(error)),
          })
        }
        restored.push({ id: entry.id, title: entry.title || '未命名会话' })
      }

      const counts = {
        restored: restored.length,
        skipped: skipped.length,
        failed: failed.length,
        warnings: warnings.length,
      }
      let message
      if (restored.length === 0 && failed.length === 0 && skipped.length > 0) {
        message = `没有恢复任何会话：${skipped.length} 个会话已存在或正在运行。`
      } else {
        message = `恢复完成：成功 ${restored.length} 个，跳过 ${skipped.length} 个，失败 ${failed.length} 个。`
      }
      if (warnings.length > 0) message += ` 另有 ${warnings.length} 条提示。`
      return {
        ok: failed.length === 0,
        message,
        snapshotId,
        restored,
        skipped,
        failed,
        warnings,
        counts,
      }
    })
  }

  async deleteBackup({ snapshotId } = {}) {
    const id = assertSnapshotId(snapshotId)
    return this.#withLock(async () => {
      const dir = this.#snapshotDir(id)
      if (!await pathExists(dir)) {
        throw new BackupError('找不到这份备份快照，可能已被删除。', 'SNAPSHOT_NOT_FOUND', 404)
      }
      await rm(dir, { recursive: true, force: true })
      return { ok: true, message: `已删除备份快照 ${id}。`, snapshotId: id }
    })
  }

  #gitSettings(settings = this.getSettings()) {
    const remote = normalizeGitRemote(settings.gitRemote)
    if (remote.length === 0) {
      throw new BackupError('尚未配置 Git 私有仓库地址。', 'GIT_NOT_CONFIGURED', 400)
    }
    const branch = normalizeGitBranch(settings.gitBranch || DEFAULTS.gitBranch)
    const proxy = normalizeGitProxy(settings.gitProxy)
    return { remote, branch, proxy }
  }

  async #verifySnapshotFiles(dir, manifest) {
    for (const session of manifest.sessions) {
      const file = resolveInside(dir, session.file)
      let content
      try {
        content = await readFile(file)
      } catch (error) {
        throw new BackupError(`无法读取快照内会话 ${session.id}。`, 'SNAPSHOT_CORRUPT', 409, error)
      }
      if (content.length !== session.sizeBytes || sha256Hex(content) !== session.sha256) {
        throw new BackupError(`会话 ${session.id} 未通过 SHA-256 校验。`, 'SNAPSHOT_CORRUPT', 409)
      }
    }
    const verifiedBlobs = new Set()
    for (const attachment of manifest.attachments) {
      if (verifiedBlobs.has(attachment.blob)) continue
      const path = resolveInside(dir, attachment.blob)
      let info
      try {
        info = await stat(path)
      } catch (error) {
        throw new BackupError(`快照缺少附件数据（${attachment.ref?.attachmentId || attachment.key}）。`, 'SNAPSHOT_CORRUPT', 409, error)
      }
      if (!info.isFile() || info.size !== attachment.bytes || await hashFile(path) !== attachment.sha256) {
        throw new BackupError(`附件 ${attachment.ref?.attachmentId || attachment.key} 未通过 SHA-256 校验。`, 'SNAPSHOT_CORRUPT', 409)
      }
      verifiedBlobs.add(attachment.blob)
    }
  }

  async #writeSnapshotFiles(sourceDir, manifest, stagingDir) {
    await ensureDir(stagingDir)
    for (const session of manifest.sessions) {
      const destination = resolveInside(stagingDir, session.file)
      await ensureDir(dirname(destination))
      await copyFile(resolveInside(sourceDir, session.file), destination)
    }
    for (const attachment of manifest.attachments) {
      const destination = resolveInside(stagingDir, attachment.blob)
      if (await pathExists(destination)) continue
      await ensureDir(dirname(destination))
      await copyFile(resolveInside(sourceDir, attachment.blob), destination)
    }
    await copyFile(join(sourceDir, 'manifest.json'), join(stagingDir, 'manifest.json'))
  }

  /**
   * Additive push: local snapshots missing from the remote working tree are
   * copied in, but snapshots that already exist only on the remote are kept.
   * A push therefore never erases another device's backups or snapshots
   * pruned locally by the retention policy.
   */
  async #pushToGitLocked(settings = this.getSettings()) {
    const { remote, branch, proxy } = this.#gitSettings(settings)
    const summaries = await this.#listSnapshotSummaries()
    const ids = summaries.filter((item) => item.valid).map((item) => item.id)
    if (ids.length === 0) {
      throw new BackupError('本地没有可推送的快照，请先创建备份。', 'NO_SNAPSHOTS_TO_PUSH', 409)
    }
    let lastError
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const { dir } = await prepareGitWorkdir({ cacheRoot: this.#gitCacheRoot, remote, branch, proxy })
        const remoteSnapshots = join(dir, 'snapshots')
        await ensureDir(remoteSnapshots)
        for (const id of ids) {
          const destination = resolveInside(remoteSnapshots, id)
          if (await pathExists(destination)) continue
          await cp(resolveInside(this.#backupRoot, id), destination, {
            recursive: true,
            force: false,
            errorOnExist: true,
          })
        }
        await writeFile(join(dir, 'README.md'), GIT_README, 'utf8')
        const run = (args) => runGit(args, { cwd: dir, proxy })
        await run(['add', '-A'])
        const status = await run(['status', '--porcelain'])
        let commit = null
        let pushed = false
        if (status.trim().length > 0) {
          await run([
            '-c', 'user.name=DSH Session Backup',
            '-c', 'user.email=dsh-session-backup@localhost',
            'commit', '-q', '-m', `Session backup sync (${ids.length} snapshots)`,
          ])
          commit = (await run(['rev-parse', '--short', 'HEAD'])).trim()
          try {
            await run(['push', '-q', 'origin', `HEAD:refs/heads/${branch}`])
            pushed = true
          } catch (error) {
            if (attempt === 0 && /non-fast-forward|fetch first|rejected|failed to push/iu.test(errorMessage(error))) {
              lastError = error
              continue
            }
            throw error
          }
        }
        return {
          ok: true,
          pushed,
          commit,
          snapshotCount: ids.length,
          remote,
          branch,
          message: pushed
            ? `已推送 ${ids.length} 份快照到 Git 私有仓库（${branch} 分支）。`
            : `Git 私有仓库已是最新，共 ${ids.length} 份本地快照。`,
        }
      } catch (error) {
        lastError = error
        if (attempt === 0 && /non-fast-forward|fetch first|rejected|failed to push/iu.test(errorMessage(error))) continue
        throw error
      }
    }
    throw lastError
  }

  async pushToGit() {
    return this.#withLock(async () => {
      const settings = this.getSettings()
      this.#gitSettings(settings)
      try {
        return await this.#pushToGitLocked(settings)
      } catch (error) {
        if (error instanceof BackupError && [
          'NO_SNAPSHOTS_TO_PUSH', 'GIT_NOT_CONFIGURED', 'INVALID_GIT_REMOTE', 'INVALID_GIT_BRANCH', 'INVALID_GIT_PROXY',
        ].includes(error.code)) throw error
        throw new BackupError(`Git 推送失败：${sanitizeMessage(errorMessage(error))}`, 'GIT_PUSH_FAILED', 502, error)
      }
    })
  }

  async pullFromGit() {
    return this.#withLock(async () => {
      const settings = this.getSettings()
      const { remote, branch, proxy } = this.#gitSettings(settings)
      let work
      try {
        work = await prepareGitWorkdir({ cacheRoot: this.#gitCacheRoot, remote, branch, proxy })
      } catch (error) {
        throw new BackupError(`Git 拉取失败：${sanitizeMessage(errorMessage(error))}`, 'GIT_PULL_FAILED', 502, error)
      }
      const remoteSnapshots = join(work.dir, 'snapshots')
      if (!await pathExists(remoteSnapshots)) {
        return {
          ok: true,
          message: 'Git 私有仓库中还没有快照。',
          pulled: [], skipped: [], invalid: [], remote, branch,
        }
      }
      const entries = await readdir(remoteSnapshots, { withFileTypes: true })
      const pulled = []
      const skipped = []
      const invalid = []
      await ensureDir(this.#backupRoot)
      for (const entry of entries) {
        if (!entry.isDirectory() || !SNAPSHOT_ID_PATTERN.test(entry.name)) continue
        const id = entry.name
        const source = join(remoteSnapshots, id)
        const target = this.#snapshotDir(id)
        if (await pathExists(target)) {
          skipped.push(id)
          continue
        }
        let staging = null
        try {
          let manifest
          try {
            manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'))
          } catch (error) {
            throw new BackupError('快照清单无法读取或不是有效 JSON。', 'SNAPSHOT_CORRUPT', 409, error)
          }
          this.#validateManifest(manifest, id, source)
          await this.#verifySnapshotFiles(source, manifest)
          staging = join(this.#backupRoot, `.staging-pull-${id}-${randomBytes(3).toString('hex')}`)
          await this.#writeSnapshotFiles(source, manifest, staging)
          if (await pathExists(target)) {
            await rm(staging, { recursive: true, force: true })
            staging = null
            skipped.push(id)
            continue
          }
          await rename(staging, target)
          staging = null
          pulled.push(id)
        } catch (error) {
          if (staging !== null) await rm(staging, { recursive: true, force: true }).catch(() => {})
          invalid.push({ id, message: sanitizeMessage(errorMessage(error), '快照校验失败') })
        }
      }
      let message
      if (pulled.length > 0) {
        message = `已从 Git 私有仓库拉取 ${pulled.length} 份快照`
          + (skipped.length > 0 ? `，跳过本地已存在的 ${skipped.length} 份` : '')
          + (invalid.length > 0 ? `，${invalid.length} 份未通过校验被忽略` : '') + '。'
      } else if (invalid.length > 0) {
        message = `Git 私有仓库中的 ${invalid.length} 份快照未通过校验，未拉取任何快照。`
      } else if (skipped.length > 0) {
        message = '本地已包含 Git 私有仓库中的全部快照。'
      } else {
        message = 'Git 私有仓库中还没有快照。'
      }
      return { ok: invalid.length === 0, message, pulled, skipped, invalid, remote, branch }
    })
  }

  async updateSettings(patch = {}) {
    const current = this.getSettings()
    const next = { ...current }
    if (patch.autoBackupMinutes !== undefined) {
      next.autoBackupMinutes = normalizeInteger(patch.autoBackupMinutes, '自动备份间隔', 0, AUTO_BACKUP_MIN_MAX)
    }
    if (patch.maxSnapshots !== undefined) {
      next.maxSnapshots = normalizeInteger(patch.maxSnapshots, '最多保留快照数', MAX_SNAPSHOTS_MIN, MAX_SNAPSHOTS_MAX)
    }
    if (patch.gitRemote !== undefined) {
      next.gitRemote = normalizeGitRemote(patch.gitRemote)
    }
    if (patch.gitBranch !== undefined) {
      next.gitBranch = normalizeGitBranch(patch.gitBranch)
    }
    if (patch.gitAutoPush !== undefined) {
      if (typeof patch.gitAutoPush !== 'boolean') {
        throw new BackupError('自动推送开关必须是布尔值。', 'INVALID_ARGUMENT', 400)
      }
      next.gitAutoPush = patch.gitAutoPush
    }
    if (patch.gitProxy !== undefined) {
      next.gitProxy = normalizeGitProxy(patch.gitProxy)
    }
    if (patch.gitAutoPush === true && String(next.gitRemote).trim().length === 0) {
      throw new BackupError('启用自动推送前请先填写 Git 私有仓库地址。', 'INVALID_ARGUMENT', 400)
    }
    if (String(next.gitRemote).trim().length === 0) next.gitAutoPush = false
    next.gitBranch = normalizeGitBranch(next.gitBranch)
    const hasPatch = ['autoBackupMinutes', 'maxSnapshots', 'gitRemote', 'gitBranch', 'gitAutoPush', 'gitProxy']
      .some((key) => patch[key] !== undefined)
    if (!hasPatch) {
      throw new BackupError('没有需要保存的设置。', 'INVALID_ARGUMENT', 400)
    }
    return this.#withLock(async () => {
      const entry = this.#ctx?.fiber?.entry
      const editor = this.#get('configEditor')
      if (!entry || !editor || typeof editor.edit !== 'function') {
        throw new BackupError('当前部署不支持在界面中修改设置，请在 profile 的 cordis.patch.yml 中配置 session-backup。', 'SETTINGS_UNAVAILABLE', 503)
      }
      await editor.edit(entry, (raw) => ({
        ...raw,
        autoBackupMinutes: next.autoBackupMinutes,
        maxSnapshots: next.maxSnapshots,
        gitRemote: next.gitRemote,
        gitBranch: next.gitBranch,
        gitAutoPush: next.gitAutoPush,
        gitProxy: next.gitProxy,
      }))
      return { ok: true, message: '设置已保存。', settings: this.getSettings() }
    })
  }

  async runAutoBackupIfDue(now = Date.now()) {
    if (this.#autoBusy) return null
    const settings = this.getSettings()
    if (settings.autoBackupMinutes <= 0) return null
    const intervalMs = settings.autoBackupMinutes * 60 * 1000
    if (this.#lastAutoAttemptAt !== null
      && now - this.#lastAutoAttemptAt < Math.min(intervalMs, AUTO_RETRY_FLOOR_MS)) {
      return null
    }
    let summaries
    try {
      summaries = await this.#listSnapshotSummaries()
    } catch (error) {
      this.#lastAutoError = sanitizeMessage(errorMessage(error))
      return null
    }
    const latest = summaries.find((item) => item.valid)
    if (latest && now - latest.createdAtMs < intervalMs) return null
    this.#autoBusy = true
    this.#lastAutoAttemptAt = now
    try {
      const result = await this.createBackup({ trigger: 'auto', prune: true })
      this.#lastAutoError = null
      this.#log('info', `[session-backup] ${result.message}`)
      return result
    } catch (error) {
      this.#lastAutoError = sanitizeMessage(errorMessage(error), '自动备份失败')
      this.#log('warn', `[session-backup] 自动备份失败：${this.#lastAutoError}`)
      return null
    } finally {
      this.#autoBusy = false
    }
  }
}
