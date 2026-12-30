import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { SessionBackupService } from '../lib/service.js'
import { BackupError } from '../lib/util.js'
import { createSessionBackupTool } from '../lib/tools.js'
import { createFixture, userMessageEvent } from './helpers.js'

function makeService(fixture) {
  return new SessionBackupService(fixture.ctx, fixture.config, {
    backupDir: fixture.backupDir,
    version: '1.0.0-test',
    gitCacheDir: join(fixture.root, 'git-cache'),
  })
}

test('createBackup snapshots sessions, workspace metadata, image and file attachments, then restore rebuilds them', async () => {
  const fixture = createFixture()
  try {
    const image = fixture.attachments.seedImage(Buffer.from('fake-png-bytes-for-backup'))
    const file = fixture.attachments.seedFile('notes.txt', Buffer.from('hello attachment backup'))
    const events = [
      userMessageEvent(0, [
        { type: 'text', text: 'see attached files' },
        { type: 'image', attachment: image },
        { type: 'file', attachment: file },
      ]),
    ]
    const alphaDir = join(fixture.root, 'alpha')
    const betaDir = join(fixture.root, 'beta')
    mkdirSync(alphaDir)
    mkdirSync(betaDir)
    fixture.addSession('session-one', { title: 'First session', cwd: alphaDir, events })
    fixture.addWorkspace('ws-alpha', alphaDir, 'Alpha', ['session-one'])
    fixture.addSession('session-two', { title: 'Second session', cwd: betaDir })
    const service = makeService(fixture)

    const created = await service.createBackup({ note: 'before cleanup' })
    assert.equal(created.ok, true)
    assert.equal(created.snapshot.sessionCount, 2)
    assert.equal(created.snapshot.attachmentCount, 2)
    assert.equal(created.snapshot.missingAttachmentCount, 0)
    assert.equal(created.snapshot.note, 'before cleanup')
    const snapshotId = created.snapshot.id
    const manifestPath = join(fixture.backupDir, snapshotId, 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    assert.equal(manifest.sessions[0].workspaceId, 'ws-alpha')
    assert.equal(manifest.sessions[0].title, 'First session')
    assert.equal(manifest.sessions[1].workspaceId, null)
    assert.equal(manifest.attachments.length, 2)
    for (const attachment of manifest.attachments) {
      assert.equal(existsSync(join(fixture.backupDir, snapshotId, attachment.blob)), true)
    }

    const inspected = await service.inspectBackup({ snapshotId })
    assert.equal(inspected.sessions.length, 2)
    assert.equal(inspected.sessions.every((session) => session.exists), true)
    assert.equal(inspected.sessions.every((session) => session.live === false), true)

    // Simulate a loss of all sessions, workspace accounting, and attachment bytes.
    fixture.sessions.clear()
    fixture.workspaces.get('ws-alpha').sessionIds = []
    fixture.attachments.removeImage(image)
    fixture.attachments.removeFile(file)
    assert.equal(existsSync(fixture.attachments.imagePath(image)), false)
    assert.equal(existsSync(fixture.attachments.fileAlias(file)), false)

    const restored = await service.restoreBackup({ snapshotId })
    assert.equal(restored.ok, true, restored.message)
    assert.equal(restored.counts.restored, 2)
    assert.equal(restored.counts.failed, 0)
    assert.deepEqual(new Set(restored.restored.map((item) => item.id)), new Set(['session-one', 'session-two']))
    assert.equal(fixture.sessions.get('session-one').events[0].data.content[1].attachment.attachmentId, image.attachmentId)
    assert.equal(fixture.sessions.get('session-one').events[0].data.content[2].attachment.name, 'notes.txt')
    assert.notEqual(fixture.sessions.get('session-one').header.createdAt, undefined)

    // Original workspace is reused, and a missing workspace is recreated from cwd.
    assert.equal(fixture.workspaces.get('ws-alpha').sessionIds.includes('session-one'), true)
    const betaWorkspace = fixture.workspaceRegistry.resolveBySession('session-two')
    assert.ok(betaWorkspace)
    assert.equal(betaWorkspace.title, 'beta')
    assert.equal(betaWorkspace.sessionIds.includes('session-two'), true)
    assert.deepEqual(fixture.unarchived.sort(), ['session-one', 'session-two'])

    // Both the image and the file alias/canonical objects are restored byte-for-byte.
    assert.equal(readFileSync(fixture.attachments.imagePath(image)).toString(), 'fake-png-bytes-for-backup')
    assert.equal(readFileSync(fixture.attachments.fileAlias(file)).toString(), 'hello attachment backup')
    assert.equal(readFileSync(fixture.attachments.fileObject(file)).toString(), 'hello attachment backup')
    assert.equal((await service.inspectBackup({ snapshotId })).sessions.every((session) => session.exists), true)
  } finally {
    fixture.cleanup()
  }
})

test('restore skips existing sessions by default and never overwrites a live session', async () => {
  const fixture = createFixture()
  try {
    fixture.addSession('session-keep', { title: 'Original', events: [userMessageEvent(0, [{ type: 'text', text: 'v1' }])] })
    const service = makeService(fixture)
    const created = await service.createBackup()
    const snapshotId = created.snapshot.id

    // Change the current log; a default restore must leave it untouched.
    fixture.sessions.get('session-keep').events[0].data.content[0].text = 'v2-current'
    let result = await service.restoreBackup({ snapshotId })
    assert.equal(result.ok, true)
    assert.equal(result.counts.restored, 0)
    assert.equal(result.counts.skipped, 1)
    assert.equal(result.skipped[0].reason, 'exists')
    assert.equal(fixture.sessions.get('session-keep').events[0].data.content[0].text, 'v2-current')

    // A live session is protected even when replacement was explicitly requested.
    fixture.setLive('session-keep', true)
    result = await service.restoreBackup({ snapshotId, replace: true })
    assert.equal(result.ok, true)
    assert.equal(result.counts.restored, 0)
    assert.equal(result.skipped[0].reason, 'live')
    assert.equal(fixture.sessions.get('session-keep').events[0].data.content[0].text, 'v2-current')

    // An idle existing session may be replaced when requested.
    fixture.setLive('session-keep', false)
    result = await service.restoreBackup({ snapshotId, replace: true })
    assert.equal(result.ok, true, result.message)
    assert.equal(result.counts.restored, 1)
    assert.equal(fixture.sessions.get('session-keep').events[0].data.content[0].text, 'v1')
    assert.equal(fixture.sessions.get('session-keep').events[0].type, 'user/message')
  } finally {
    fixture.cleanup()
  }
})

test('restore preflights every checksum before modifying anything', async () => {
  const fixture = createFixture()
  try {
    const image = fixture.attachments.seedImage(Buffer.from('image-payload'))
    fixture.addSession('session-a', {
      title: 'A',
      events: [userMessageEvent(0, [{ type: 'text', text: 'a' }, { type: 'image', attachment: image }])],
    })
    fixture.addSession('session-b', { title: 'B', events: [userMessageEvent(0, [{ type: 'text', text: 'b' }])] })
    const service = makeService(fixture)
    const created = await service.createBackup()
    const snapshotId = created.snapshot.id
    const dir = join(fixture.backupDir, snapshotId)
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))

    // session-a is present and would be replaced; session-b is missing and would be restored.
    fixture.removeSession('session-b')
    fixture.sessions.get('session-a').events[0].data.content[0].text = 'newer-current'
    const bEntry = manifest.sessions.find((item) => item.id === 'session-b')
    writeFileSync(join(dir, bEntry.file), `${readFileSync(join(dir, bEntry.file), 'utf8')}tampered`)

    await assert.rejects(
      () => service.restoreBackup({ snapshotId, replace: true }),
      (error) => error instanceof BackupError && error.code === 'SNAPSHOT_CORRUPT' && /完整性校验失败/u.test(error.message),
    )
    assert.equal(fixture.sessions.has('session-a'), true)
    assert.equal(fixture.sessions.get('session-a').events[0].data.content[0].text, 'newer-current')
    assert.equal(fixture.sessions.has('session-b'), false)

    // Restore the session file from a fresh snapshot, then corrupt the attachment blob instead.
    fixture.sessions.get('session-a').events[0].data.content[0].text = 'a'
    fixture.addSession('session-b', { title: 'B', events: [userMessageEvent(0, [{ type: 'text', text: 'b' }])] })
    const fresh = await service.createBackup()
    const freshId = fresh.snapshot.id
    const freshDir = join(fixture.backupDir, freshId)
    const freshManifest = JSON.parse(readFileSync(join(freshDir, 'manifest.json'), 'utf8'))
    fixture.removeSession('session-b')
    const blob = freshManifest.attachments[0]
    writeFileSync(join(freshDir, blob.blob), 'corrupted bytes')
    await assert.rejects(
      () => service.restoreBackup({ snapshotId: freshId, sessionIds: ['session-b', 'session-a'] }),
      (error) => error instanceof BackupError && error.code === 'SNAPSHOT_CORRUPT' && /附件/u.test(error.message),
    )
    assert.equal(fixture.sessions.has('session-b'), false)
    assert.equal(fixture.sessions.has('session-a'), true)
  } finally {
    fixture.cleanup()
  }
})

