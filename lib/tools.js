import { BackupError, errorMessage, sanitizeMessage } from './util.js'

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    ok: { type: 'boolean' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
}

function messageOnly(_args, value) {
  return [{ type: 'text', text: String(value?.message ?? '') }]
}

function failed(error) {
  if (error instanceof BackupError) return { ok: false, message: error.message }
  return { ok: false, message: `会话备份操作失败：${sanitizeMessage(errorMessage(error))}` }
}

export function createSessionBackupTool(service) {
  return {
    name: 'session_backup',
    host: 'independent',
    description: [
      '创建、查看、恢复或删除 DSH 本地会话备份快照。',
      'Backups include complete session logs, titles, workspace ownership metadata and referenced images/files.',
      'Actions: status, create, list, inspect, restore, delete.',
      'Also supports push_git and pull_git when a private Git repository is configured; backups push automatically when gitAutoPush is enabled.',
      'Use create/list/inspect/status for ordinary requests; restore must be explicitly requested by the user; delete permanently removes a snapshot.',
      'Restore skips sessions that already exist unless replace=true; live/running sessions are never overwritten.',
      'To find a snapshot to restore, call list or inspect first; never guess a snapshotId.',
    ].join(' '),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'create', 'list', 'inspect', 'restore', 'delete', 'push_git', 'pull_git'],
          description: '要执行的备份操作。',
        },
        snapshotId: {
          type: 'string',
          description: '快照 ID；inspect、restore、delete 必填，可从 list 或 status 获得。',
        },
        sessionIds: {
          type: 'array',
          items: { type: 'string' },
          description: '可选：create 只备份这些会话；restore 只恢复这些会话。省略表示全部。',
        },
        replace: {
          type: 'boolean',
          description: '仅 restore：true 时替换已存在且未在运行的会话；默认 false，只恢复缺失会话。',
        },
        note: {
          type: 'string',
          description: '仅 create：可选备注，最多 160 个字符。',
        },
        limit: {
          type: 'integer',
          description: '仅 list：最多返回多少份快照，1–100，默认 20。',
        },
      },
      required: ['action'],
    },
    output: {
      schema: OUTPUT_SCHEMA,
      render: messageOnly,
    },
    async execute(args = {}) {
      try {
        switch (args.action) {
          case 'status': {
            const result = await service.state()
            const { settings, current, stats } = result
            return {
              ...result,
              message: `当前有 ${current.sessionCount} 个会话，${stats.snapshotCount} 份有效备份快照，备份共占用 ${stats.totalBytes} 字节。备份目录：${result.backupDir}；自动备份间隔 ${settings.autoBackupMinutes} 分钟（0 为关闭）；最多保留 ${settings.maxSnapshots} 份。${settings.gitRemote ? `Git 私有仓库：${settings.gitRemote}（${settings.gitBranch}，自动推送${settings.gitAutoPush ? '开' : '关'}）。` : 'Git 私有仓库尚未配置。'}`,
            }
          }
          case 'create':
            return await service.createBackup({
              sessionIds: args.sessionIds,
              note: args.note,
              trigger: 'manual',
            })
          case 'list':
            return await service.listBackups({ limit: args.limit ?? 20 })
          case 'inspect':
            if (typeof args.snapshotId !== 'string' || args.snapshotId.length === 0) {
              throw new BackupError('inspect 需要 snapshotId。', 'INVALID_ARGUMENT', 400)
            }
            return await service.inspectBackup({ snapshotId: args.snapshotId })
          case 'restore':
            if (typeof args.snapshotId !== 'string' || args.snapshotId.length === 0) {
              throw new BackupError('restore 需要 snapshotId。', 'INVALID_ARGUMENT', 400)
            }
            return await service.restoreBackup({
              snapshotId: args.snapshotId,
              sessionIds: args.sessionIds,
              replace: args.replace === true,
            })
          case 'delete':
            if (typeof args.snapshotId !== 'string' || args.snapshotId.length === 0) {
              throw new BackupError('delete 需要 snapshotId。', 'INVALID_ARGUMENT', 400)
            }
            return await service.deleteBackup({ snapshotId: args.snapshotId })
          case 'push_git':
            return await service.pushToGit()
          case 'pull_git':
            return await service.pullFromGit()
          default:
            throw new BackupError(`未知的 action：${String(args.action)}`, 'INVALID_ARGUMENT', 400)
        }
      } catch (error) {
        return failed(error)
      }
    },
  }
}
