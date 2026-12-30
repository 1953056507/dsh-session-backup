# 会话备份 · dsh-session-backup

> 给 DeepSeek Harness 0.4 的会话备份与恢复插件：在「插件」页一键保存完整会话日志、工作区归属与引用附件，可增量推送到自己的 Git 私有仓库，需要时可校验并安全恢复。

[English](README.en.md) · [更新日志](CHANGELOG.md)

![DSH 插件页「会话备份」标签页（隔离测试环境，合成测试数据）](docs/screenshot.png)

<sub>截图来自隔离测试环境，内容为合成测试数据，不是真实用户会话。</sub>

## 它做什么

`dsh-session-backup` 在 DSH 的 **插件 → 会话备份** 中新增一个标签页，并提供同名代理工具 `session_backup`：

- **完整备份**：读取每个会话经过校验的完整逻辑日志（包含历史、工具调用、子代理与分支会话），并保存标题、工作目录、工作区归属和事件时间。
- **附件一起备份**：识别会话事件中引用的图片与文件附件，按内容寻址去重后写入快照；单个附件不可用时不会拖垮整次备份，而是记入清单并在界面提示。
- **可校验的快照**：每份快照有独立的 `manifest.json`，记录每个会话文件和附件 Blob 的 SHA-256 与字节数；恢复前会先校验全部目标文件，任何一项损坏都会在写入前取消整个恢复。
- **安全恢复**：通过 DSH 自己的 `sessionData` 服务写回会话，保留原会话 ID、标题与日志；默认只恢复当前缺失的会话，已存在的会话跳过；仅当显式勾选/传入 `replace` 时才覆盖已存在且**空闲**的会话；正在运行或仍被占用的会话永远不会被覆盖。
- **回到原工作区**：备份时记录工作区 ID、标题和目录。恢复时优先挂回原工作区，其次按会话工作目录匹配，必要时为仍存在的目录重新创建同名工作区，并取消归档状态让会话重新可见。
- **列表标题立即恢复**：恢复时会为会话写入 DSH 的投影缓存（标题、空白状态等摘要），所以刷新页面后侧栏就能按原工作区显示原会话标题，而不用先逐个点开会话。
- **补回附件**：通过附件服务的本地路径接口恢复缺失的图片对象、文件别名及内容寻址对象，并保持校验。
- **自动备份与保留策略**：可按 15 分钟到 24 小时等间隔自动创建快照；超过「最多保留」数量时自动清理最旧的快照。
- **私有 Git 仓库备份**：支持 HTTPS/SSH 或本机裸仓库地址与分支，界面提供「推送到 Git」「从 Git 拉取」；开启「备份完成后自动推送」后每次备份（含自动备份）都会尝试推送。推送只补远端没有的快照，不删除远端已有快照；拉取只补本地没有的快照且先校验全部 SHA-256。凭据由本机 Git 凭据助手管理，插件不保存 Token。
- **可视化管理**：查看快照、展开核对其中每个会话在当前 DSH 是缺失还是已存在、搜索备注、恢复、删除；恢复/删除都有确认对话框和进度反馈。

## 安装

要求：DeepSeek Harness `0.4.0-rc.1`（`engines.dsh` 为 `^0.4.0-rc.1`，0.4.x 系列），Node.js ≥ 22.15（桌面版自带运行时可满足）。

### 从 GitHub 安装

```sh
dsh plugin --profile desktop add github:1953056507/dsh-session-backup
```

安装后重启 DSH，打开 **插件** 页应出现 **会话备份** 标签。插件的 `cordis.patch.yml` 会自动挂载 `session-backup` 行，**不要**在 profile 的 `cordis.patch.yml` 里再次手动 `insert` 同一个 id。

### 本地目录安装

在 DSH 的 **插件 → 添加插件** 中选择克隆下来的仓库目录，或使用 CLI：

```sh
git clone https://github.com/1953056507/dsh-session-backup.git
dsh plugin --profile desktop add link:C:/path/to/dsh-session-backup
```

> Windows 下 `link:` 路径建议使用不含中文和空格的 ASCII 路径，避免 pnpm 对本地链接路径的编码问题。

## 使用

### 界面操作

1. 打开 **插件 → 会话备份**。
2. 可在 **立即备份** 右侧填写可选备注（方便以后按备注或日期搜索），再点 **立即备份** 创建第一份快照。正在使用的会话会先刷盘，再读取完整日志。
3. 在 **备份快照** 列表中：
   - **查看会话**：展开核对每个会话的标题、工作区/目录、事件数，以及它在当前 DSH 是「当前缺失」「已存在」还是「运行中」；
   - **恢复**：默认只恢复缺失会话；勾选「同时覆盖已存在的空闲会话」后才会替换已存在的空闲会话；运行中的会话始终跳过；
   - **删除**：只删除备份目录中的该份快照，不影响当前会话、工作区或附件。