test('missing attachments are recorded as warnings instead of failing the backup', async () => {
  const fixture = createFixture()
  try {
    const image = fixture.attachments.seedImage(Buffer.from('will-disappear'))
    fixture.addSession('session-warn', {
      title: 'Warn',
      events: [userMessageEvent(0, [{ type: 'image', attachment: image }])],
    })
    fixture.attachments.removeImage(image)
    const service = makeService(fixture)
    const created = await service.createBackup()
    assert.equal(created.ok, true)
    assert.equal(created.snapshot.attachmentCount, 0)
    assert.equal(created.snapshot.missingAttachmentCount, 1)
    assert.match(created.message, /1 个附件在备份时不可用/u)
    const inspected = await service.inspectBackup({ snapshotId: created.snapshot.id })
    assert.equal(inspected.missingAttachments.length, 1)
    assert.match(inspected.missingAttachments[0].reason, /missing|未/u)
    fixture.removeSession('session-warn')
    const restored = await service.restoreBackup({ snapshotId: created.snapshot.id })
    assert.equal(restored.ok, true)
    assert.equal(restored.counts.restored, 1)
    assert.equal(restored.warnings.length, 1)
    assert.equal(restored.warnings[0].code, 'attachmentMissing')
  } finally {
    fixture.cleanup()
  }
})

