import { BackupError, errorMessage, sanitizeMessage } from './util.js'

export const API_BASE = '/session-backup/api'
export const API_PATHS = Object.freeze({
  state: `${API_BASE}/state`,
  snapshot: `${API_BASE}/snapshot`,
  create: `${API_BASE}/create`,
  restore: `${API_BASE}/restore`,
  delete: `${API_BASE}/delete`,
  settings: `${API_BASE}/settings`,
  gitPush: `${API_BASE}/git/push`,
  gitPull: `${API_BASE}/git/pull`,
})

const MAX_BODY_BYTES = 64 * 1024

function sendJson(res, status, payload) {
  if (res.writableEnded || res.destroyed) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  res.end(body)
}

function readJsonBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers?.['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
      reject(new BackupError('请求内容过大。', 'BODY_TOO_LARGE', 413))
      return
    }
    const chunks = []
    let total = 0
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on('data', (chunk) => {
      if (settled) return
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += buffer.length
      if (total > limit) {
        fail(new BackupError('请求内容过大。', 'BODY_TOO_LARGE', 413))
        return
      }
      chunks.push(buffer)
    })
    req.on('error', (error) => fail(error))
    req.on('end', () => {
      if (settled) return
      settled = true
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text.length === 0) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new BackupError('请求 JSON 必须是对象。', 'INVALID_JSON', 400))
          return
        }
        resolve(parsed)
      } catch {
        reject(new BackupError('请求 JSON 格式无效。', 'INVALID_JSON', 400))
      }
    })
  })
}

function requireMethod(req, expected) {
  const method = String(req.method ?? 'GET').toUpperCase()
  if (method !== expected) {
    throw new BackupError(`不支持的请求方法：${method}`, 'METHOD_NOT_ALLOWED', 405)
  }
}

/**
 * HTTP adapter for the Plugins-page tab. The routes are registered on DSH's
 * authenticated WebServer, so only an admitted owner page reaches them. The
 * handler never accepts arbitrary paths and reuses the same service methods
 * as the agent tool.
 */
export function createHttpHandler(service, { logger } = {}) {
  return async function sessionBackupHttp(req, res) {
    let url
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1')
    } catch {
      sendJson(res, 400, { ok: false, message: '请求地址无效。' })
      return
    }
    try {
      switch (url.pathname) {
        case API_PATHS.state: {
          requireMethod(req, 'GET')
          sendJson(res, 200, await service.state())
          return
        }
        case API_PATHS.snapshot: {
          requireMethod(req, 'GET')
          const snapshotId = url.searchParams.get('id') ?? url.searchParams.get('snapshotId') ?? ''
          sendJson(res, 200, await service.inspectBackup({ snapshotId }))
          return
        }
        case API_PATHS.create: {
          requireMethod(req, 'POST')
          const body = await readJsonBody(req)
          sendJson(res, 200, await service.createBackup({ note: body.note, trigger: 'manual' }))
          return
        }
        case API_PATHS.restore: {
          requireMethod(req, 'POST')
          const body = await readJsonBody(req)
          sendJson(res, 200, await service.restoreBackup({
            snapshotId: body.snapshotId,
            sessionIds: body.sessionIds,
            replace: body.replace === true,
          }))
          return
        }
        case API_PATHS.delete: {
          requireMethod(req, 'POST')
          const body = await readJsonBody(req)
          sendJson(res, 200, await service.deleteBackup({ snapshotId: body.snapshotId }))
          return
        }
        case API_PATHS.settings: {
          requireMethod(req, 'POST')
          const body = await readJsonBody(req)
          sendJson(res, 200, await service.updateSettings({
            autoBackupMinutes: body.autoBackupMinutes,
            maxSnapshots: body.maxSnapshots,
            gitRemote: body.gitRemote,
            gitBranch: body.gitBranch,
            gitAutoPush: body.gitAutoPush,
            gitProxy: body.gitProxy,
          }))
          return
        }
        case API_PATHS.gitPush: {
          requireMethod(req, 'POST')
          await readJsonBody(req)
          sendJson(res, 200, await service.pushToGit())
          return
        }
        case API_PATHS.gitPull: {
          requireMethod(req, 'POST')
          await readJsonBody(req)
          sendJson(res, 200, await service.pullFromGit())
          return
        }
        default:
          sendJson(res, 404, { ok: false, message: '未知的备份接口。' })
      }
    } catch (error) {
      const status = error instanceof BackupError && Number.isInteger(error.statusCode)
        ? error.statusCode
        : 500
      if (status >= 500) {
        try { logger?.error?.(`[session-backup] HTTP 请求失败：${sanitizeMessage(errorMessage(error))}`) } catch { /* ignore */ }
      }
      let message
      if (error instanceof BackupError) message = error.message
      else if (status === 500) message = '备份操作失败，请稍后重试或查看 DSH 日志。'
      else message = sanitizeMessage(errorMessage(error), '请求失败')
      if (status === 405) {
        res.setHeader?.('allow', url.pathname === API_PATHS.snapshot || url.pathname === API_PATHS.state ? 'GET' : 'POST')
      }
      sendJson(res, status, {
        ok: false,
        message,
        ...(error instanceof BackupError ? { code: error.code } : {}),
      })
    }
  }
}