4. **自动备份与保留策略**：选择自动备份间隔与最多保留份数后点 **保存设置**，设置会写入当前 profile 的 `session-backup` 配置行，并立即生效。
5. **Git 私有仓库备份**（可选）：先在 GitHub 等平台创建**私有**仓库（快照包含完整会话与附件，不要使用公开仓库）；在「Git 私有仓库备份」中填写仓库地址、分支，网络需要时填写代理，按需勾选「备份完成后自动推送」，点 **保存 Git 设置**。之后可用 **推送到 Git** / **从 Git 拉取**；凭据走本机 Git 凭据助手（例如 GitHub CLI 的 `gh auth login` 或系统 Git Credential Manager），仓库地址中不要内嵌 Token。

### 代理工具 `session_backup`

在任意会话里可以让代理直接操作备份：

| `action` | 作用 | 关键参数 |
| --- | --- | --- |
| `status` | 查看当前会话数、快照数、占用与设置 | — |
| `create` | 创建快照 | 可选 `note`、`sessionIds`（只备份指定会话） |
| `list` | 列出快照 | 可选 `limit`（1–100，默认 20） |
| `inspect` | 查看快照内会话及当前可用性 | 必填 `snapshotId` |
| `restore` | 恢复快照 | 必填 `snapshotId`；可选 `sessionIds`、`replace`（默认 `false`） |
| `delete` | 永久删除快照 | 必填 `snapshotId` |
| `push_git` | 增量推送本地快照到已配置的 Git 私有仓库 | — |
| `pull_git` | 从已配置的 Git 私有仓库拉取本地缺失的快照 | — |

界面与工具调用同一组 Host 服务方法，不存在两套不一致的操作逻辑。

## 快照里有什么

默认保存到 `<DSH_HOME>/backups/session-backup/`（通常是 `~/.dsh/backups/session-backup/`）：

```text
<DSH_HOME>/backups/session-backup/
  20261230-081500-a1b2c3/
    manifest.json              # 格式版本、时间、备注、会话/附件索引与 SHA-256
    sessions/0001.json         # header、inheritedEventCount、完整 events、title
    sessions/0002.json
    attachments/<sha256>.bin   # 去重后的图片/文件附件原始字节
```

快照先写入同目录的 `.staging-*` 临时目录，全部完成后再整体重命名发布；中途失败会清理临时目录，不会留下半份快照。清单与所有路径都限制在快照目录内，损坏或越界路径会被拒绝。

会话快照使用逻辑格式（而不是直接拷贝 `.jsonl.zstd` 文件），内容来自 DSH 的会话查询/持久化服务和会话格式校验，因此不依赖 JSONL + Zstandard 的物理细节；恢复时由 DSH 当前挂载的持久化后端重新编码。

## 恢复行为与安全边界

- **先校验后写入**：所有选中会话的 `sessions/*.json` 与所需附件 Blob 都会在修改当前数据前验证 SHA-256、字节数和结构；任何一项失败都会取消恢复且不改动会话或工作区。
- **默认不覆盖**：已有会话默认跳过（结果里标记 `exists`）。
- **只在显式要求时替换空闲会话**：`replace=true` 时，通过持久化后端的删除预留接口删除旧日志并恢复快照版本；被占用的会话会跳过（`active` / `live`）。正在运行的会话永远不会被停止或覆盖。
- **替换是永久性的**：替换空闲会话会删除该会话当前日志，快照本身不会被删除；请确认后操作。
- **恢复不等于撤销删除**：只会写回所选会话。若原父会话等不在快照中，仍按 DSH 的会话校验规则决定是否可恢复；建议在同一个 DSH 0.4.x 系列版本间恢复。
- **工作区**：恢复根会话时会尝试挂回原工作区；若原工作区已被删除，则按原工作区目录或会话 `cwd` 查找/重建。子代理与旁路会话若原本没有工作区归属，不会被强行挂到某个工作区。恢复后的会话会取消归档状态，以便在侧栏重新看到。
- **侧栏刷新**：恢复后的会话和标题摘要会写入 DSH 的投影缓存，但 DSH 侧栏可能不会在当前页面里自动重拉列表；如果恢复完成后侧栏尚未出现这些会话，刷新页面即可看到（界面提示中也会说明）。
- **附件**：恢复依赖当前挂载的本地附件服务及其 `imageHostPath` / `fileHostPath`；如果附件存储替换为不支持本地路径的后端，会话仍会恢复，但会返回附件警告。备份时缺失的附件不会凭空补全。
- **不备份**：工作区目录里的代码/文档文件、DSH 配置与凭据、工作区注册表本身、会话投影缓存、长期记忆库等。快照只包含完整会话日志与其中引用的附件。
- **隐私**：快照包含完整会话文本和附件，可能包含敏感信息。默认只写入本机 `backupDir`；只有配置了 `gitRemote` 并执行推送（或开启 `gitAutoPush` 后创建快照）时，才会把快照发送到该 Git 仓库。请务必使用私有仓库，并在复制快照到其他设备或云盘前评估访问权限。
- **退出/卸载插件**：不会删除已有快照目录；重新安装后仍可在同一 `backupDir` 看到。

