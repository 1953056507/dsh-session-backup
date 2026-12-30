import { createHash } from 'node:crypto'
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function titleEvent(seq, title, time = 1_800_000_000_000 + seq) {
  return { type: 'session/title', seq, time, data: { title, messageSeqs: [], source: { kind: 'fallback' } } }
}

export function userMessageEvent(seq, content, time = 1_800_000_000_000 + seq) {
  return {
    type: 'user/message',
    seq,
    time,
    data: {
      turn: 1,
      content,
      source: { kind: 'user' },
      role: 'user',
      id: `message-${seq}`,
    },
    surfaceOp: 'append',
  }
}

export function createFixture({ config = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dshsb-test-'))
  const backupDir = join(root, 'backups')
  const attachmentRoot = join(root, 'attachments', 'v1')
  const sessions = new Map()
  const live = new Set()
  const workspaces = new Map()
  const workspacePaths = new Map()
  const unarchived = []
  let workspaceSequence = 0
  let createdSessionCount = 0

  const configObject = {
    backupDir,
    autoBackupMinutes: 0,
    maxSnapshots: 20,
    gitRemote: '',
    gitBranch: 'main',
    gitAutoPush: false,
    gitProxy: '',
    ...config,
  }
  const entry = { id: 'session-backup', name: 'dsh-session-backup' }

  const imagePath = (ref) => {
    const digest = String(ref.attachmentId).replace(/^sha256:/u, '')
    return join(attachmentRoot, 'objects', digest.slice(0, 2), digest)
  }
  const fileAlias = (ref) => {
    const digest = String(ref.attachmentId).replace(/^sha256:/u, '')
    return join(attachmentRoot, 'files', digest.slice(0, 2), digest, ref.name)
  }
  const fileObject = (ref) => {
    const digest = String(ref.attachmentId).replace(/^sha256:/u, '')
    return join(attachmentRoot, 'file-objects', digest.slice(0, 2), digest)
  }

  const attachments = {
    imageHostPath: imagePath,
    fileHostPath: fileAlias,
    async readImage(ref) {
      const path = imagePath(ref)
      let data
      try {
        data = readFileSync(path)
      } catch {
        throw Object.assign(new Error('image attachment missing'), { code: 'ATTACHMENT_NOT_FOUND' })
      }
      return { data: new Uint8Array(data) }
    },
    async *readFileStream(ref) {
      const path = fileAlias(ref)
      let data
      try {
        data = readFileSync(path)
      } catch {
        throw Object.assign(new Error('file attachment missing'), { code: 'ATTACHMENT_NOT_FOUND' })
      }
      const half = Math.max(1, Math.floor(data.length / 2))
      yield new Uint8Array(data.subarray(0, half))
      if (data.length > half) yield new Uint8Array(data.subarray(half))
    },
    seedImage(data, mediaType = 'image/png') {
      const buffer = Buffer.from(data)
      const digest = sha256(buffer)
      const ref = {
        attachmentId: `sha256:${digest}`,
        mediaType,
        bytes: buffer.length,
        width: 16,
        height: 16,
      }
      const path = imagePath(ref)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, buffer)
      return ref
    },
    seedFile(name, data) {
      const buffer = Buffer.from(data)
      const digest = sha256(buffer)
      const ref = { attachmentId: `sha256:${digest}`, name, bytes: buffer.length }
      for (const path of [fileObject(ref), fileAlias(ref)]) {
        mkdirSync(dirname(path), { recursive: true })
        writeFileSync(path, buffer)
      }
      return ref
    },
    removeImage(ref) {
      rmSync(imagePath(ref), { force: true })
    },
    removeFile(ref) {
      rmSync(fileAlias(ref), { force: true })
      rmSync(fileObject(ref), { force: true })
    },
    imagePath,
    fileAlias,
    fileObject,
  }

  const sessionPersistence = {
    async list() {
      return [...sessions.values()].map((item) => ({
        header: clone(item.header),
        revision: 'fixture',
        eventCount: item.events.length,
        sizeBytes: 0,
        formatStatus: 'current',
      }))
    },
    async stat(id) {
      const item = sessions.get(id)
      if (!item) return undefined
      return { header: clone(item.header), revision: 'fixture', eventCount: item.events.length, sizeBytes: 0 }
    },
    async open(id) {
      const item = sessions.get(id)
      if (!item) throw Object.assign(new Error(`missing session ${id}`), { name: 'SessionPersistenceNotFoundError' })
      return {
        header: clone(item.header),
        inheritedEventCount: item.inheritedEventCount,
        async read() { return { events: clone(item.events) } },
        async close() {},
        async append() {},
        async flush() {},
      }
    },
    async reserveDeletion(id) {
      if (live.has(id)) throw new Error('session is owned by a live writer')
      return {
        async delete() { sessions.delete(id) },
        async release() {},
      }
    },
    async flush() {},
  }

  const sessionQuery = {
    async readSession(id) {
      const item = sessions.get(id)
      if (!item) throw Object.assign(new Error(`missing session ${id}`), { code: 'SESSION_QUERY_SESSION_NOT_FOUND' })
      return {
        session: clone(item.header),
        inheritedEventCount: item.inheritedEventCount,
        events: clone(item.events),
      }
    },
  }

  const sessionData = {
    async create(header, options = {}) {
      if (sessions.has(header.id)) throw new Error(`session ${header.id} already exists`)
      const data = {
        header: clone(header),
        inheritedEventCount: options.inheritedEventCount ?? 0,
        events: clone(options.seed ?? []),
        flushed: false,
      }
      return {
        async flush() {
          if (data.flushed) return
          if (sessions.has(header.id)) throw new Error(`session ${header.id} already exists`)
          sessions.set(header.id, data)
          data.flushed = true
        },
        async close() {},
        append() {},
      }
    },
  }

  const sessionsService = {
    list() { return [...live].map((id) => ({ id })) },
    get(id) { return live.has(id) ? { id, status: 'idle' } : undefined },
    async flush() {},
  }

  function createWorkspace(id, path, title, sessionIds = []) {
    const workspace = {
      id,
      title,
      defaultEnvironmentId: `env-${id}`,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sessionIds: [...sessionIds],
      async detachSession(sessionId) {
        this.sessionIds = this.sessionIds.filter((item) => item !== sessionId)
      },
      async attachSession(sessionId) {
        if (!sessions.has(sessionId)) throw new Error(`unknown session ${sessionId}`)
        for (const other of workspaces.values()) {
          if (other.id !== this.id && other.sessionIds.includes(sessionId)) {
            throw new Error('WORKSPACE_SESSION_OWNED')
          }
        }
        this.sessionIds = [sessionId, ...this.sessionIds.filter((item) => item !== sessionId)]
      },
    }
    workspaces.set(id, workspace)
    workspacePaths.set(workspace.defaultEnvironmentId, path)
    return workspace
  }

  function addWorkspace(id, path, title = basename(path), sessionIds = []) {
    return createWorkspace(id, path, title, sessionIds)
  }

  const workspaceRegistry = {
    environments: {
      mainDirectory(environmentId) { return workspacePaths.get(environmentId) },
    },
    list() { return [...workspaces.values()] },
    get(id) { return workspaces.get(id) },
    resolveByPath(path) { return [...workspaces.values()].find((ws) => workspacePaths.get(ws.defaultEnvironmentId) === path) ?? null },
    resolveBySession(sessionId) { return [...workspaces.values()].find((ws) => ws.sessionIds.includes(sessionId)) ?? null },
    async create(path, title) {
      const existing = workspaceRegistry.resolveByPath(path)
      if (existing) return existing
      workspaceSequence += 1
      return createWorkspace(`ws-created-${workspaceSequence}`, path, title ?? basename(path), [])
    },
    async unarchiveSession(sessionId) { unarchived.push(sessionId) },
  }

  const services = {
    sessionPersistence,
    sessionQuery,
    sessionData,
    sessions: sessionsService,
    attachments,
    workspaceRegistry,
  }

  const configEditor = {
    async edit(entryArg, change) {
      if (entryArg !== entry) throw new Error('unexpected config entry')
      const next = change({ ...configObject })
      Object.assign(configObject, next)
    },
  }
  services.configEditor = configEditor

  const logs = []
  const ctx = {
    get(name) { return services[name] },
    logger: {
      info(message) { logs.push({ level: 'info', message }) },
      warn(message) { logs.push({ level: 'warn', message }) },
      error(message) { logs.push({ level: 'error', message }) },
    },
    fiber: { entry },
  }

  function addSession(id, options = {}) {
    createdSessionCount += 1
    const createdAt = options.createdAt ?? 1_800_000_000_000 + createdSessionCount * 1000
    const header = {
      version: 4,
      id,
      createdAt,
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'standard',
      ...(options.header ?? {}),
    }
    const events = options.events ? clone(options.events) : []
    if (options.title) events.push(titleEvent(events.length, options.title, createdAt + events.length + 1))
    sessions.set(id, { header, inheritedEventCount: options.inheritedEventCount ?? 0, events })
    return sessions.get(id)
  }

  return {
    root,
    backupDir,
    attachmentRoot,
    sessions,
    live,
    workspaces,
    workspaceRegistry,
    unarchived,
    services,
    attachments,
    config: configObject,
    entry,
    ctx,
    logs,
    addSession,
    addWorkspace,
    removeSession(id) { sessions.delete(id) },
    setLive(id, value = true) {
      if (value) live.add(id)
      else live.delete(id)
    },
    cleanup() {
      const forceRemove = (path) => {
        try { chmodSync(path, 0o666) } catch { /* missing or already writable */ }
        let info
        try { info = lstatSync(path) } catch { return }
        if (info.isDirectory()) {
          for (const entry of readdirSync(path)) forceRemove(join(path, entry))
        }
        try { rmSync(path, { recursive: true, force: true }) } catch { /* best-effort test cleanup */ }
      }
      forceRemove(root)
    },
  }
}
