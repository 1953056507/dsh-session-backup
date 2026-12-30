import Schema from '@deepseek-ai/schemastery'
import {
  AUTO_BACKUP_MIN_MAX,
  DEFAULTS,
  MAX_SNAPSHOTS_MAX,
  MAX_SNAPSHOTS_MIN,
} from './lib/config.js'
import { SessionBackupService, PLUGIN_VERSION } from './lib/service.js'
import { API_PATHS, createHttpHandler } from './lib/api.js'
import { createSessionBackupTool } from './lib/tools.js'

/** Validated plugin configuration. Volatile fields can be changed by the UI without a restart. */
export const Config = Schema.object({
  backupDir: Schema.string().default(DEFAULTS.backupDir),
  autoBackupMinutes: Schema.number()
    .step(1)
    .min(0)
    .max(AUTO_BACKUP_MIN_MAX)
    .default(DEFAULTS.autoBackupMinutes)
    .volatile(),
  maxSnapshots: Schema.number()
    .step(1)
    .min(MAX_SNAPSHOTS_MIN)
    .max(MAX_SNAPSHOTS_MAX)
    .default(DEFAULTS.maxSnapshots)
    .volatile(),
  gitRemote: Schema.string().default(DEFAULTS.gitRemote).volatile(),
  gitBranch: Schema.string().default(DEFAULTS.gitBranch).volatile(),
  gitAutoPush: Schema.boolean().default(DEFAULTS.gitAutoPush).volatile(),
  gitProxy: Schema.string().default(DEFAULTS.gitProxy).volatile(),
})

export { DEFAULTS }
export { SessionBackupService, PLUGIN_VERSION }
export { API_PATHS, createHttpHandler } from './lib/api.js'
export { createSessionBackupTool } from './lib/tools.js'

export const name = 'session-backup'
export const inject = ['tools', 'sessionPersistence', 'sessionData']

const AUTO_CHECK_INTERVAL_MS = 30 * 1000
const AUTO_FIRST_CHECK_MS = 5 * 1000

export function apply(ctx, config = {}) {
  const service = new SessionBackupService(ctx, config)
  const logger = {
    error(message) {
      try {
        if (typeof ctx.logger?.error === 'function') ctx.logger.error(message)
        else console.error(message)
      } catch { /* logging is best-effort */ }
    },
  }

  const tool = createSessionBackupTool(service)
  ctx.effect(() => ctx.tools.register(tool), `session-backup: ${tool.name}`)

  // Auto-backup checks live configuration every tick. Volatile settings take
  // effect without reloading the plugin; 0 disables the timer's work.
  ctx.effect(() => {
    let disposed = false
    let timer = null
    let running = false
    const schedule = (delay) => {
      if (disposed) return
      timer = setTimeout(() => { void tick() }, delay)
      if (typeof timer?.unref === 'function') timer.unref()
    }
    const tick = async () => {
      if (disposed || running) return
      running = true
      try {
        await service.runAutoBackupIfDue()
      } catch {
        // runAutoBackupIfDue records its own diagnostics in state.
      } finally {
        running = false
        if (!disposed) schedule(AUTO_CHECK_INTERVAL_MS)
      }
    }
    schedule(AUTO_FIRST_CHECK_MS)
    return () => {
      disposed = true
      if (timer !== null) clearTimeout(timer)
    }
  }, 'session-backup: auto backup timer')

  // The HTTP surface is optional so the Host half still provides the agent
  // tool in headless profiles without a WebServer.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const handler = createHttpHandler(service, { logger })
      const disposers = []
      try {
        for (const path of Object.values(API_PATHS)) {
          disposers.push(webCtx.webServer.register({ kind: 'exact', path, handler }))
        }
      } catch (error) {
        for (const dispose of disposers) {
          try { dispose?.() } catch { /* ignore rollback cleanup */ }
        }
        throw error
      }
      return () => {
        for (const dispose of disposers) {
          try { dispose?.() } catch { /* ignore */ }
        }
      }
    }, 'session-backup: HTTP routes')
  })
}