## 配置

在 profile 的 `cordis.patch.yml` 中可覆盖 `session-backup` 行配置，或在「会话备份」标签页修改带 `*` 的字段：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `backupDir` | 空（使用 `<DSH_HOME>/backups/session-backup`） | 快照存放的绝对目录；修改后需重载插件 |
| `autoBackupMinutes`* | `0`（关闭） | 自动备份间隔（分钟），`0` 或 `1–10080`；间隔从最新一份有效快照的时间起算 |
| `maxSnapshots`* | `20` | 最多保留的快照数，`1–200`；超出时优先清理最旧快照 |
| `gitRemote`* | 空（未配置） | Git 私有仓库地址：支持 `https://`、`ssh://`、`git@host:repo` 或本机绝对路径；禁止在 URL 中内嵌用户名/密码/Token |
| `gitBranch`* | `main` | 推送/拉取使用的分支名 |
| `gitAutoPush`* | `false` | 创建快照后是否自动推送到 `gitRemote`；`gitRemote` 为空时自动关闭 |
| `gitProxy`* | 空（直连） | 推送/拉取时使用的代理，支持 `http://`、`https://`、`socks5://`、`socks5h://`；禁止内嵌用户名/密码 |

`*` 为 `volatile` 字段，可在界面保存后即时生效，无需重启；`backupDir` 非 volatile，修改后由 DSH 重载插件。

示例：

```yaml
- id: session-backup
  name: dsh-session-backup
  config:
    backupDir: D:/DSH-Backups/session-backup
    autoBackupMinutes: 60
    maxSnapshots: 20
    gitRemote: https://github.com/your-account/dsh-session-backup-vault.git
    gitBranch: main
    gitAutoPush: true
    gitProxy: http://127.0.0.1:7890
```

## HTTP 接口

界面使用的接口都挂在 DSH 的认证 WebServer 上，未登录的页面或跨站请求会被 DSH 的请求信任边界拒绝：

| 方法与路径 | 用途 |
| --- | --- |
| `GET /session-backup/api/state` | 状态、设置、统计与快照摘要 |
| `GET /session-backup/api/snapshot?id=<snapshotId>` | 快照详情及会话当前状态 |
| `POST /session-backup/api/create` | 创建快照，可带 `{ "note": "..." }` |
| `POST /session-backup/api/restore` | 恢复，参数 `snapshotId`、可选 `sessionIds`、`replace` |
| `POST /session-backup/api/delete` | 删除快照，参数 `snapshotId` |
| `POST /session-backup/api/settings` | 保存 `autoBackupMinutes`、`maxSnapshots`、`gitRemote`、`gitBranch`、`gitAutoPush`、`gitProxy` |
| `POST /session-backup/api/git/push` | 增量推送本地快照到已配置的 Git 私有仓库 |
| `POST /session-backup/api/git/pull` | 从 Git 私有仓库拉取本地缺失且校验通过的快照 |

## 开发与测试

```sh
npm test        # Node 内置测试：10 个服务/工具/Git/安全边界用例，纯临时目录与内存夹具
npm run check   # 包结构、语法、双语文案键、主题 token 使用检查
```

没有运行时第三方依赖；`@deepseek-ai/schemastery` 仅作为 DSH Host 提供的 peer 用于配置 schema。桌面版没有全局 `node` 时，可用 DSH 自带运行时的 `runtime/bin/node.cmd` 执行上述命令。

## 已知限制

- 仅针对 DSH 0.4.x 的接口与 `engines.dsh`；0.5 或更早版本未声明兼容。
- 自动备份定时检查约每 30 秒一次，不是精确到秒的定时任务；电脑休眠期间不会触发，唤醒后在下一次检查时补做。
- 替换已归档会话会恢复为未归档状态；不保留原来的置顶/归档状态。
- 若快照生成期间有会话仍在持续追加新事件，快照只保证读取那一刻的一致前缀；之后的新事件需要下一次备份。
- 快照不做加密或压缩；海量附件会按原始大小占用磁盘。
- Git 备份需要本机可执行的 `git` 与可用凭据；Git 推送是增量的，不会把本地删除或保留策略同步成远端删除（远端历史快照会保留，可在仓库中手动清理）。
- 若网络环境需要代理才能访问 GitHub，请在「代理（可选）」或 `gitProxy` 中填写；它只传给插件启动的 `git` 子进程，不会写入快照。
- 多设备同时推送发生非快进冲突时会重新拉取并重试一次；若另一设备仍在并发写入，可稍后重试。
- 插件无法判断 Git 托管平台上的仓库可见性；使用前请自行确认 `gitRemote` 指向私有仓库，且不要将 Token 写进 URL。

## 许可

[MIT](LICENSE)。详见 [NOTICE.md](NOTICE.md)。