test('retention keeps the newest snapshots and auto-backup obeys interval and due checks', async () => {
  const fixture = createFixture({ config: { maxSnapshots: 2, autoBackupMinutes: 0 } })
  try {
    fixture.addSession('session-retain', { title: 'Retain' })
    const service = makeService(fixture)
    const first = await service.createBackup({ note: 'one' })
    await new Promise((resolve) => setTimeout(resolve, 5))
    const second = await service.createBackup({ note: 'two' })
    await new Promise((resolve) => setTimeout(resolve, 5))
    const third = await service.createBackup({ note: 'three' })
    const list = await service.listBackups()
    assert.equal(list.snapshots.length, 2)
    assert.deepEqual(list.snapshots.map((item) => item.id), [third.snapshot.id, second.snapshot.id])
    assert.equal(existsSync(join(fixture.backupDir, first.snapshot.id)), false)
    assert.deepEqual(third.pruned, [first.snapshot.id])

    fixture.config.autoBackupMinutes = 1
    const notDue = await service.runAutoBackupIfDue(Date.parse(third.snapshot.createdAt) + 30_000)
    assert.equal(notDue, null)
    assert.equal((await service.listBackups()).total, 2)
    const dueNow = Date.parse(third.snapshot.createdAt) + 61_000
    const auto = await service.runAutoBackupIfDue(dueNow)
    assert.ok(auto)
    assert.equal(auto.snapshot.trigger, 'auto')
    assert.equal((await service.listBackups()).total, 2)
    assert.equal((await service.listBackups()).snapshots[0].id, auto.snapshot.id)
    assert.equal(await service.runAutoBackupIfDue(dueNow + 10_000), null)
    const autoState = await service.state()
    assert.equal(autoState.auto.lastAttemptAt, new Date(dueNow).toISOString())
    assert.equal(autoState.auto.lastError, null)
  } finally {
    fixture.cleanup()
  }
})

