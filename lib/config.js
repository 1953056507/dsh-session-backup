export const DEFAULTS = Object.freeze({
  backupDir: '',
  autoBackupMinutes: 0,
  maxSnapshots: 20,
  gitRemote: '',
  gitBranch: 'main',
  gitAutoPush: false,
  gitProxy: '',
})

export const AUTO_BACKUP_MIN_MAX = 10080
export const AUTO_BACKUP_MAX_MIN = 1
export const MAX_SNAPSHOTS_MIN = 1
export const MAX_SNAPSHOTS_MAX = 200

/**
 * Loader wraps volatile fields as live value references (`{ get() }`).
 * Plain test configs and non-volatile fields pass through unchanged.
 */
export function readConfigValue(value, fallback) {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
    const current = value.get()
    return current === undefined ? fallback : current
  }
  return value === undefined ? fallback : value
}
