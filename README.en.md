# Session backup · dsh-session-backup

> Session backup and restore for DeepSeek Harness 0.4. A Plugins-page tab that snapshots complete logs, workspace ownership and referenced attachments, can push them incrementally to a private Git repository, and verifies and safely restores them when needed.

[中文](README.md) · [Changelog](CHANGELOG.md)

![Session backup tab in DSH's Plugins page (isolated test environment, synthetic data)](docs/screenshot.png)

## Features

`dsh-session-backup` adds a **Session backup** tab under **Plugins** and an agent tool named `session_backup`:

- **Complete backup**: reads each session's validated logical log (history, tool calls, subagents and forks) plus title, working directory, workspace ownership and event timestamps.
- **Attachments included**: collects referenced image and file attachments from declared event content, deduplicates them by content hash, and stores them in the snapshot. An unavailable attachment becomes a warning instead of failing the whole backup.
- **Verifiable snapshots**: each snapshot has a `manifest.json` with SHA-256 checksums and byte counts for every session file and attachment blob. Restore verifies every selected file before mutating anything.
- **Safe restore**: writes through DSH's own `sessionData` service and keeps original session IDs, titles and events. Missing sessions are restored by default; existing sessions are skipped. Only an explicit `replace` request replaces existing **idle** sessions; live or writer-owned sessions are never overwritten.
- **Back to the right workspace**: snapshots record workspace ID, title and directory. Restore attaches to the original workspace, then a matching directory, or recreates a workspace for an existing directory. Restored sessions are unarchived so they become visible again.
- **Titles restored immediately**: restore also writes DSH's projection cache for each session (title, blank state and other summary values), so a page refresh shows the original titles under the right workspaces without opening each session first.
- **Attachments restored**: restores missing image objects, file aliases and content-addressed file objects through the local attachment backend, with hash verification.
- **Automatic backup and retention**: intervals from 15 minutes up to 24 hours; the oldest snapshots are removed when the retention limit is exceeded.
- **Private Git repository backup**: configure an HTTPS/SSH remote or local bare repository and branch, then use **Push to Git** and **Pull from Git**. With **Push automatically after creating a backup** enabled, every backup (including automatic ones) attempts a push. Pushes only add snapshots missing remotely and never delete remote-only snapshots; pulls only add missing local snapshots after verifying every SHA-256 checksum. Git credentials stay with the local Git credential helper; the plugin stores no tokens.
- **Visual management**: inspect snapshots, expand them to see whether each session is missing/existing/live, search notes, restore, delete, with confirmation dialogs and progress feedback.

## Install

Requires DeepSeek Harness `0.4.0-rc.1` (`engines.dsh: ^0.4.0-rc.1`, 0.4.x line) and Node.js ≥ 22.15.

```sh
dsh plugin --profile desktop add github:1953056507/dsh-session-backup
```

Restart DSH and open **Plugins → Session backup**. The bundle's `cordis.patch.yml` mounts the `session-backup` row automatically; do not insert the same id again in your profile patch.

Local checkout install:

```sh
git clone https://github.com/1953056507/dsh-session-backup.git
dsh plugin --profile desktop add link:C:/path/to/dsh-session-backup
```

On Windows, prefer an ASCII link path without spaces for local `link:` installs.

## Use

1. Open **Plugins → Session backup**.
2. Optionally add a note beside **Back up now** (useful for searching by note or date), then choose **Back up now**. Live sessions are flushed before their complete logs are read.
3. In **Backup snapshots**:
   - **Inspect sessions** expands per-session title, workspace/directory, event count, and whether it is currently missing, existing or live;
   - **Restore** restores missing sessions by default. Check **Also replace existing idle sessions** to replace idle existing sessions. Live sessions are always skipped;
   - **Delete** removes only that snapshot directory, never current sessions, workspaces or attachments.
4. **Automatic backup and retention** settings are saved into the current profile's `session-backup` configuration row and take effect immediately.
5. **Private Git repository backup** (optional): first create a **private** repository on GitHub or another host (snapshots contain complete conversations and attachments; never use a public repository). In **Git private repository backup**, enter the repository URL and branch, fill in a proxy if your network needs one, enable **Push automatically after creating a backup** if wanted, and choose **Save Git settings**. Then use **Push to Git** / **Pull from Git**. Credentials are supplied by your local Git credential helper (for example `gh auth login` or Git Credential Manager); do not embed tokens in the URL.

Agent tool actions:

| `action` | Purpose | Parameters |
| --- | --- | --- |
| `status` | Counts, storage and settings | — |
| `create` | Create a snapshot | optional `note`, `sessionIds` |
| `list` | List snapshots | optional `limit` (1–100, default 20) |
| `inspect` | Snapshot details with live availability | `snapshotId` |
| `restore` | Restore a snapshot | `snapshotId`; optional `sessionIds`, `replace` (default `false`) |
| `delete` | Permanently delete a snapshot | `snapshotId` |
| `push_git` | Incrementally push local snapshots to the configured private Git repository | — |
| `pull_git` | Pull missing snapshots from the configured private Git repository | — |

The UI and agent tool call the same Host service methods.

## Snapshot layout

Default root: `<DSH_HOME>/backups/session-backup/` (usually `~/.dsh/backups/session-backup/`).

```text
20261230-081500-a1b2c3/
  manifest.json              # format version, time, note, indexes and SHA-256 values
  sessions/0001.json         # header, inheritedEventCount, complete events, title
  sessions/0002.json
  attachments/<sha256>.bin   # deduplicated attachment bytes
```

Snapshots are written to a `.staging-*` directory and published with one rename after completion. Paths in the manifest are confined to the snapshot directory. Session files use DSH's validated logical log representation rather than raw `.jsonl.zstd` bytes, and restore re-encodes through the currently mounted persistence backend.

## Restore rules and limits

- **Verify first**: every selected session file and required attachment blob is checked for SHA-256, byte count and structure before any change. A single failure cancels the restore with current data untouched.
- **No overwrite by default**: existing sessions are skipped as `exists`.
- **Idle replacement only**: `replace=true` deletes the old idle session log through the persistence backend's deletion reservation and restores the snapshot copy. Live or owned sessions are skipped as `live`/`active`. Running work is never stopped.
- **Replacement is permanent for the old current log**; the snapshot itself remains.
- **Not a full workspace backup**: code and documents in workspace directories, DSH config/credentials, the workspace registry itself, projection caches and long-term memory are not included. Only session logs and referenced attachments are stored.
- **Workspace association**: root sessions are reattached to their original workspace or a workspace resolved from their `cwd`. Child/side sessions without an original workspace account are not forced into one. Restored sessions are unarchived.
- **Sidebar refresh**: restored sessions and title summaries are written to DSH's projection cache, but the sidebar may not pull a new list in the same page. If restored sessions do not appear immediately, refresh the page (the UI notice also says so).
- **Attachments require a local backend**: restore uses the mounted attachment service's `imageHostPath`/`fileHostPath`. With another backend, sessions still restore and attachment warnings are returned. Attachments already missing at backup time cannot be recovered.
- **Privacy**: snapshots contain complete conversation text and attachments and can be sensitive. By default they stay under the local `backupDir`; only when `gitRemote` is configured and a push runs (or a snapshot is created with `gitAutoPush` enabled) are snapshots sent to that Git repository. Always use a private repository and review access before copying snapshots to another device or cloud drive.
- **Uninstall/disable** leaves snapshots on disk.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `backupDir` | empty (`<DSH_HOME>/backups/session-backup`) | Absolute snapshot directory; reload required after changing |
| `autoBackupMinutes`* | `0` (off) | Automatic backup interval in minutes (`0` or `1–10080`), measured from the newest valid snapshot |
| `maxSnapshots`* | `20` | Maximum retained snapshots (`1–200`); oldest are pruned first |
| `gitRemote`* | empty (not configured) | Private Git remote: `https://`, `ssh://`, `git@host:repo` or a local absolute path; embedded usernames/passwords/tokens are rejected |
| `gitBranch`* | `main` | Branch used for pushes and pulls |
| `gitAutoPush`* | `false` | Push automatically after creating a snapshot; forced off when `gitRemote` is empty |
| `gitProxy`* | empty (direct connection) | Optional proxy for pushes/pulls: `http://`, `https://`, `socks5://` or `socks5h://`; embedded credentials are rejected |

`*` fields are volatile and can be changed live from the UI. `backupDir` requires a plugin reload.

## HTTP API

Routes are registered on DSH's authenticated WebServer and therefore use its existing browser trust boundary:

- `GET /session-backup/api/state`
- `GET /session-backup/api/snapshot?id=<snapshotId>`
- `POST /session-backup/api/create` (`{ "note": "..." }`)
- `POST /session-backup/api/restore` (`snapshotId`, optional `sessionIds`, `replace`)
- `POST /session-backup/api/delete` (`snapshotId`)
- `POST /session-backup/api/settings` (`autoBackupMinutes`, `maxSnapshots`, `gitRemote`, `gitBranch`, `gitAutoPush`, `gitProxy`)
- `POST /session-backup/api/git/push`
- `POST /session-backup/api/git/pull`

## Development

```sh
npm test        # Node test runner, temporary directories and in-memory fakes
npm run check   # package layout, syntax, bilingual keys and theme-token checks
```

No runtime third-party dependencies are bundled; `@deepseek-ai/schemastery` is only a peer supplied by DSH for the configuration schema.

## Known limits

- Declared for DSH 0.4.x only.
- Automatic backup polls roughly every 30 seconds and does not catch up while the computer sleeps until the next poll.
- Restoring archived sessions makes them unarchived; pin/archive states are not preserved.
- A snapshot captures the consistent prefix visible when each session is read; later events require another backup.
- Snapshots are neither encrypted nor compressed.
- Git backup requires a working local `git` executable and credentials. Pushes are additive: local deletions and retention pruning are not mirrored as remote deletions, so remote history is kept until cleaned manually in the repository.
- Concurrent pushes retry once after re-fetching when a non-fast-forward rejection occurs; retry later if another device is still racing.
- The plugin cannot verify repository visibility on the hosting service. Confirm that `gitRemote` points to a private repository and never put a token in its URL.
- If your network needs a proxy to reach GitHub, set **Proxy (optional)** / `gitProxy`. It is passed only to the `git` subprocesses started by the plugin and is never written into snapshots.

## License

[MIT](LICENSE). See [NOTICE.md](NOTICE.md).