test('settings are validated and saved through the config editor', async () => {
  const fixture = createFixture()
  try {
    const service = makeService(fixture)
    const before = await service.state()
    assert.equal(before.settingsWritable, true)
    assert.deepEqual(before.settings, {
      autoBackupMinutes: 0,
      maxSnapshots: 20,
      backupDir: fixture.backupDir,
      gitRemote: '',
      gitBranch: 'main',
      gitAutoPush: false,
      gitProxy: '',
    })

    const saved = await service.updateSettings({ autoBackupMinutes: 60, maxSnapshots: 5 })
    assert.equal(saved.ok, true)
    assert.equal(saved.settings.autoBackupMinutes, 60)
    assert.equal(saved.settings.maxSnapshots, 5)
    assert.equal(fixture.config.autoBackupMinutes, 60)
    assert.equal(fixture.config.maxSnapshots, 5)
    await assert.rejects(
      () => service.updateSettings({ autoBackupMinutes: 1.5 }),
      (error) => error instanceof BackupError && error.code === 'INVALID_ARGUMENT',
    )
    await assert.rejects(
      () => service.updateSettings({ maxSnapshots: 0 }),
      (error) => error instanceof BackupError && error.code === 'INVALID_ARGUMENT',
    )
    await assert.rejects(
      () => service.updateSettings({}),
      (error) => error instanceof BackupError && error.code === 'INVALID_ARGUMENT',
    )
    await assert.rejects(
      () => service.updateSettings({ gitRemote: 'https://user:secret@example.com/private.git' }),
      (error) => error instanceof BackupError && error.code === 'INVALID_GIT_REMOTE',
    )
    await assert.rejects(
      () => service.updateSettings({ gitRemote: '' , gitAutoPush: true }),
      (error) => error instanceof BackupError && error.code === 'INVALID_ARGUMENT',
    )
    await assert.rejects(
      () => service.updateSettings({ gitBranch: '-bad..branch' }),
      (error) => error instanceof BackupError && error.code === 'INVALID_GIT_BRANCH',
    )
    await assert.rejects(
      () => service.updateSettings({ gitProxy: 'http://user:pass@127.0.0.1:7890' }),
      (error) => error instanceof BackupError && error.code === 'INVALID_GIT_PROXY',
    )
    const gitSaved = await service.updateSettings({
      gitRemote: 'https://github.com/example/private-vault.git',
      gitBranch: 'backups/main',
      gitAutoPush: true,
      gitProxy: 'http://127.0.0.1:7890',
    })
    assert.equal(gitSaved.ok, true)
    assert.equal(gitSaved.settings.gitRemote, 'https://github.com/example/private-vault.git')
    assert.equal(gitSaved.settings.gitBranch, 'backups/main')
    assert.equal(gitSaved.settings.gitAutoPush, true)
    assert.equal(gitSaved.settings.gitProxy, 'http://127.0.0.1:7890')
    const cleared = await service.updateSettings({ gitRemote: '' })
    assert.equal(cleared.settings.gitRemote, '')
    assert.equal(cleared.settings.gitAutoPush, false)
    fixture.services.configEditor = undefined
    await assert.rejects(
      () => service.updateSettings({ autoBackupMinutes: 30 }),
      (error) => error instanceof BackupError && error.code === 'SETTINGS_UNAVAILABLE',
    )
  } finally {
    fixture.cleanup()
  }
})

