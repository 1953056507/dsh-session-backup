# Changelog

## 1.1.1

- Add optional `gitProxy` setting for private Git pushes and pulls
  (`http`, `https`, `socks5` or `socks5h`; embedded credentials are rejected).
  The Plugins-page Git card and `POST /session-backup/api/settings` expose it.
- Apply `gitProxy` consistently to every remote Git command, including the
  push and the non-fast-forward retry path.
- Show "private Git repository configured" on the backup storage stat when a
  Git remote is set.

## 1.1.0

- Add optional private Git repository backup. New volatile settings
  `gitRemote`, `gitBranch` and `gitAutoPush` are editable from the Plugins-page
  card and saved through DSH's config editor.
- Add **Push to Git** and **Pull from Git** UI actions, backed by
  `POST /session-backup/api/git/push` and `POST /session-backup/api/git/pull`.
- Add `push_git` and `pull_git` actions to the `session_backup` agent tool.
- Pushes are additive: local snapshots missing from the remote branch are
  copied in, but remote-only snapshots are never deleted by a push. Pulls add
  only missing local snapshots and verify every SHA-256 checksum before
  installation.
- Git credentials are delegated to the local Git credential helper; embedded
  tokens in remote URLs are rejected and no credentials are stored by the
  plugin.
- When `gitAutoPush` is enabled, every manual/automatic backup attempts a push;
  a push failure is reported without discarding the local snapshot.

## 1.0.0

- Add a **会话备份 / Session backup** tab to DSH's Plugins page.
- Create local snapshots containing complete logical session logs, titles,
  workspace ownership metadata and referenced image/file attachments.
- Add an optional backup note, date-aware snapshot search, and a clean
  single-trigger badge when no note is set.
- Store SHA-256 checksums and content-addressed attachment blobs, with a
  preflight integrity check before any restore mutation.
- Restore missing sessions through DSH's own `sessionData` service, reattach
  them to their original or matching workspace, and restore missing attachment
  objects through the attachment service.
- Write restored sessions into DSH's projection cache so titles and list
  metadata appear under the right workspaces after a page refresh.
- Skip existing sessions by default; optionally replace idle existing sessions;
  never overwrite live sessions.
- Re-check session availability on every restore dialog, block no-op restores,
  and show an explicit irreversible-replacement warning and counted action when
  idle sessions will be replaced.
- Add automatic backup scheduling, retention cleanup, snapshot inspection,
  snapshot deletion and the `session_backup` agent tool.
- Localize the Plugins-page UI in Simplified Chinese and English.