test('snapshot ids and manifest paths are confined to the backup root', async () => {
  const fixture = createFixture()
  try {
    fixture.addSession('session-path', { title: 'Path' })
    const service = makeService(fixture)
    await assert.rejects(
      () => service.inspectBackup({ snapshotId: '../escape' }),
      (error) => error instanceof BackupError && error.code === 'INVALID_SNAPSHOT_ID',
    )
    await assert.rejects(
      () => service.deleteBackup({ snapshotId: '..\\escape' }),
      (error) => error instanceof BackupError && error.code === 'INVALID_SNAPSHOT_ID',
    )
    const created = await service.createBackup()
    const dir = join(fixture.backupDir, created.snapshot.id)
    const manifestPath = join(dir, 'manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.sessions[0].file = '../outside.json'
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
    await assert.rejects(
      () => service.inspectBackup({ snapshotId: created.snapshot.id }),
      (error) => error instanceof BackupError && error.code === 'SNAPSHOT_CORRUPT',
    )
    const state = await service.state()
    const corrupt = state.snapshots.find((item) => item.id === created.snapshot.id)
    assert.equal(corrupt.corrupt, true)
    assert.equal(corrupt.valid, false)
    const deleted = await service.deleteBackup({ snapshotId: created.snapshot.id })
    assert.equal(deleted.ok, true)
    assert.equal(existsSync(dir), false)
  } finally {
    fixture.cleanup()
  }
})

test('the agent tool shares the service operations and returns structured errors', async () => {
  const fixture = createFixture()
  try {
    fixture.addSession('session-tool', { title: 'Tool session', cwd: 'C:\\work\\tool' })
    const service = makeService(fixture)
    const tool = createSessionBackupTool(service)
    assert.equal(tool.name, 'session_backup')
    assert.equal(tool.host, 'independent')
    const status = await tool.execute({ action: 'status' })
    assert.equal(status.ok, true)
    assert.match(status.message, /1 个会话/u)
    const created = await tool.execute({ action: 'create', note: 'from tool' })
    assert.equal(created.ok, true)
    assert.equal(created.snapshot.note, 'from tool')
    const listed = await tool.execute({ action: 'list', limit: 5 })
    assert.equal(listed.ok, true)
    assert.equal(listed.snapshots.length, 1)
    fixture.removeSession('session-tool')
    const inspected = await tool.execute({ action: 'inspect', snapshotId: created.snapshot.id })
    assert.equal(inspected.ok, true)
    assert.equal(inspected.sessions[0].exists, false)
    const restored = await tool.execute({ action: 'restore', snapshotId: created.snapshot.id })
    assert.equal(restored.ok, true)
    assert.equal(restored.counts.restored, 1)
    const bad = await tool.execute({ action: 'inspect' })
    assert.equal(bad.ok, false)
    assert.match(bad.message, /snapshotId/u)
    const deleted = await tool.execute({ action: 'delete', snapshotId: created.snapshot.id })
    assert.equal(deleted.ok, true)
    assert.equal((await service.listBackups()).total, 0)
    const rendered = tool.output.render({}, { ok: true, message: 'hello' })
    assert.deepEqual(rendered, [{ type: 'text', text: 'hello' }])
  } finally {
    fixture.cleanup()
  }
})

test('Git push keeps remote-only snapshots, blocks empty pushes, and pull restores missing verified snapshots', async () => {
  const fixture = createFixture()
  try {
    const bare = join(fixture.root, 'private-vault.git')
    mkdirSync(bare)
    execFileSync('git', ['init', '--bare', '-q', bare], { stdio: 'pipe' })
    fixture.addSession('session-git-one', { title: 'Git local snapshot' })
    const service = makeService(fixture)
    const first = await service.createBackup({ note: 'first' })
    const saved = await service.updateSettings({
      gitRemote: bare,
      gitBranch: 'main',
      gitAutoPush: false,
    })
    assert.equal(saved.settings.gitRemote, bare)
    assert.equal(saved.settings.gitAutoPush, false)

    // Push creates the branch and stores the snapshot plus a vault README.
    const pushed = await service.pushToGit()
    assert.equal(pushed.ok, true)
    assert.equal(pushed.pushed, true)
    assert.equal(pushed.snapshotCount, 1)
    assert.match(pushed.commit, /^[0-9a-f]{4,}$/u)
    const remoteManifest = execFileSync('git', [
      '--git-dir', bare, 'show', `main:snapshots/${first.snapshot.id}/manifest.json`,
    ], { encoding: 'utf8' })
    assert.equal(JSON.parse(remoteManifest).snapshotId, first.snapshot.id)
    const remoteReadme = execFileSync('git', ['--git-dir', bare, 'show', 'main:README.md'], { encoding: 'utf8' })
    assert.match(remoteReadme, /dsh-session-backup/u)

    // A local prune/delete never erases the remote copy; an empty local push is refused.
    await service.deleteBackup({ snapshotId: first.snapshot.id })
    await assert.rejects(
      () => service.pushToGit(),
      (error) => error instanceof BackupError && error.code === 'NO_SNAPSHOTS_TO_PUSH',
    )
    const remoteStillThere = execFileSync('git', [
      '--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main',
    ], { encoding: 'utf8' })
    assert.match(remoteStillThere, new RegExp(`snapshots/${first.snapshot.id}/manifest\\.json`, 'u'))

    // Pull copies the missing snapshot back with its checksummed files intact.
    const pulled = await service.pullFromGit()
    assert.equal(pulled.ok, true)
    assert.deepEqual(pulled.pulled, [first.snapshot.id])
    assert.equal(pulled.skipped.length, 0)
    assert.equal(pulled.invalid.length, 0)
    const inspected = await service.inspectBackup({ snapshotId: first.snapshot.id })
    assert.equal(inspected.snapshot.note, 'first')
    assert.equal(existsSync(join(fixture.backupDir, first.snapshot.id, 'manifest.json')), true)

    // A second local snapshot is added without removing the remote-only snapshot.
    fixture.addSession('session-git-two', { title: 'Second local snapshot' })
    const second = await service.createBackup({ note: 'second' })
    const repushed = await service.pushToGit()
    assert.equal(repushed.pushed, true)
    assert.equal(repushed.snapshotCount, 2)
    const tree = execFileSync('git', ['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'], { encoding: 'utf8' })
    assert.match(tree, new RegExp(`snapshots/${first.snapshot.id}/manifest\\.json`, 'u'))
    assert.match(tree, new RegExp(`snapshots/${second.snapshot.id}/manifest\\.json`, 'u'))
    const upToDate = await service.pushToGit()
    assert.equal(upToDate.pushed, false)
    assert.equal(upToDate.commit, null)
    const existingPull = await service.pullFromGit()
    assert.equal(existingPull.ok, true)
    assert.equal(existingPull.pulled.length, 0)
    assert.equal(existingPull.skipped.length, 2)
  } finally {
    fixture.cleanup()
  }
})

test('creating a backup auto-pushes when Git is configured, and a push failure does not lose the local snapshot', async () => {
  const fixture = createFixture()
  try {
    const bare = join(fixture.root, 'auto-vault.git')
    mkdirSync(bare)
    execFileSync('git', ['init', '--bare', '-q', bare], { stdio: 'pipe' })
    fixture.addSession('session-auto-git', { title: 'Auto push' })
    const service = makeService(fixture)
    await service.updateSettings({ gitRemote: bare, gitBranch: 'main', gitAutoPush: true })
    const created = await service.createBackup({ note: 'auto pushed' })
    assert.equal(created.ok, true)
    assert.equal(created.git.ok, true)
    assert.equal(created.git.pushed, true)
    assert.equal(created.git.branch, 'main')
    assert.match(created.message, /已自动推送到 Git 仓库/u)
    const tree = execFileSync('git', ['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'], { encoding: 'utf8' })
    assert.match(tree, new RegExp(`snapshots/${created.snapshot.id}/manifest\\.json`, 'u'))

    // A broken remote leaves the local backup successful and reports the Git failure in the result.
    const brokenBare = join(fixture.root, 'missing-vault.git')
    await service.updateSettings({ gitRemote: brokenBare, gitBranch: 'main', gitAutoPush: true })
    const second = await service.createBackup({ note: 'local survives' })
    assert.equal(second.ok, true)
    assert.equal(second.git.ok, false)
    assert.match(second.message, /Git 自动推送失败/u)
    assert.equal(existsSync(join(fixture.backupDir, second.snapshot.id, 'manifest.json')), true)
    const tool = createSessionBackupTool(service)
    const status = await tool.execute({ action: 'status' })
    assert.match(status.message, /Git 私有仓库/u)
  } finally {
    fixture.cleanup()
  }
})
