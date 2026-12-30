// dsh-session-backup — browser half.
//
// Registers a dedicated "会话备份" tab on DSH's official Plugins page. All
// operations go through this package's own authenticated /session-backup/api
// routes; the browser never edits profile files or another plugin's state.
window.__ModuleLoader__.load({
  id: "dsh-session-backup",
  factory: (require) => {
    "use strict";

    const React = require("react");
    const h = React.createElement;
    const NS = "sessionBackup";
    const API = "/session-backup/api";
    const STYLE_ID = "dsh-session-backup/ui.css";

    const STRINGS = {
      zh: {
        tabLabel: "会话备份",
        title: "会话备份",
        subtitle: "将会话日志、标题、工作区归属和引用附件保存为本地快照；需要时可校验并安全恢复。",
        refresh: "刷新",
        refreshing: "刷新中…",
        backupNowTitle: "立即备份全部会话",
        backupNowDesc: "先刷新正在使用的会话，再把完整日志与引用附件写入一份独立快照。",
        backupAll: "立即备份",
        notePlaceholder: "备注（可选）",
        noteAria: "备份备注",
        backingUp: "正在备份…",
        progressBackup: "正在备份会话与附件…",
        progressRestore: "正在恢复会话…",
        progressDelete: "正在删除快照…",
        statsCurrent: "当前会话",
        statsSnapshots: "有效快照",
        statsProtected: "快照内会话",
        statsStorage: "备份占用",
        statsCurrentSub: "其中 {n} 个已载入",
        statsSnapshotsSub: "最多保留 {n} 份",
        statsProtectedSub: "跨快照累计",
        statsStorageSub: "仅保存在本机",
        statsStorageSubGit: "已配置私有 Git 仓库",
        settingsTitle: "自动备份与保留策略",
        settingsDesc: "自动备份间隔从最近一份快照起计算；超过保留数量时优先清理最旧的快照。",
        settingsDirty: "有未保存的更改",
        settingsReadOnly: "当前部署不支持在界面中修改设置，可在 profile 的 cordis.patch.yml 中配置。",
        autoBackupLabel: "自动备份",
        retainLabel: "最多保留",
        settingsSave: "保存设置",
        settingsSaving: "保存中…",
        settingsSaved: "自动备份设置已保存。",
        gitTitle: "Git 私有仓库备份",
        gitDesc: "把本地快照增量推送到私有 Git 仓库；凭据由本机 Git 凭据助手管理，插件不会保存 Token。推送不会删除远端已有快照。",
        gitRemoteLabel: "仓库地址",
        gitRemotePlaceholder: "https://github.com/you/private-backup.git 或本机裸仓库路径",
        gitBranchLabel: "分支",
        gitProxyLabel: "代理（可选）",
        gitProxyPlaceholder: "http://127.0.0.1:7890",
        gitAutoPushLabel: "备份完成后自动推送",
        gitAutoPushHint: "关闭时需手动点击“推送到 Git”；开启后每次备份（含自动备份）都会尝试推送。",
        gitSave: "保存 Git 设置",
        gitPush: "推送到 Git",
        gitPull: "从 Git 拉取",
        gitPushing: "正在推送…",
        gitPulling: "正在拉取…",
        progressGitPush: "正在推送到 Git 私有仓库…",
        progressGitPull: "正在从 Git 私有仓库拉取…",
        gitNotConfigured: "尚未配置 Git 私有仓库。填写地址和分支并保存后即可推送或拉取。",
        gitSettingsSaved: "Git 备份设置已保存。",
        gitPushedNotice: "已推送 {n} 份快照到 {branch} 分支。",
        gitUpToDateNotice: "Git 私有仓库已是最新。",
        gitPulledNotice: "已从 Git 拉取 {n} 份快照，跳过已存在的 {skipped} 份。",
        gitPullNoneNotice: "本地已包含 Git 仓库中的全部快照，或仓库中还没有快照。",
        gitPullInvalidNotice: "拉取 {pulled} 份，跳过 {skipped} 份，另有 {invalid} 份未通过校验被忽略。",
        gitAutoPushDone: "已自动推送到 Git 仓库（{branch}）。",
        gitAutoPushUpToDate: "Git 仓库已是最新。",
        gitAutoPushFailed: "备份已保存到本机，但 Git 自动推送失败，请检查仓库地址、分支和 Git 凭据。",
        autoOff: "关闭",
        everyMinutes: "每 {n} 分钟",
        everyHour: "每 {n} 小时",
        everyHours: "每 {n} 小时",
        everyDays: "每 {n} 天",
        keepCount: "{n} 份",
        keepCountOne: "{n} 份",
        snapshotsTitle: "备份快照",
        snapshotsCount: "{n} 份",
        searchPlaceholder: "搜索备注、会话标题或日期",
        searchAria: "搜索备份快照",
        clearSearch: "清除搜索",
        noSnapshotsTitle: "还没有备份快照",
        noSnapshotsHint: "点击上方“立即备份”，把当前全部会话和引用附件保存成第一份快照。",
        noMatchesTitle: "没有匹配的快照",
        noMatchesHint: "换一个关键词，或清除搜索条件查看全部快照。",
        loading: "正在读取备份状态…",
        loadFailed: "读取备份状态失败",
        retry: "重试",
        invalidSnapshot: "快照损坏",
        invalidSnapshotHint: "清单无法读取。可以删除这份快照后重新创建备份。",
        manualBackupTitle: "手动备份",
        automaticBackupTitle: "自动备份",
        autoBadge: "自动",
        manualBadge: "手动",
        missingAttachmentsBadge: "{n} 个附件缺失",
        statSessions: "{n} 个会话",
        statSessionsOne: "{n} 个会话",
        statAttachments: "{n} 个附件",
        statAttachmentsOne: "{n} 个附件",
        includesTitles: "包含：{titles}",
        includesMore: " …",
        actionInspect: "查看会话",
        actionCollapse: "收起",
        actionRestore: "恢复",
        actionDelete: "删除",
        detailLoading: "正在读取快照详情…",
        detailFailed: "读取快照详情失败",
        detailEmpty: "这份快照中没有会话记录。",
        detailHead: "共 {total} 个会话：{missing} 个缺失，{existing} 个已存在",
        sessionMissing: "当前缺失",
        sessionExists: "已存在",
        sessionLive: "运行中",
        sessionMeta: "{events} 条事件 · 更新于 {time}",
        workspaceLabel: "工作区：{name}",
        cwdLabel: "目录：{path}",
        noWorkspace: "未归入工作区",
        restoreTitle: "恢复这份备份？",
        restoreIntro: "将把快照中的会话写回 DSH；默认只恢复当前缺失的会话。",
        restoreSummaryMissing: "快照共 {total} 个会话：{missing} 个当前缺失，{existing} 个已存在，其中 {live} 个运行中。",
        restoreSummaryLoading: "正在核对当前会话状态…",
        replaceLabel: "同时覆盖已存在的空闲会话",
        replaceHint: "运行中的会话永远不会被覆盖或停止；勾选后，已存在空闲会话的当前日志会被快照版本永久替换，无法撤销。",
        restoreNote: "恢复前会校验文件完整性，并尝试把会话放回原工作区、补回缺失的引用附件。",
        restoreConfirm: "确认恢复",
        restoreConfirmCount: "恢复 {n} 个会话",
        restoreConfirmCountOne: "恢复 {n} 个会话",
        restoreReplaceConfirm: "覆盖并恢复 {n} 个会话",
        restoreReplaceConfirmOne: "覆盖并恢复 {n} 个会话",
        restoreReplaceWarning: "将永久替换 {n} 个空闲会话的当前日志，无法撤销；快照本身会保留。",
        restoreReplaceWarningOne: "将永久替换 {n} 个空闲会话的当前日志，无法撤销；快照本身会保留。",
        restoreNothing: "没有可恢复的会话：所有会话都已存在。勾选覆盖空闲会话后才能替换它们。",
        restoreNothingLive: "没有可恢复的会话：它们都已存在且正在运行，运行中的会话不会被覆盖。",
        restoreCheckFailed: "核对当前会话状态失败",
        restoreRetryCheck: "重新核对",
        restoreCancel: "取消",
        restoringWorking: "正在恢复…",
        deleteTitle: "删除这份备份？",
        deleteIntro: "将永久删除 {time} 创建的备份快照。",
        deleteWarning: "只会删除备份目录中的这份快照，不会影响当前会话、工作区或附件。",
        deleteConfirm: "确认删除",
        deleteCancel: "取消",
        deletingWorking: "正在删除…",
        dismissNotice: "关闭提示",
        createdNotice: "已创建快照：{sessions} 个会话、{attachments} 个附件，共 {size}。",
        createdMissingNotice: "另有 {n} 个附件在备份时不可用。",
        restoredNotice: "恢复完成：成功 {restored} 个，跳过 {skipped} 个，失败 {failed} 个。",
        restoredWarnings: "另有 {n} 条提示。",
        restoredReloadHint: "恢复的会话会回到对应工作区；若侧栏尚未更新，请刷新页面。",
        deletedNotice: "备份快照已删除。",
        noSessionsToBackup: "当前没有可备份的会话。",
        errorInvalidArgument: "请求参数无效。",
        errorInvalidNote: "备注不能超过 160 个字符。",
        errorSessionNotFound: "找不到指定的会话。",
        errorSnapshotCorrupt: "快照未通过完整性校验，操作已取消，当前数据未改动。",
        errorSnapshotNotFound: "找不到这份备份快照，可能已被删除。",
        requestFailed: "请求失败，请重试。",
        actionFailed: "操作失败。",
        gitErrorNotConfigured: "尚未配置 Git 私有仓库。",
        gitErrorRemote: "Git 仓库地址无效；不要在其中内嵌用户名或令牌。",
        gitErrorBranch: "Git 分支名称无效。",
        gitErrorProxy: "Git 代理地址无效；仅支持 http/https/socks5，且不能内嵌用户名或密码。",
        gitErrorNoSnapshots: "本地没有可推送的快照，请先创建备份。",
        gitErrorPush: "Git 推送失败，请检查仓库地址、分支和本机 Git 凭据。",
        gitErrorPull: "Git 拉取失败，请检查仓库地址、分支和本机 Git 凭据。",
        gitErrorGeneric: "Git 操作失败，请检查本机 Git 与凭据配置。",
        restoreFailedLine: "{title}：{detail}",
        warningCheckpoint: "「{title}」已恢复，但刷新列表摘要失败。",
        warningAttachmentMissingBackup: "「{title}」的附件在备份时不可用，未恢复。",
        warningAttachmentMissingSnapshot: "「{title}」的附件未包含在快照中。",
        warningAttachmentRestore: "「{title}」的附件恢复失败：{reason}",
        warningWorkspaceAttach: "「{title}」已恢复，但未能重新归入工作区。",
        warningGeneric: "恢复过程中有一条提示。",
        attReasonAttachmentsUnavailable: "当前环境没有附件服务",
        attReasonImageBackendUnsupported: "当前附件存储不支持恢复图片",
        attReasonFileBackendUnsupported: "当前附件存储不支持恢复文件",
        attReasonImagePathUnavailable: "图片的本地路径不可用",
        attReasonFilePathUnavailable: "文件的本地路径不可用",
        attReasonImageRefInvalid: "图片引用无效",
        attReasonFileRefInvalid: "文件引用无效",
        attReasonUnknownKind: "未知的附件类型",
        attReasonWriteFailed: "附件写入失败",
        timeJustNow: "刚刚",
        minutesAgo: "{n} 分钟前",
        hoursAgo: "{n} 小时前",
        daysAgo: "{n} 天前",
        footerIntro: "快照保存在本机：",
        footerNote: "备份仅包含 DSH 会话日志与其中引用的图片/文件附件，不包含工作区目录里的代码文件。",
        noticeDetails: "提示详情",
      },
      en: {
        tabLabel: "Session backup",
        title: "Session backup",
        subtitle: "Save session logs, titles, workspace ownership and referenced attachments as local snapshots, then verify and restore them safely.",
        refresh: "Refresh",
        refreshing: "Refreshing…",
        backupNowTitle: "Back up all sessions now",
        backupNowDesc: "Flush live sessions, then save complete logs and referenced attachments into an independent snapshot.",
        backupAll: "Back up now",
        notePlaceholder: "Note (optional)",
        noteAria: "Backup note",
        backingUp: "Backing up…",
        progressBackup: "Backing up sessions and attachments…",
        progressRestore: "Restoring sessions…",
        progressDelete: "Deleting snapshot…",
        statsCurrent: "Current sessions",
        statsSnapshots: "Valid snapshots",
        statsProtected: "Sessions in snapshots",
        statsStorage: "Backup storage",
        statsCurrentSub: "{n} loaded in memory",
        statsSnapshotsSub: "Keep up to {n}",
        statsProtectedSub: "Across all snapshots",
        statsStorageSub: "Stored on this device",
        statsStorageSubGit: "Private Git repository configured",
        settingsTitle: "Automatic backup and retention",
        settingsDesc: "Automatic backup timing is measured from the newest snapshot. The oldest snapshots are removed first when the limit is exceeded.",
        settingsDirty: "Unsaved changes",
        settingsReadOnly: "This deployment cannot save settings from the UI. Configure session-backup in the profile cordis.patch.yml instead.",
        autoBackupLabel: "Automatic backup",
        retainLabel: "Keep at most",
        settingsSave: "Save settings",
        settingsSaving: "Saving…",
        settingsSaved: "Automatic backup settings saved.",
        gitTitle: "Git private repository backup",
        gitDesc: "Push local snapshots to a private Git repository. Credentials come from your local Git credential helper; the plugin never stores tokens. Pushes never delete existing remote snapshots.",
        gitRemoteLabel: "Repository URL",
        gitRemotePlaceholder: "https://github.com/you/private-backup.git or a local bare repo path",
        gitBranchLabel: "Branch",
        gitProxyLabel: "Proxy (optional)",
        gitProxyPlaceholder: "http://127.0.0.1:7890",
        gitAutoPushLabel: "Push automatically after creating a backup",
        gitAutoPushHint: "When off, use “Push to Git” manually. When on, every backup (including automatic ones) attempts a push.",
        gitSave: "Save Git settings",
        gitPush: "Push to Git",
        gitPull: "Pull from Git",
        gitPushing: "Pushing…",
        gitPulling: "Pulling…",
        progressGitPush: "Pushing to the private Git repository…",
        progressGitPull: "Pulling from the private Git repository…",
        gitNotConfigured: "No Git repository configured yet. Enter a URL and branch, save, then push or pull.",
        gitSettingsSaved: "Git backup settings saved.",
        gitPushedNotice: "Pushed {n} snapshot(s) to branch {branch}.",
        gitUpToDateNotice: "The Git repository is already up to date.",
        gitPulledNotice: "Pulled {n} snapshot(s) from Git; skipped {skipped} already present.",
        gitPullNoneNotice: "Local storage already contains every snapshot in the Git repository, or the repository has none yet.",
        gitPullInvalidNotice: "Pulled {pulled}, skipped {skipped}; {invalid} failed verification and were ignored.",
        gitAutoPushDone: "Pushed automatically to the Git repository ({branch}).",
        gitAutoPushUpToDate: "The Git repository was already up to date.",
        gitAutoPushFailed: "The backup was saved locally, but the Git push failed. Check the remote, branch and Git credentials.",
        autoOff: "Off",
        everyMinutes: "Every {n} minutes",
        everyHour: "Every {n} hour",
        everyHours: "Every {n} hours",
        everyDays: "Every {n} days",
        keepCount: "{n} snapshots",
        keepCountOne: "{n} snapshot",
        snapshotsTitle: "Backup snapshots",
        snapshotsCount: "{n}",
        searchPlaceholder: "Search notes, session titles or dates",
        searchAria: "Search backup snapshots",
        clearSearch: "Clear search",
        noSnapshotsTitle: "No snapshots yet",
        noSnapshotsHint: "Choose “Back up now” above to save all current sessions and referenced attachments as your first snapshot.",
        noMatchesTitle: "No matching snapshots",
        noMatchesHint: "Try another keyword, or clear the search to see every snapshot.",
        loading: "Loading backup status…",
        loadFailed: "Could not load backup status",
        retry: "Retry",
        invalidSnapshot: "Corrupt snapshot",
        invalidSnapshotHint: "Its manifest cannot be read. Delete it and create a new backup.",
        manualBackupTitle: "Manual backup",
        automaticBackupTitle: "Automatic backup",
        autoBadge: "Auto",
        manualBadge: "Manual",
        missingAttachmentsBadge: "{n} missing",
        statSessions: "{n} sessions",
        statSessionsOne: "{n} session",
        statAttachments: "{n} attachments",
        statAttachmentsOne: "{n} attachment",
        includesTitles: "Contains: {titles}",
        includesMore: " …",
        actionInspect: "Inspect sessions",
        actionCollapse: "Collapse",
        actionRestore: "Restore",
        actionDelete: "Delete",
        detailLoading: "Reading snapshot details…",
        detailFailed: "Could not read snapshot details",
        detailEmpty: "This snapshot contains no sessions.",
        detailHead: "Total: {total} · Missing: {missing} · Existing: {existing}",
        sessionMissing: "Missing",
        sessionExists: "Existing",
        sessionLive: "Live",
        sessionMeta: "{events} events · updated {time}",
        workspaceLabel: "Workspace: {name}",
        cwdLabel: "Directory: {path}",
        noWorkspace: "Not in a workspace",
        restoreTitle: "Restore this backup?",
        restoreIntro: "Sessions in this snapshot will be written back to DSH. Only currently missing sessions are restored by default.",
        restoreSummaryMissing: "Total: {total} · Missing: {missing} · Existing: {existing} · Live: {live}",
        restoreSummaryLoading: "Checking current session availability…",
        replaceLabel: "Also replace existing idle sessions",
        replaceHint: "Live sessions are never overwritten or stopped. When checked, current logs of existing idle sessions are permanently replaced by the snapshot and cannot be undone.",
        restoreNote: "Files are verified before restoring. Restored sessions are attached back to their workspace when possible, and any missing referenced attachments are restored.",
        restoreConfirm: "Restore",
        restoreConfirmCount: "Restore {n} sessions",
        restoreConfirmCountOne: "Restore {n} session",
        restoreReplaceConfirm: "Replace and restore {n} sessions",
        restoreReplaceConfirmOne: "Replace and restore {n} session",
        restoreReplaceWarning: "This permanently replaces the current logs of {n} idle sessions and cannot be undone; the snapshot itself remains.",
        restoreReplaceWarningOne: "This permanently replaces the current log of {n} idle session and cannot be undone; the snapshot itself remains.",
        restoreNothing: "Nothing to restore: every session already exists. Check the replacement option to replace idle ones.",
        restoreNothingLive: "Nothing to restore: every session already exists and is live. Live sessions are never overwritten.",
        restoreCheckFailed: "Could not check current session status",
        restoreRetryCheck: "Check again",
        restoreCancel: "Cancel",
        restoringWorking: "Restoring…",
        deleteTitle: "Delete this backup?",
        deleteIntro: "This permanently deletes the snapshot created at {time}.",
        deleteWarning: "Only this snapshot in the backup directory is removed. Current sessions, workspaces and attachments are untouched.",
        deleteConfirm: "Delete",
        deleteCancel: "Cancel",
        deletingWorking: "Deleting…",
        dismissNotice: "Dismiss notice",
        createdNotice: "Snapshot created — sessions: {sessions}, attachments: {attachments}, size: {size}.",
        createdMissingNotice: "{n} attachments were unavailable during backup.",
        restoredNotice: "Restore finished: {restored} restored, {skipped} skipped, {failed} failed.",
        restoredWarnings: "{n} additional notices.",
        restoredReloadHint: "Restored sessions return to their workspaces; refresh the page if the sidebar has not updated yet.",
        deletedNotice: "Backup snapshot deleted.",
        noSessionsToBackup: "There are no sessions to back up.",
        errorInvalidArgument: "The request parameters are invalid.",
        errorInvalidNote: "The note must be 160 characters or fewer.",
        errorSessionNotFound: "One or more sessions could not be found.",
        errorSnapshotCorrupt: "The snapshot failed integrity verification. Nothing was changed.",
        errorSnapshotNotFound: "That snapshot could not be found; it may have been deleted.",
        requestFailed: "Request failed. Please try again.",
        actionFailed: "Operation failed.",
        gitErrorNotConfigured: "No Git repository is configured.",
        gitErrorRemote: "The Git repository URL is invalid. Do not embed usernames or tokens in it.",
        gitErrorBranch: "The Git branch name is invalid.",
        gitErrorProxy: "The Git proxy URL is invalid. Use http/https/socks5 without embedded credentials.",
        gitErrorNoSnapshots: "There are no local snapshots to push. Create a backup first.",
        gitErrorPush: "Git push failed. Check the remote URL, branch and local Git credentials.",
        gitErrorPull: "Git pull failed. Check the remote URL, branch and local Git credentials.",
        gitErrorGeneric: "The Git operation failed. Check local Git and credential configuration.",
        restoreFailedLine: "{title}: {detail}",
        warningCheckpoint: "{title} was restored, but its list summary could not be refreshed.",
        warningAttachmentMissingBackup: "An attachment for {title} was unavailable at backup time and was not restored.",
        warningAttachmentMissingSnapshot: "An attachment for {title} was not included in the snapshot.",
        warningAttachmentRestore: "Could not restore an attachment for {title}: {reason}",
        warningWorkspaceAttach: "{title} was restored but could not be reattached to its workspace.",
        warningGeneric: "A restore warning was reported.",
        attReasonAttachmentsUnavailable: "no attachment service is available",
        attReasonImageBackendUnsupported: "this attachment backend cannot restore local images",
        attReasonFileBackendUnsupported: "this attachment backend cannot restore local files",
        attReasonImagePathUnavailable: "the image's local path is unavailable",
        attReasonFilePathUnavailable: "the file's local path is unavailable",
        attReasonImageRefInvalid: "the image reference is invalid",
        attReasonFileRefInvalid: "the file reference is invalid",
        attReasonUnknownKind: "unknown attachment kind",
        attReasonWriteFailed: "attachment write failed",
        timeJustNow: "just now",
        minutesAgo: "{n} min ago",
        hoursAgo: "{n} h ago",
        daysAgo: "{n} d ago",
        footerIntro: "Snapshots are stored locally at ",
        footerNote: "Backups cover DSH session logs and their referenced image/file attachments, not code files in workspace directories.",
        noticeDetails: "Notice details",
      },
    };

    const CSS = [
      ".dshsb-root{box-sizing:border-box;display:flex;flex-direction:column;gap:16px;width:100%;max-width:1080px;padding:4px 0 36px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.55;}",
      ".dshsb-root *{box-sizing:border-box;}",
      ".dshsb-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;}",
      ".dshsb-headText{min-width:0;flex:1 1 360px;}",
      ".dshsb-title{margin:0;font-size:20px;font-weight:650;line-height:1.35;letter-spacing:.01em;color:var(--dsw-alias-label-primary);}",
      ".dshsb-subtitle{margin:5px 0 0;max-width:760px;color:var(--dsw-alias-label-secondary);font-size:12.5px;line-height:1.65;}",
      ".dshsb-headActions{display:flex;align-items:center;gap:8px;flex:none;}",
      ".dshsb-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.4;white-space:nowrap;cursor:pointer;transition:background .15s,border-color .15s,opacity .15s;}",
      ".dshsb-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);}",
      ".dshsb-btn:focus-visible,.dshsb-select:focus-visible,.dshsb-search:focus-visible,.dshsb-checkRow input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}",
      ".dshsb-btn:disabled,.dshsb-select:disabled{opacity:.55;cursor:not-allowed;}",
      ".dshsb-btnSmall{min-height:28px;padding:0 9px;font-size:12px;}",
      ".dshsb-btnPrimary{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600;}",
      ".dshsb-btnPrimary:hover:not(:disabled){background:var(--dsw-alias-label-primary);opacity:.92;}",
      ".dshsb-btnDanger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 42%,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-base);}",
      ".dshsb-btnDanger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,var(--dsw-alias-bg-base));}",
      ".dshsb-btnDangerSolid{background:var(--dsw-alias-state-error-primary);border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-base);font-weight:600;}",
      ".dshsb-btnDangerSolid:hover:not(:disabled){background:var(--dsw-alias-state-error-primary);opacity:.9;}",
      ".dshsb-btnGhost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-btnGhost:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}",
      ".dshsb-spinner{display:inline-block;width:14px;height:14px;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-label-primary);border-radius:50%;animation:dshsb-spin .8s linear infinite;flex:none;}",
      "@keyframes dshsb-spin{to{transform:rotate(360deg);}}",
      ".dshsb-progress{height:3px;margin-top:10px;overflow:hidden;border-radius:999px;background:var(--dsw-alias-bg-layer-2);}",
      ".dshsb-progress span{display:block;width:38%;height:100%;border-radius:inherit;background:var(--dsw-alias-label-primary);animation:dshsb-slide 1.25s ease-in-out infinite;}",
      "@keyframes dshsb-slide{0%{transform:translateX(-110%);}100%{transform:translateX(300%);}}",
      ".dshsb-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;}",
      ".dshsb-stat{min-width:0;display:flex;flex-direction:column;gap:3px;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);}",
      ".dshsb-statLabel{font-size:11.5px;line-height:1.45;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-statValue{font-size:20px;font-weight:650;line-height:1.3;letter-spacing:-.01em;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;}",
      ".dshsb-statSub{font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-actionCard{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);}",
      ".dshsb-actionMain{display:flex;align-items:flex-start;gap:12px;min-width:0;flex:1 1 auto;}",
      ".dshsb-actionIcon{display:flex;align-items:center;justify-content:center;flex:none;width:38px;height:38px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}",
      ".dshsb-actionText{min-width:0;}",
      ".dshsb-actionTitle{margin:0;font-size:14px;font-weight:650;line-height:1.45;}",
      ".dshsb-actionDesc{margin:3px 0 0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-actionSide{display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex:none;min-width:220px;}",
      ".dshsb-noteInput{appearance:none;width:100%;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;outline:none;}",
      ".dshsb-noteInput::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8;}",
      ".dshsb-noteInput:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;}",
      ".dshsb-noteInput:disabled{opacity:.55;cursor:not-allowed;}",
      ".dshsb-actionSide .dshsb-btn{width:100%;}",
      ".dshsb-actionSide .dshsb-progress{width:100%;}",
      ".dshsb-notice{display:flex;align-items:flex-start;gap:10px;padding:11px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-size:12.5px;line-height:1.6;}",
      ".dshsb-noticeSuccess{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 48%,var(--dsw-alias-border-l1));}",
      ".dshsb-noticeError{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dsw-alias-border-l1));}",
      ".dshsb-noticeWarn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,var(--dsw-alias-border-l1));}",
      ".dshsb-noticeBody{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;}",
      ".dshsb-noticeText{overflow-wrap:anywhere;}",
      ".dshsb-noticeList{margin:1px 0 0;padding-left:18px;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.6;max-height:170px;overflow:auto;}",
      ".dshsb-noticeClose{appearance:none;flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:17px;line-height:1;cursor:pointer;}",
      ".dshsb-noticeClose:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);}",
      ".dshsb-noticeClose:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;}",
      ".dshsb-settings{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:12px;align-items:end;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);}",
      ".dshsb-settingsHead{grid-column:1/-1;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
      ".dshsb-settingsTitle{margin:0;font-size:13.5px;font-weight:650;line-height:1.45;}",
      ".dshsb-settingsDesc{margin:3px 0 0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-dirty{display:inline-flex;align-items:center;height:21px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;color:var(--dsw-alias-label-primary);font-size:10.5px;white-space:nowrap;background:var(--dsw-alias-bg-layer-2);}",
      ".dshsb-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:11.5px;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-select{appearance:auto;width:100%;height:32px;padding:0 9px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;}",
      ".dshsb-settingsActions{display:flex;align-items:center;justify-content:flex-end;}",
      ".dshsb-gitCard{display:flex;flex-direction:column;gap:12px;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);}",
      ".dshsb-gitHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
      ".dshsb-gitFields{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(120px,.65fr) minmax(0,1.1fr);gap:12px;align-items:end;}",
      ".dshsb-gitFields .dshsb-noteInput{width:100%;}",
      ".dshsb-gitCheck{background:var(--dsw-alias-bg-base);}",
      ".dshsb-gitActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;}",
      ".dshsb-readOnly{grid-column:1/-1;margin:0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-state-warn-primary);}",
      ".dshsb-sectionHead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
      ".dshsb-sectionTitleWrap{display:flex;align-items:center;gap:8px;min-width:0;}",
      ".dshsb-sectionTitle{margin:0;font-size:14px;font-weight:650;line-height:1.45;}",
      ".dshsb-sectionTitle:focus{outline:none;}",
      ".dshsb-sectionTitle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px;border-radius:4px;}",
      ".dshsb-count{display:inline-flex;align-items:center;height:20px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:11px;white-space:nowrap;}",
      ".dshsb-search{appearance:none;width:min(290px,100%);height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;outline:none;}",
      ".dshsb-search::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8;}",
      ".dshsb-empty,.dshsb-state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:34px 18px;border:.5px dashed var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1);text-align:center;color:var(--dsw-alias-label-secondary);font-size:12.5px;}",
      ".dshsb-emptyIcon{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:11px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);margin-bottom:2px;}",
      ".dshsb-emptyTitle{margin:0;font-size:13.5px;font-weight:650;color:var(--dsw-alias-label-primary);}",
      ".dshsb-emptyDesc{margin:0;max-width:470px;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-list{display:flex;flex-direction:column;gap:10px;}",
      ".dshsb-card{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);}",
      ".dshsb-card:hover{border-color:var(--dsw-alias-border-l2);}",
      ".dshsb-card[data-expanded=\"true\"]{border-color:var(--dsw-alias-border-l2);}",
      ".dshsb-cardMain{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;}",
      ".dshsb-cardInfo{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1 1 320px;}",
      ".dshsb-cardTitleRow{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;}",
      ".dshsb-cardTitle{margin:0;font-size:14px;font-weight:650;line-height:1.45;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary);}",
      ".dshsb-chip{display:inline-flex;align-items:center;height:20px;padding:0 7px;border:.5px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10.5px;font-weight:500;white-space:nowrap;}",
      ".dshsb-chipAuto{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);}",
      ".dshsb-chipWarn{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,var(--dsw-alias-border-l1));}",
      ".dshsb-meta{display:flex;align-items:center;gap:4px 0;flex-wrap:wrap;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-metaItem{display:inline-flex;align-items:center;white-space:nowrap;}",
      ".dshsb-metaItem + .dshsb-metaItem::before{content:\"·\";margin:0 7px;opacity:.65;}",
      ".dshsb-id{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-previewTitles{margin:0;font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-cardActions{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap;flex:none;}",
      ".dshsb-detail{display:flex;flex-direction:column;gap:7px;padding-top:10px;border-top:.5px solid var(--dsw-alias-border-l1);}",
      ".dshsb-detailHead{margin:0;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-detailList{display:flex;flex-direction:column;gap:6px;max-height:330px;overflow:auto;padding-right:2px;}",
      ".dshsb-detailList:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:8px;}",
      ".dshsb-detailState{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 2px;font-size:12px;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-session{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:9px 10px;border:.5px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base);}",
      ".dshsb-sessionMain{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 auto;}",
      ".dshsb-sessionTitle{font-size:12.5px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;}",
      ".dshsb-sessionMeta{font-size:11px;line-height:1.55;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-status{display:inline-flex;align-items:center;flex:none;height:21px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:10.5px;font-weight:500;white-space:nowrap;}",
      ".dshsb-statusMissing{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2);}",
      ".dshsb-statusLive{color:var(--dsw-alias-state-warn-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 48%,var(--dsw-alias-border-l1));}",
      ".dshsb-foot{margin:0;font-size:11.5px;line-height:1.65;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-foot code{margin:0 2px;padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;}",
      ".dshsb-overlay{position:fixed;inset:0;z-index:2500;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--dsw-alias-bg-mask-3);}",
      ".dshsb-dialog{display:flex;flex-direction:column;gap:10px;width:min(510px,calc(100vw - 32px));max-height:min(700px,calc(100vh - 40px));overflow:auto;padding:20px;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv2);font-size:12.5px;line-height:1.6;}",
      ".dshsb-dialogTitle{margin:0;font-size:16px;font-weight:650;line-height:1.45;}",
      ".dshsb-dialogText{margin:0;font-size:12.5px;line-height:1.65;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-dialogSummary{margin:0;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;}",
      ".dshsb-dialogSummary strong{color:var(--dsw-alias-label-primary);font-weight:600;}",
      ".dshsb-checkRow{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;}",
      ".dshsb-checkRow input{flex:none;width:15px;height:15px;margin:2px 0 0;accent-color:var(--dsw-alias-label-primary);}",
      ".dshsb-checkText{display:flex;flex-direction:column;gap:2px;min-width:0;font-size:12px;line-height:1.55;}",
      ".dshsb-checkLabel{color:var(--dsw-alias-label-primary);font-weight:550;}",
      ".dshsb-checkHint{color:var(--dsw-alias-label-secondary);font-size:11.5px;}",
      ".dshsb-dialogError{margin:0;padding:9px 11px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 48%,var(--dsw-alias-border-l1));border-radius:9px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.6;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;}",
      ".dshsb-dialogWarning{margin:0;padding:9px 11px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 52%,var(--dsw-alias-border-l1));border-radius:9px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.6;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;}",
      ".dshsb-dialogBlocked{margin:0;padding:9px 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary);}",
      ".dshsb-dialogCheckRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".dshsb-dialogActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:4px;}",
      ".dshsb-dialog .dshsb-progress{margin-top:0;}",
      "@media (max-width:820px){.dshsb-stats{grid-template-columns:repeat(2,minmax(0,1fr));}.dshsb-settings{grid-template-columns:minmax(0,1fr) minmax(0,1fr);}.dshsb-settingsActions{grid-column:1/-1;justify-content:flex-start;}.dshsb-gitFields{grid-template-columns:minmax(0,1fr);}.dshsb-gitActions{justify-content:flex-start;}.dshsb-actionCard{align-items:stretch;flex-direction:column;}.dshsb-actionSide{align-items:stretch;min-width:0;}.dshsb-actionSide .dshsb-btn{width:auto;align-self:flex-start;}.dshsb-cardActions{justify-content:flex-start;}}",
      "@media (max-width:600px){.dshsb-title{font-size:18px;}.dshsb-search{width:100%;}.dshsb-sectionHead{align-items:stretch;}.dshsb-settings{grid-template-columns:minmax(0,1fr);}.dshsb-session{flex-direction:column;gap:6px;}.dshsb-detailList{max-height:none;overflow:visible;}.dshsb-dialog{padding:16px;}.dshsb-overlay{padding:12px;}}",
      "@media (prefers-reduced-motion:reduce){.dshsb-spinner{animation:none;}.dshsb-progress span{animation:none;width:100%;opacity:.6;}}",
    ].join("\n");

    function detectLanguage() {
      try {
        if (typeof document !== "undefined") {
          const docLang = String(document.documentElement.lang || "").toLowerCase();
          if (docLang.startsWith("zh")) return "zh";
          if (docLang.startsWith("en")) return "en";
        }
        const lang = String((typeof navigator !== "undefined" && navigator.language) || "zh").toLowerCase();
        return lang.startsWith("zh") ? "zh" : "en";
      } catch {
        return "zh";
      }
    }

    function dictString(key) {
      const lang = detectLanguage();
      return (STRINGS[lang] && STRINGS[lang][key]) || STRINGS.zh[key] || key;
    }

    function tOf(props) {
      const outer = typeof props.t === "function" ? props.t : dictString;
      return (key) => {
        try {
          const value = outer(key);
          if (typeof value === "string" && value.length > 0 && value !== key) return value;
        } catch {
          // fall through to the bundled dictionary
        }
        return dictString(key);
      };
    }

    function tr(template, values) {
      let text = String(template == null ? "" : template);
      for (const [key, value] of Object.entries(values || {})) {
        text = text.split("{" + key + "}").join(String(value));
      }
      return text;
    }

    async function requestJson(path, options) {
      const opts = options || {};
      const method = opts.method || "GET";
      const body = opts.body === undefined ? undefined : JSON.stringify(opts.body);
      let response;
      try {
        response = await fetch(API + path, {
          method,
          credentials: "same-origin",
          headers: body === undefined
            ? { accept: "application/json" }
            : { accept: "application/json", "content-type": "application/json" },
          body,
        });
      } catch {
        const error = new Error(dictString("requestFailed"));
        error.code = "NETWORK_ERROR";
        throw error;
      }
      let payload = null;
      try { payload = await response.json(); } catch { payload = null; }
      if (!response.ok || !payload) {
        const message = payload && typeof payload.message === "string" && payload.message.length > 0
          ? payload.message
          : dictString("requestFailed");
        const error = new Error(message);
        error.code = payload && typeof payload.code === "string" ? payload.code : "HTTP_" + response.status;
        error.status = response.status;
        throw error;
      }
      return payload;
    }

    function messageForError(error, t, lang) {
      const code = error && error.code;
      if (code === "SNAPSHOT_CORRUPT") return t("errorSnapshotCorrupt");
      if (code === "SNAPSHOT_NOT_FOUND") return t("errorSnapshotNotFound");
      if (code === "NO_SESSIONS") return t("noSessionsToBackup");
      if (code === "SETTINGS_UNAVAILABLE") return t("settingsReadOnly");
      if (lang === "en") {
        const gitKeys = {
          GIT_NOT_CONFIGURED: "gitErrorNotConfigured",
          INVALID_GIT_REMOTE: "gitErrorRemote",
          INVALID_GIT_BRANCH: "gitErrorBranch",
          INVALID_GIT_PROXY: "gitErrorProxy",
          NO_SNAPSHOTS_TO_PUSH: "gitErrorNoSnapshots",
          GIT_PUSH_FAILED: "gitErrorPush",
          GIT_PULL_FAILED: "gitErrorPull",
          GIT_COMMAND_FAILED: "gitErrorGeneric",
          GIT_PUSH_EMPTY_LOCAL: "gitErrorNoSnapshots",
        };
        if (gitKeys[code]) return t(gitKeys[code]);
        if (code === "INVALID_NOTE") return t("errorInvalidNote");
        if (code === "SESSION_NOT_FOUND") return t("errorSessionNotFound");
        if (code === "INVALID_ARGUMENT" || code === "INVALID_SNAPSHOT_ID" || code === "BODY_TOO_LARGE"
          || code === "INVALID_JSON" || code === "METHOD_NOT_ALLOWED") {
          return t("errorInvalidArgument");
        }
        return t("requestFailed");
      }
      if (error && typeof error.message === "string" && error.message.length > 0) return error.message;
      return t("actionFailed");
    }

    function attachmentReasonText(code, t) {
      const keys = {
        attachments_unavailable: "attReasonAttachmentsUnavailable",
        image_backend_unsupported: "attReasonImageBackendUnsupported",
        file_backend_unsupported: "attReasonFileBackendUnsupported",
        image_path_unavailable: "attReasonImagePathUnavailable",
        file_path_unavailable: "attReasonFilePathUnavailable",
        image_ref_invalid: "attReasonImageRefInvalid",
        file_ref_invalid: "attReasonFileRefInvalid",
        unknown_kind: "attReasonUnknownKind",
        write_failed: "attReasonWriteFailed",
      };
      return t(keys[code] || "attReasonWriteFailed");
    }

    function formatRestoreWarning(item, t) {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") return t("warningGeneric");
      const title = item.title || item.sessionId || "";
      switch (item.code) {
        case "checkpoint":
          return tr(t("warningCheckpoint"), { title });
        case "attachmentMissing":
          return item.backupMissing
            ? tr(t("warningAttachmentMissingBackup"), { title })
            : tr(t("warningAttachmentMissingSnapshot"), { title });
        case "attachmentRestore":
          return tr(t("warningAttachmentRestore"), {
            title,
            reason: attachmentReasonText(item.reason, t),
          });
        case "workspaceAttach":
          return tr(t("warningWorkspaceAttach"), { title });
        default:
          return t("warningGeneric");
      }
    }

    function formatBytes(bytes) {
      const value = Number(bytes);
      if (!Number.isFinite(value) || value <= 0) return "0 B";
      const units = ["B", "KB", "MB", "GB", "TB"];
      let amount = value;
      let index = 0;
      while (amount >= 1024 && index < units.length - 1) {
        amount /= 1024;
        index += 1;
      }
      const digits = index === 0 ? 0 : amount >= 10 ? 1 : 2;
      return amount.toFixed(digits) + " " + units[index];
    }

    function formatDateTime(value, lang) {
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return String(value || "");
      try {
        return new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        }).format(date);
      } catch {
        return date.toLocaleString();
      }
    }

    function relativeTime(value, t, now, lang) {
      const time = new Date(value).getTime();
      if (!Number.isFinite(time)) return "";
      const seconds = Math.max(0, Math.floor((now - time) / 1000));
      if (seconds < 60) return t("timeJustNow");
      if (seconds < 3600) return tr(t("minutesAgo"), { n: Math.floor(seconds / 60) });
      if (seconds < 86400) return tr(t("hoursAgo"), { n: Math.floor(seconds / 3600) });
      if (seconds < 7 * 86400) return tr(t("daysAgo"), { n: Math.floor(seconds / 86400) });
      return formatDateTime(value, lang);
    }

    function pickSettings(settings) {
      return {
        autoBackupMinutes: Number(settings && settings.autoBackupMinutes) || 0,
        maxSnapshots: Number(settings && settings.maxSnapshots) || 20,
      };
    }

    function sameSettings(left, right) {
      return Boolean(left && right)
        && Number(left.autoBackupMinutes) === Number(right.autoBackupMinutes)
        && Number(left.maxSnapshots) === Number(right.maxSnapshots);
    }

    function pickGitSettings(settings) {
      return {
        gitRemote: typeof (settings && settings.gitRemote) === "string" ? settings.gitRemote : "",
        gitBranch: typeof (settings && settings.gitBranch) === "string" && settings.gitBranch.length > 0
          ? settings.gitBranch
          : "main",
        gitProxy: typeof (settings && settings.gitProxy) === "string" ? settings.gitProxy : "",
        gitAutoPush: Boolean(settings && settings.gitAutoPush === true),
      };
    }

    function sameGitSettings(left, right) {
      return Boolean(left && right)
        && String(left.gitRemote) === String(right.gitRemote)
        && String(left.gitBranch) === String(right.gitBranch)
        && String(left.gitProxy) === String(right.gitProxy)
        && Boolean(left.gitAutoPush) === Boolean(right.gitAutoPush);
    }

    function autoOptionLabel(minutes, t) {
      const value = Number(minutes);
      if (!value) return t("autoOff");
      if (value % 1440 === 0) return tr(t("everyDays"), { n: value / 1440 });
      if (value % 60 === 0) {
        const hours = value / 60;
        return tr(hours === 1 ? t("everyHour") : t("everyHours"), { n: hours });
      }
      return tr(t("everyMinutes"), { n: value });
    }

    function ArchiveGlyph(props) {
      const size = props && props.size ? props.size : 20;
      return h(
        "svg",
        { viewBox: "0 0 24 24", width: size, height: size, fill: "none", "aria-hidden": "true" },
        h("path", {
          d: "M12 4v9m0 0-3.5-3.5M12 13l3.5-3.5M5 15.5v2A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-2",
          stroke: "currentColor",
          strokeWidth: 1.8,
          strokeLinecap: "round",
          strokeLinejoin: "round",
        }),
      );
    }

    function ProgressBar(label) {
      return h(
        "div",
        { className: "dshsb-progress", role: "progressbar", "aria-label": label, "aria-valuetext": label },
        h("span", null),
      );
    }

    function Notice(props) {
      const notice = props.notice;
      const role = notice.tone === "error" ? "alert" : "status";
      return h(
        "div",
        {
          className: "dshsb-notice dshsb-notice" + (notice.tone === "success" ? "Success" : notice.tone === "error" ? "Error" : notice.tone === "warn" ? "Warn" : "Info"),
          role,
          "data-dshsb-notice": notice.tone,
        },
        h(
          "div",
          { className: "dshsb-noticeBody" },
          h("span", { className: "dshsb-noticeText" }, notice.text),
          Array.isArray(notice.details) && notice.details.length > 0
            ? h("ul", { className: "dshsb-noticeList", "aria-label": props.t("noticeDetails") },
              notice.details.map((line, index) => h("li", { key: index }, String(line))))
            : null,
        ),
        h(
          "button",
          {
            type: "button",
            className: "dshsb-noticeClose",
            "aria-label": props.t("dismissNotice"),
            title: props.t("dismissNotice"),
            onClick: props.onDismiss,
          },
          "×",
        ),
      );
    }

    function SessionBackupView(props) {
      const t = tOf(props);
      const lang = detectLanguage();
      const [data, setData] = React.useState(null);
      const [status, setStatus] = React.useState("loading");
      const [error, setError] = React.useState(null);
      const [busy, setBusy] = React.useState(null);
      const [notice, setNotice] = React.useState(null);
      const [expandedId, setExpandedId] = React.useState(null);
      const [details, setDetails] = React.useState({});
      const [modal, setModal] = React.useState(null);
      const [modalError, setModalError] = React.useState(null);
      const [replaceExisting, setReplaceExisting] = React.useState(false);
      const [query, setQuery] = React.useState("");
      const [note, setNote] = React.useState("");
      const [settingsDraft, setSettingsDraft] = React.useState(null);
      const [gitDraft, setGitDraft] = React.useState(null);

      const aliveRef = React.useRef(true);
      const stateSeqRef = React.useRef(0);
      const detailTokenRef = React.useRef(0);
      const detailTokensRef = React.useRef({});
      const lastServerSettingsRef = React.useRef(null);
      const lastServerGitRef = React.useRef(null);
      const openerRef = React.useRef(null);
      const cancelBtnRef = React.useRef(null);
      const dialogRef = React.useRef(null);
      const snapshotsTitleRef = React.useRef(null);
      const busyRef = React.useRef(busy);
      const modalRef = React.useRef(modal);
      const closeModalRef = React.useRef(null);
      const loadRef = React.useRef(null);
      busyRef.current = busy;
      modalRef.current = modal;

      const loadState = async (options) => {
        const opts = options || {};
        const initial = opts.initial === true;
        const silent = opts.silent === true;
        const seq = ++stateSeqRef.current;
        if (initial) setStatus("loading");
        else if (!silent) setBusy((current) => current === null ? "refresh" : current);
        try {
          const payload = await requestJson("/state");
          if (!aliveRef.current || seq !== stateSeqRef.current) return null;
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("loadFailed"));
          setData(payload);
          setStatus("ready");
          setError(null);
          const nextSettings = pickSettings(payload.settings);
          const previousServer = lastServerSettingsRef.current;
          setSettingsDraft((current) => (current === null || sameSettings(current, previousServer) ? nextSettings : current));
          lastServerSettingsRef.current = nextSettings;
          const nextGit = pickGitSettings(payload.settings);
          const previousGit = lastServerGitRef.current;
          setGitDraft((current) => (current === null || sameGitSettings(current, previousGit) ? nextGit : current));
          lastServerGitRef.current = nextGit;
          return payload;
        } catch (caught) {
          if (!aliveRef.current || seq !== stateSeqRef.current) return null;
          const text = (caught && caught.message) || t("loadFailed");
          if (initial) {
            setStatus("error");
            setError(text);
          } else if (!silent) {
            setNotice({ tone: "error", text: messageForError(caught, t, lang) });
          }
          return null;
        } finally {
          if (aliveRef.current && seq === stateSeqRef.current && !silent && !initial) {
            setBusy((current) => current === "refresh" ? null : current);
          }
        }
      };
      loadRef.current = loadState;

      const loadDetail = async (snapshotId) => {
        const token = ++detailTokenRef.current;
        detailTokensRef.current[snapshotId] = token;
        setDetails((current) => ({
          ...current,
          [snapshotId]: { status: "loading", data: (current[snapshotId] && current[snapshotId].data) || null, error: null },
        }));
        try {
          const payload = await requestJson("/snapshot?id=" + encodeURIComponent(snapshotId));
          if (!aliveRef.current || detailTokensRef.current[snapshotId] !== token) return null;
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("detailFailed"));
          setDetails((current) => ({
            ...current,
            [snapshotId]: { status: "ready", data: payload, error: null },
          }));
          return payload;
        } catch (caught) {
          if (!aliveRef.current || detailTokensRef.current[snapshotId] !== token) return null;
          setDetails((current) => ({
            ...current,
            [snapshotId]: { status: "error", data: null, error: messageForError(caught, t, lang) },
          }));
          return null;
        }
      };

      React.useEffect(() => {
        aliveRef.current = true;
        void loadRef.current({ initial: true });
        const timer = setInterval(() => {
          try {
            if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
            if (busyRef.current !== null || modalRef.current !== null) return;
            void loadRef.current({ silent: true });
          } catch { /* polling is opportunistic */ }
        }, 20000);
        return () => {
          aliveRef.current = false;
          stateSeqRef.current += 1;
          detailTokenRef.current += 1;
          clearInterval(timer);
        };
      }, []);

      const closeModal = () => {
        if (busyRef.current === "restore" || busyRef.current === "delete") return;
        setModal(null);
        setModalError(null);
        setReplaceExisting(false);
      };
      closeModalRef.current = closeModal;

      React.useEffect(() => {
        if (!modal) return undefined;
        const opener = openerRef.current;
        const focusTimer = setTimeout(() => {
          if (cancelBtnRef.current) {
            try { cancelBtnRef.current.focus(); } catch { /* ignore */ }
          }
        }, 0);
        const onKeyDown = (event) => {
          if (event.key === "Escape") {
            if (busyRef.current === "restore" || busyRef.current === "delete") return;
            event.preventDefault();
            if (closeModalRef.current) closeModalRef.current();
            return;
          }
          if (event.key !== "Tab") return;
          const dialog = dialogRef.current;
          if (!dialog) return;
          const focusable = Array.from(dialog.querySelectorAll(
            "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])",
          )).filter((element) => element.offsetParent !== null || element === document.activeElement);
          if (focusable.length === 0) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => {
          clearTimeout(focusTimer);
          document.removeEventListener("keydown", onKeyDown);
          if (opener && typeof opener.focus === "function" && document.contains(opener)) {
            try { opener.focus(); } catch { /* the trigger may have unmounted */ }
          }
        };
      }, [modal]);

      const handleRefresh = async () => {
        if (busyRef.current !== null) return;
        await loadState({});
        if (expandedId) {
          const current = details[expandedId];
          if (!current || current.status === "error") void loadDetail(expandedId);
        }
      };

      const handleCreate = async () => {
        if (busyRef.current !== null) return;
        setBusy("create");
        setNotice(null);
        try {
          const payload = await requestJson("/create", { method: "POST", body: { note: note.trim() } });
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("actionFailed"));
          const snapshot = payload.snapshot;
          let text = tr(t("createdNotice"), {
            sessions: snapshot.sessionCount,
            attachments: snapshot.attachmentCount,
            size: formatBytes(snapshot.totalBytes),
          });
          if (snapshot.missingAttachmentCount > 0) {
            text += " " + tr(t("createdMissingNotice"), { n: snapshot.missingAttachmentCount });
          }
          let tone = snapshot.missingAttachmentCount > 0 ? "warn" : "success";
          let details = null;
          if (payload.git) {
            if (payload.git.ok) {
              text += " " + (payload.git.pushed
                ? tr(t("gitAutoPushDone"), { branch: payload.git.branch })
                : t("gitAutoPushUpToDate"));
            } else {
              tone = "warn";
              text += " " + t("gitAutoPushFailed");
              if (lang === "zh" && typeof payload.git.message === "string" && payload.git.message.length > 0) {
                details = [payload.git.message];
              }
            }
          }
          setNotice({ tone, text, details });
          setNote("");
          setExpandedId(null);
          await loadState({ silent: true });
        } catch (caught) {
          setNotice({ tone: "error", text: messageForError(caught, t, lang) });
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const openRestore = (snapshot) => {
        if (busyRef.current !== null) return;
        openerRef.current = document.activeElement;
        setModalError(null);
        setReplaceExisting(false);
        setModal({ type: "restore", snapshot });
        // Always re-check current session availability before enabling restore.
        void loadDetail(snapshot.id);
      };

      const openDelete = (snapshot) => {
        if (busyRef.current !== null) return;
        openerRef.current = document.activeElement;
        setModalError(null);
        setModal({ type: "delete", snapshot });
      };

      const toggleDetail = (snapshotId) => {
        if (expandedId === snapshotId) {
          setExpandedId(null);
          return;
        }
        setExpandedId(snapshotId);
        const current = details[snapshotId];
        if (!current || current.status === "error") void loadDetail(snapshotId);
      };

      const confirmRestore = async () => {
        if (!modal || modal.type !== "restore" || busyRef.current !== null) return;
        const currentDetail = details[modal.snapshot.id];
        if (!currentDetail || currentDetail.status !== "ready") return;
        setBusy("restore");
        setModalError(null);
        try {
          const payload = await requestJson("/restore", {
            method: "POST",
            body: { snapshotId: modal.snapshot.id, replace: replaceExisting },
          });
          if (!payload || payload.counts === undefined) {
            throw new Error((payload && payload.message) || t("actionFailed"));
          }
          const counts = payload.counts;
          let text = tr(t("restoredNotice"), counts);
          if (counts.warnings > 0) text += " " + tr(t("restoredWarnings"), { n: counts.warnings });
          if (counts.restored > 0) text += " " + t("restoredReloadHint");
          const detailsList = [];
          if (Array.isArray(payload.warnings)) {
            for (const item of payload.warnings.slice(0, 50)) {
              detailsList.push(formatRestoreWarning(item, t));
            }
          }
          if (Array.isArray(payload.failed) && payload.failed.length > 0) {
            for (const item of payload.failed.slice(0, 50)) {
              detailsList.push(tr(t("restoreFailedLine"), {
                title: item.title || item.id || "",
                detail: item.message || t("actionFailed"),
              }));
            }
          }
          const tone = counts.failed > 0 ? "error" : counts.warnings > 0 ? "warn" : counts.restored > 0 ? "success" : "info";
          setModal(null);
          setModalError(null);
          setExpandedId(null);
          setDetails({});
          setNotice({ tone, text, details: detailsList });
          await loadState({ silent: true });
        } catch (caught) {
          if (aliveRef.current) setModalError(messageForError(caught, t, lang));
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const confirmDelete = async () => {
        if (!modal || modal.type !== "delete" || busyRef.current !== null) return;
        setBusy("delete");
        setModalError(null);
        try {
          const payload = await requestJson("/delete", {
            method: "POST",
            body: { snapshotId: modal.snapshot.id },
          });
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("actionFailed"));
          const deletedId = modal.snapshot.id;
          setModal(null);
          setModalError(null);
          setNotice({ tone: "success", text: t("deletedNotice") });
          if (expandedId === deletedId) setExpandedId(null);
          setDetails((current) => {
            const next = { ...current };
            delete next[deletedId];
            return next;
          });
          await loadState({ silent: true });
          setTimeout(() => {
            try { snapshotsTitleRef.current?.focus(); } catch { /* focus is best-effort */ }
          }, 60);
        } catch (caught) {
          if (aliveRef.current) setModalError(messageForError(caught, t, lang));
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const saveSettings = async () => {
        if (busyRef.current !== null || !settingsDraft) return;
        setBusy("settings");
        setNotice(null);
        try {
          const payload = await requestJson("/settings", {
            method: "POST",
            body: {
              autoBackupMinutes: Number(settingsDraft.autoBackupMinutes),
              maxSnapshots: Number(settingsDraft.maxSnapshots),
            },
          });
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("actionFailed"));
          const saved = pickSettings(payload.settings);
          lastServerSettingsRef.current = saved;
          setSettingsDraft(saved);
          setNotice({ tone: "success", text: t("settingsSaved") });
          await loadState({ silent: true });
        } catch (caught) {
          setNotice({ tone: "error", text: messageForError(caught, t, lang) });
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const saveGitSettings = async () => {
        if (busyRef.current !== null || !gitDraft) return;
        setBusy("git-save");
        setNotice(null);
        try {
          const payload = await requestJson("/settings", {
            method: "POST",
            body: {
              gitRemote: gitDraft.gitRemote.trim(),
              gitBranch: gitDraft.gitBranch.trim(),
              gitProxy: gitDraft.gitProxy.trim(),
              gitAutoPush: gitDraft.gitAutoPush,
            },
          });
          if (!payload || payload.ok === false) throw new Error((payload && payload.message) || t("actionFailed"));
          const saved = pickGitSettings(payload.settings);
          lastServerGitRef.current = saved;
          setGitDraft(saved);
          setNotice({ tone: "success", text: t("gitSettingsSaved") });
          await loadState({ silent: true });
        } catch (caught) {
          setNotice({ tone: "error", text: messageForError(caught, t, lang) });
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const runGitAction = async (kind) => {
        if (busyRef.current !== null) return;
        setBusy(kind === "push" ? "git-push" : "git-pull");
        setNotice(null);
        try {
          const payload = await requestJson(kind === "push" ? "/git/push" : "/git/pull", {
            method: "POST",
            body: {},
          });
          if (!payload) throw new Error(t("actionFailed"));
          if (kind === "push") {
            if (payload.ok === false) throw new Error(payload.message || t("actionFailed"));
            const text = payload.pushed
              ? tr(t("gitPushedNotice"), { n: payload.snapshotCount, branch: payload.branch })
              : t("gitUpToDateNotice");
            setNotice({ tone: "success", text });
            await loadState({ silent: true });
          } else {
            const pulled = Array.isArray(payload.pulled) ? payload.pulled.length : 0;
            const skipped = Array.isArray(payload.skipped) ? payload.skipped.length : 0;
            const invalid = Array.isArray(payload.invalid) ? payload.invalid.length : 0;
            let text
            let tone
            if (invalid > 0) {
              text = tr(t("gitPullInvalidNotice"), { pulled, skipped, invalid });
              tone = pulled > 0 ? "warn" : "error";
            } else if (pulled > 0) {
              text = tr(t("gitPulledNotice"), { n: pulled, skipped });
              tone = "success";
            } else {
              text = t("gitPullNoneNotice");
              tone = "info";
            }
            setNotice({ tone, text });
            if (pulled > 0) {
              setExpandedId(null);
              setDetails({});
              await loadState({ silent: true });
            }
          }
        } catch (caught) {
          setNotice({ tone: "error", text: messageForError(caught, t, lang) });
        } finally {
          if (aliveRef.current) setBusy(null);
        }
      };

      const renderNotice = () => notice
        ? h(Notice, { notice, t, onDismiss: () => setNotice(null) })
        : null;

      const renderLoading = () => h(
        "div",
        { className: "dshsb-state", "data-dshsb-state": "loading" },
        h("span", { className: "dshsb-spinner", "aria-hidden": "true" }),
        h("span", null, t("loading")),
      );

      const renderLoadError = () => h(
        "div",
        { className: "dshsb-state", role: "alert", "data-dshsb-state": "error" },
        h("strong", { className: "dshsb-emptyTitle" }, t("loadFailed")),
        h("span", { className: "dshsb-emptyDesc" }, error || t("requestFailed")),
        h(
          "button",
          { type: "button", className: "dshsb-btn", onClick: () => { void loadState({ initial: true }); } },
          t("retry"),
        ),
      );

      const renderSettings = () => {
        if (!data || !settingsDraft) return null;
        const writable = data.settingsWritable === true;
        const dirty = !sameSettings(settingsDraft, pickSettings(data.settings));
        const autoValues = Array.from(new Set([0, 15, 30, 60, 180, 360, 720, 1440, Number(settingsDraft.autoBackupMinutes)]))
          .sort((a, b) => a - b);
        const keepValues = Array.from(new Set([5, 10, 20, 50, 100, Number(settingsDraft.maxSnapshots)]))
          .sort((a, b) => a - b);
        const saving = busy === "settings";
        return h(
          "section",
          { className: "dshsb-settings", "aria-labelledby": "dshsb-settings-title" },
          h(
            "div",
            { className: "dshsb-settingsHead" },
            h(
              "div",
              null,
              h("h2", { className: "dshsb-settingsTitle", id: "dshsb-settings-title" }, t("settingsTitle")),
              h("p", { className: "dshsb-settingsDesc" }, t("settingsDesc")),
            ),
            dirty ? h("span", { className: "dshsb-dirty" }, t("settingsDirty")) : null,
          ),
          h(
            "label",
            { className: "dshsb-field" },
            h("span", null, t("autoBackupLabel")),
            h(
              "select",
              {
                className: "dshsb-select",
                "aria-label": t("autoBackupLabel"),
                value: String(settingsDraft.autoBackupMinutes),
                disabled: !writable || saving,
                onChange: (event) => setSettingsDraft((current) => ({
                  ...current,
                  autoBackupMinutes: Number(event.target.value),
                })),
              },
              autoValues.map((value) => h("option", { key: value, value: String(value) }, autoOptionLabel(value, t))),
            ),
          ),
          h(
            "label",
            { className: "dshsb-field" },
            h("span", null, t("retainLabel")),
            h(
              "select",
              {
                className: "dshsb-select",
                "aria-label": t("retainLabel"),
                value: String(settingsDraft.maxSnapshots),
                disabled: !writable || saving,
                onChange: (event) => setSettingsDraft((current) => ({
                  ...current,
                  maxSnapshots: Number(event.target.value),
                })),
              },
              keepValues.map((value) => h("option", { key: value, value: String(value) }, tr(t(value === 1 ? "keepCountOne" : "keepCount"), { n: value }))),
            ),
          ),
          h(
            "div",
            { className: "dshsb-settingsActions" },
            h(
              "button",
              {
                type: "button",
                className: "dshsb-btn",
                disabled: !writable || !dirty || busy !== null,
                onClick: () => { void saveSettings(); },
              },
              saving
                ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("settingsSaving"))
                : t("settingsSave"),
            ),
          ),
          !writable ? h("p", { className: "dshsb-readOnly" }, t("settingsReadOnly")) : null,
        );
      };

      const renderGit = () => {
        if (!data || !gitDraft) return null;
        const writable = data.settingsWritable === true;
        const dirty = !sameGitSettings(gitDraft, pickGitSettings(data.settings));
        const configured = String(data.settings.gitRemote || "").trim().length > 0;
        const savingGit = busy === "git-save";
        const pushing = busy === "git-push";
        const pulling = busy === "git-pull";
        return h(
          "section",
          {
            className: "dshsb-gitCard",
            "data-dshsb-git": "",
            "aria-labelledby": "dshsb-git-title",
          },
          h(
            "div",
            { className: "dshsb-gitHead" },
            h(
              "div",
              null,
              h("h2", { className: "dshsb-settingsTitle", id: "dshsb-git-title" }, t("gitTitle")),
              h("p", { className: "dshsb-settingsDesc" }, t("gitDesc")),
            ),
            dirty ? h("span", { className: "dshsb-dirty" }, t("settingsDirty")) : null,
          ),
          h(
            "div",
            { className: "dshsb-gitFields" },
            h(
              "label",
              { className: "dshsb-field" },
              h("span", null, t("gitRemoteLabel")),
              h("input", {
                type: "text",
                className: "dshsb-noteInput",
                value: gitDraft.gitRemote,
                placeholder: t("gitRemotePlaceholder"),
                "aria-label": t("gitRemoteLabel"),
                maxLength: 500,
                spellCheck: false,
                autoComplete: "off",
                disabled: busy !== null || !writable,
                onChange: (event) => setGitDraft((current) => ({
                  ...current,
                  gitRemote: event.target.value,
                })),
              }),
            ),
            h(
              "label",
              { className: "dshsb-field" },
              h("span", null, t("gitBranchLabel")),
              h("input", {
                type: "text",
                className: "dshsb-noteInput",
                value: gitDraft.gitBranch,
                placeholder: "main",
                "aria-label": t("gitBranchLabel"),
                maxLength: 120,
                spellCheck: false,
                autoComplete: "off",
                disabled: busy !== null || !writable,
                onChange: (event) => setGitDraft((current) => ({
                  ...current,
                  gitBranch: event.target.value,
                })),
              }),
            ),
            h(
              "label",
              { className: "dshsb-field" },
              h("span", null, t("gitProxyLabel")),
              h("input", {
                type: "text",
                className: "dshsb-noteInput",
                value: gitDraft.gitProxy,
                placeholder: t("gitProxyPlaceholder"),
                "aria-label": t("gitProxyLabel"),
                maxLength: 300,
                spellCheck: false,
                autoComplete: "off",
                disabled: busy !== null || !writable,
                onChange: (event) => setGitDraft((current) => ({
                  ...current,
                  gitProxy: event.target.value,
                })),
              }),
            ),
          ),
          h(
            "label",
            { className: "dshsb-checkRow dshsb-gitCheck" },
            h("input", {
              type: "checkbox",
              checked: gitDraft.gitAutoPush,
              disabled: busy !== null || !writable,
              onChange: (event) => setGitDraft((current) => ({
                ...current,
                gitAutoPush: event.target.checked,
              })),
            }),
            h(
              "span",
              { className: "dshsb-checkText" },
              h("span", { className: "dshsb-checkLabel" }, t("gitAutoPushLabel")),
              h("span", { className: "dshsb-checkHint" }, t("gitAutoPushHint")),
            ),
          ),
          h(
            "div",
            { className: "dshsb-gitActions" },
            h(
              "button",
              {
                type: "button",
                className: "dshsb-btn",
                "data-action": "git-save",
                disabled: !writable || !dirty || busy !== null,
                onClick: () => { void saveGitSettings(); },
              },
              savingGit
                ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("settingsSaving"))
                : t("gitSave"),
            ),
            h(
              "button",
              {
                type: "button",
                className: "dshsb-btn",
                "data-action": "git-pull",
                disabled: !configured || busy !== null,
                onClick: () => { void runGitAction("pull"); },
              },
              pulling
                ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("gitPulling"))
                : t("gitPull"),
            ),
            h(
              "button",
              {
                type: "button",
                className: "dshsb-btn dshsb-btnPrimary",
                "data-action": "git-push",
                disabled: !configured || busy !== null,
                onClick: () => { void runGitAction("push"); },
              },
              pushing
                ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("gitPushing"))
                : t("gitPush"),
            ),
          ),
          !configured ? h("p", { className: "dshsb-readOnly" }, t("gitNotConfigured")) : null,
          !writable ? h("p", { className: "dshsb-readOnly" }, t("settingsReadOnly")) : null,
          pushing || pulling
            ? ProgressBar(pushing ? t("progressGitPush") : t("progressGitPull"))
            : null,
        );
      };

      const renderDetail = (snapshot) => {
        const detail = details[snapshot.id];
        if (!detail || detail.status === "loading") {
          return h(
            "div",
            { className: "dshsb-detailState" },
            h("span", { className: "dshsb-spinner", "aria-hidden": "true" }),
            h("span", null, t("detailLoading")),
          );
        }
        if (detail.status === "error") {
          return h(
            "div",
            { className: "dshsb-detailState", role: "alert" },
            h("span", null, t("detailFailed") + (detail.error ? "：" + detail.error : "")),
            h(
              "button",
              { type: "button", className: "dshsb-btn dshsb-btnSmall", onClick: () => { void loadDetail(snapshot.id); } },
              t("retry"),
            ),
          );
        }
        const sessions = (detail.data && detail.data.sessions) || [];
        if (sessions.length === 0) {
          return h("div", { className: "dshsb-detailState" }, t("detailEmpty"));
        }
        const missing = sessions.filter((item) => !item.exists).length;
        const existing = sessions.length - missing;
        return h(
          React.Fragment,
          null,
          h("p", { className: "dshsb-detailHead" }, tr(t("detailHead"), { total: sessions.length, missing, existing })),
          h(
            "div",
            {
              className: "dshsb-detailList",
              tabIndex: 0,
              role: "region",
              "aria-label": t("detailHead")
                .split("{total}").join(String(sessions.length))
                .split("{missing}").join(String(missing))
                .split("{existing}").join(String(existing)),
            },
            sessions.map((session) => {
              const statusLabel = session.live ? t("sessionLive") : session.exists ? t("sessionExists") : t("sessionMissing");
              const statusClass = session.live ? "dshsb-statusLive" : session.exists ? "dshsb-statusExists" : "dshsb-statusMissing";
              const place = session.workspaceTitle
                ? tr(t("workspaceLabel"), { name: session.workspaceTitle })
                : session.cwd
                  ? tr(t("cwdLabel"), { path: session.cwd })
                  : t("noWorkspace");
              return h(
                "div",
                { className: "dshsb-session", key: session.id, "data-dshsb-session": session.id },
                h(
                  "div",
                  { className: "dshsb-sessionMain" },
                  h("span", { className: "dshsb-sessionTitle" }, session.title || session.id),
                  h("span", { className: "dshsb-sessionMeta" }, place),
                  h(
                    "span",
                    { className: "dshsb-sessionMeta" },
                    tr(t("sessionMeta"), { events: session.eventCount, time: formatDateTime(session.updatedAt, lang) }),
                    session.attachmentCount > 0
                      ? " · " + tr(t(session.attachmentCount === 1 ? "statAttachmentsOne" : "statAttachments"), { n: session.attachmentCount })
                      : "",
                  ),
                ),
                h("span", { className: "dshsb-status " + statusClass }, statusLabel),
              );
            }),
          ),
        );
      };

      const renderSnapshotCard = (snapshot, now) => {
        const valid = snapshot.valid !== false && !snapshot.corrupt;
        const expanded = expandedId === snapshot.id;
        if (!valid) {
          return h(
            "article",
            {
              className: "dshsb-card",
              key: snapshot.id,
              "data-dshsb-snapshot": snapshot.id,
              "data-corrupt": "true",
            },
            h(
              "div",
              { className: "dshsb-cardMain" },
              h(
                "div",
                { className: "dshsb-cardInfo" },
                h(
                  "div",
                  { className: "dshsb-cardTitleRow" },
                  h("h3", { className: "dshsb-cardTitle" }, t("invalidSnapshot")),
                  h("span", { className: "dshsb-chip dshsb-chipWarn" }, t("invalidSnapshot")),
                ),
                h("p", { className: "dshsb-previewTitles" }, t("invalidSnapshotHint")),
                h("span", { className: "dshsb-id" }, snapshot.id + (snapshot.error ? " · " + snapshot.error : "")),
              ),
              h(
                "div",
                { className: "dshsb-cardActions" },
                h(
                  "button",
                  {
                    type: "button",
                    className: "dshsb-btn dshsb-btnDanger dshsb-btnSmall",
                    "data-action": "delete",
                    disabled: busy !== null,
                    onClick: () => openDelete(snapshot),
                  },
                  t("actionDelete"),
                ),
              ),
            ),
          );
        }
        const isAuto = snapshot.trigger === "auto";
        const title = snapshot.note || (isAuto ? t("automaticBackupTitle") : t("manualBackupTitle"));
        const previewTitles = Array.isArray(snapshot.titles) ? snapshot.titles.filter(Boolean) : [];
        const preview = previewTitles.length > 0
          ? tr(t("includesTitles"), {
            titles: previewTitles.join(" / ") + (snapshot.sessionCount > previewTitles.length ? t("includesMore") : ""),
          })
          : "";
        return h(
          "article",
          {
            className: "dshsb-card",
            key: snapshot.id,
            "data-dshsb-snapshot": snapshot.id,
            "data-expanded": expanded ? "true" : "false",
          },
          h(
            "div",
            { className: "dshsb-cardMain" },
            h(
              "div",
              { className: "dshsb-cardInfo" },
              h(
                "div",
                { className: "dshsb-cardTitleRow" },
                h("h3", { className: "dshsb-cardTitle" }, title),
                snapshot.note
                  ? h("span", { className: "dshsb-chip" + (isAuto ? " dshsb-chipAuto" : "") }, isAuto ? t("autoBadge") : t("manualBadge"))
                  : null,
                snapshot.missingAttachmentCount > 0
                  ? h("span", { className: "dshsb-chip dshsb-chipWarn" }, tr(t("missingAttachmentsBadge"), { n: snapshot.missingAttachmentCount }))
                  : null,
              ),
              h(
                "div",
                { className: "dshsb-meta" },
                h("span", { className: "dshsb-metaItem" }, relativeTime(snapshot.createdAt, t, now, lang)),
                h("span", { className: "dshsb-metaItem" }, formatDateTime(snapshot.createdAt, lang)),
                h("span", { className: "dshsb-metaItem" }, tr(t(snapshot.sessionCount === 1 ? "statSessionsOne" : "statSessions"), { n: snapshot.sessionCount })),
                h("span", { className: "dshsb-metaItem" }, tr(t(snapshot.attachmentCount === 1 ? "statAttachmentsOne" : "statAttachments"), { n: snapshot.attachmentCount })),
                h("span", { className: "dshsb-metaItem" }, formatBytes(snapshot.totalBytes)),
              ),
              preview ? h("p", { className: "dshsb-previewTitles" }, preview) : null,
              h("span", { className: "dshsb-id" }, snapshot.id),
            ),
            h(
              "div",
              { className: "dshsb-cardActions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn dshsb-btnSmall dshsb-btnGhost",
                  "data-action": "inspect",
                  "aria-expanded": expanded ? "true" : "false",
                  "aria-controls": "dshsb-detail-" + snapshot.id,
                  onClick: () => toggleDetail(snapshot.id),
                },
                expanded ? t("actionCollapse") : t("actionInspect"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn dshsb-btnSmall",
                  "data-action": "restore",
                  disabled: busy !== null,
                  onClick: () => openRestore(snapshot),
                },
                t("actionRestore"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn dshsb-btnSmall dshsb-btnDanger",
                  "data-action": "delete",
                  disabled: busy !== null,
                  onClick: () => openDelete(snapshot),
                },
                t("actionDelete"),
              ),
            ),
          ),
          expanded
            ? h(
              "div",
              { className: "dshsb-detail", id: "dshsb-detail-" + snapshot.id, "data-dshsb-detail": snapshot.id },
              renderDetail(snapshot),
            )
            : null,
        );
      };

      const renderModal = () => {
        if (!modal) return null;
        const snapshot = modal.snapshot;
        const restoring = busy === "restore";
        const deleting = busy === "delete";
        const modalBusy = restoring || deleting;
        const onOverlayDown = (event) => {
          if (event.target === event.currentTarget && !modalBusy) closeModal();
        };
        if (modal.type === "delete") {
          return h(
            "div",
            { className: "dshsb-overlay", onMouseDown: onOverlayDown },
            h(
              "div",
              {
                className: "dshsb-dialog",
                ref: dialogRef,
                role: "dialog",
                "aria-modal": "true",
                "aria-labelledby": "dshsb-delete-title",
                "data-dshsb-modal": "delete",
              },
              h("h3", { className: "dshsb-dialogTitle", id: "dshsb-delete-title" }, t("deleteTitle")),
              h("p", { className: "dshsb-dialogText" }, tr(t("deleteIntro"), { time: formatDateTime(snapshot.createdAt, lang) })),
              h("p", { className: "dshsb-dialogSummary" }, h("strong", null, snapshot.note || snapshot.id), h("br"), snapshot.id),
              h("p", { className: "dshsb-dialogText" }, t("deleteWarning")),
              modalError ? h("p", { className: "dshsb-dialogError", role: "alert" }, modalError) : null,
              deleting ? ProgressBar(t("progressDelete")) : null,
              h(
                "div",
                { className: "dshsb-dialogActions" },
                h(
                  "button",
                  {
                    type: "button",
                    className: "dshsb-btn",
                    ref: cancelBtnRef,
                    "data-dialog-action": "cancel",
                    disabled: modalBusy,
                    onClick: closeModal,
                  },
                  t("deleteCancel"),
                ),
                h(
                  "button",
                  {
                    type: "button",
                    className: "dshsb-btn dshsb-btnDangerSolid",
                    "data-dialog-action": "confirm",
                    disabled: modalBusy,
                    onClick: () => { void confirmDelete(); },
                  },
                  deleting
                    ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("deletingWorking"))
                    : t("deleteConfirm"),
                ),
              ),
            ),
          );
        }

        const detail = details[snapshot.id];
        const detailReady = Boolean(detail && detail.status === "ready" && detail.data);
        let summaryLine = t("restoreSummaryLoading");
        let missingCount = 0;
        let existingCount = Number(snapshot.sessionCount) || 0;
        let liveCount = 0;
        let replaceableCount = 0;
        if (detailReady) {
          const sessions = detail.data.sessions || [];
          missingCount = sessions.filter((item) => !item.exists).length;
          existingCount = sessions.length - missingCount;
          liveCount = sessions.filter((item) => item.live).length;
          replaceableCount = Math.max(0, existingCount - liveCount);
          summaryLine = tr(t("restoreSummaryMissing"), {
            total: sessions.length,
            missing: missingCount,
            existing: existingCount,
            live: liveCount,
          });
        } else if (detail && detail.status === "error") {
          summaryLine = t("restoreCheckFailed");
        }
        const recoverableCount = missingCount + (replaceExisting ? replaceableCount : 0);
        const nothingLive = detailReady && missingCount === 0 && existingCount > 0 && liveCount === existingCount;
        const blockedReason = detailReady && recoverableCount === 0
          ? (nothingLive ? t("restoreNothingLive") : t("restoreNothing"))
          : null;
        let confirmLabel = t("restoreConfirm");
        if (detailReady && recoverableCount > 0) {
          const replacing = replaceExisting && replaceableCount > 0;
          const key = replacing
            ? (recoverableCount === 1 ? "restoreReplaceConfirmOne" : "restoreReplaceConfirm")
            : (recoverableCount === 1 ? "restoreConfirmCountOne" : "restoreConfirmCount");
          confirmLabel = tr(t(key), { n: recoverableCount });
        }
        return h(
          "div",
          { className: "dshsb-overlay", onMouseDown: onOverlayDown },
          h(
            "div",
            {
              className: "dshsb-dialog",
              ref: dialogRef,
              role: "dialog",
              "aria-modal": "true",
              "aria-labelledby": "dshsb-restore-title",
              "data-dshsb-modal": "restore",
            },
            h("h3", { className: "dshsb-dialogTitle", id: "dshsb-restore-title" }, t("restoreTitle")),
            h("p", { className: "dshsb-dialogText" }, t("restoreIntro")),
            h(
              "p",
              { className: "dshsb-dialogSummary" },
              h("strong", null, snapshot.note || (snapshot.trigger === "auto" ? t("automaticBackupTitle") : t("manualBackupTitle"))),
              h("br"),
              summaryLine,
            ),
            detail && detail.status === "error"
              ? h(
                "div",
                { className: "dshsb-dialogBlocked dshsb-dialogCheckRow", role: "alert" },
                h("span", null, t("restoreCheckFailed")),
                h(
                  "button",
                  {
                    type: "button",
                    className: "dshsb-btn dshsb-btnSmall",
                    disabled: modalBusy,
                    onClick: () => { void loadDetail(snapshot.id); },
                  },
                  t("restoreRetryCheck"),
                ),
              )
              : null,
            h(
              "label",
              { className: "dshsb-checkRow" },
              h("input", {
                type: "checkbox",
                checked: replaceExisting,
                disabled: modalBusy,
                onChange: (event) => setReplaceExisting(event.target.checked),
              }),
              h(
                "span",
                { className: "dshsb-checkText" },
                h("span", { className: "dshsb-checkLabel" }, t("replaceLabel")),
                h("span", { className: "dshsb-checkHint" }, t("replaceHint")),
              ),
            ),
            detailReady && replaceExisting && replaceableCount > 0
              ? h(
                "p",
                { className: "dshsb-dialogWarning", role: "status", "data-dshsb-replace-warning": "" },
                tr(t(replaceableCount === 1 ? "restoreReplaceWarningOne" : "restoreReplaceWarning"), { n: replaceableCount }),
              )
              : null,
            blockedReason
              ? h("p", { className: "dshsb-dialogBlocked", role: "status", "data-dshsb-blocked": "" }, blockedReason)
              : null,
            h("p", { className: "dshsb-dialogText" }, t("restoreNote")),
            modalError ? h("p", { className: "dshsb-dialogError", role: "alert" }, modalError) : null,
            restoring ? ProgressBar(t("progressRestore")) : null,
            h(
              "div",
              { className: "dshsb-dialogActions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn",
                  ref: cancelBtnRef,
                  "data-dialog-action": "cancel",
                  disabled: modalBusy,
                  onClick: closeModal,
                },
                t("restoreCancel"),
              ),
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn dshsb-btnPrimary",
                  "data-dialog-action": "confirm",
                  disabled: modalBusy || !detailReady || recoverableCount === 0,
                  onClick: () => { void confirmRestore(); },
                },
                restoring
                  ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("restoringWorking"))
                  : confirmLabel,
              ),
            ),
          ),
        );
      };

      const renderContent = () => {
        if (status === "loading" && !data) return renderLoading();
        if (status === "error" && !data) return renderLoadError();
        if (!data) return renderLoadError();
        const now = Date.now();
        const settings = pickSettings(data.settings);
        const snapshots = Array.isArray(data.snapshots) ? data.snapshots : [];
        const normalizedQuery = query.trim().toLowerCase().replace(/\//g, "-");
        const matchesQuery = (item) => {
          const dateLabel = formatDateTime(item.createdAt, lang);
          return [item.id, item.note, item.createdAt, dateLabel, ...(item.titles || [])]
            .filter(Boolean).join(" ").toLowerCase().replace(/\//g, "-").includes(normalizedQuery);
        };
        const filtered = normalizedQuery.length === 0
          ? snapshots
          : snapshots.filter(matchesQuery);
        const creating = busy === "create";
        const refreshing = busy === "refresh";

        return h(
          React.Fragment,
          null,
          h(
            "header",
            { className: "dshsb-header" },
            h(
              "div",
              { className: "dshsb-headText" },
              h("h1", { className: "dshsb-title" }, t("title")),
              h("p", { className: "dshsb-subtitle" }, t("subtitle")),
            ),
            h(
              "div",
              { className: "dshsb-headActions" },
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn",
                  "data-action": "refresh",
                  disabled: busy !== null,
                  onClick: () => { void handleRefresh(); },
                },
                refreshing
                  ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("refreshing"))
                  : t("refresh"),
              ),
            ),
          ),
          renderNotice(),
          h(
            "section",
            { className: "dshsb-stats", "aria-label": t("title") },
            h(
              "div",
              { className: "dshsb-stat", "data-dshsb-stat": "current" },
              h("span", { className: "dshsb-statLabel" }, t("statsCurrent")),
              h("strong", { className: "dshsb-statValue" }, String(data.current.sessionCount)),
              h("span", { className: "dshsb-statSub" }, tr(t("statsCurrentSub"), { n: data.current.liveCount })),
            ),
            h(
              "div",
              { className: "dshsb-stat", "data-dshsb-stat": "snapshots" },
              h("span", { className: "dshsb-statLabel" }, t("statsSnapshots")),
              h("strong", { className: "dshsb-statValue" }, String(data.stats.snapshotCount)),
              h("span", { className: "dshsb-statSub" }, tr(t("statsSnapshotsSub"), { n: settings.maxSnapshots })),
            ),
            h(
              "div",
              { className: "dshsb-stat", "data-dshsb-stat": "protected" },
              h("span", { className: "dshsb-statLabel" }, t("statsProtected")),
              h("strong", { className: "dshsb-statValue" }, String(data.stats.protectedSessions)),
              h("span", { className: "dshsb-statSub" }, t("statsProtectedSub")),
            ),
            h(
              "div",
              { className: "dshsb-stat", "data-dshsb-stat": "storage" },
              h("span", { className: "dshsb-statLabel" }, t("statsStorage")),
              h("strong", { className: "dshsb-statValue" }, formatBytes(data.stats.totalBytes)),
              h(
                "span",
                { className: "dshsb-statSub" },
                t(String(data.settings && data.settings.gitRemote || "").trim().length > 0
                  ? "statsStorageSubGit"
                  : "statsStorageSub"),
              ),
            ),
          ),
          h(
            "section",
            { className: "dshsb-actionCard", "aria-labelledby": "dshsb-action-title" },
            h(
              "div",
              { className: "dshsb-actionMain" },
              h("div", { className: "dshsb-actionIcon" }, h(ArchiveGlyph, { size: 20 })),
              h(
                "div",
                { className: "dshsb-actionText" },
                h("h2", { className: "dshsb-actionTitle", id: "dshsb-action-title" }, t("backupNowTitle")),
                h("p", { className: "dshsb-actionDesc" }, t("backupNowDesc")),
              ),
            ),
            h(
              "div",
              { className: "dshsb-actionSide" },
              h("input", {
                type: "text",
                className: "dshsb-noteInput",
                value: note,
                maxLength: 160,
                placeholder: t("notePlaceholder"),
                "aria-label": t("noteAria"),
                disabled: busy !== null,
                onChange: (event) => setNote(event.target.value),
                onKeyDown: (event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleCreate();
                  }
                },
              }),
              h(
                "button",
                {
                  type: "button",
                  className: "dshsb-btn dshsb-btnPrimary",
                  "data-action": "backup-all",
                  disabled: busy !== null,
                  onClick: () => { void handleCreate(); },
                },
                creating
                  ? h(React.Fragment, null, h("span", { className: "dshsb-spinner", "aria-hidden": "true" }), t("backingUp"))
                  : t("backupAll"),
              ),
              creating ? ProgressBar(t("progressBackup")) : null,
            ),
          ),
          renderSettings(),
          renderGit(),
          h(
            "section",
            { className: "dshsb-snapshots", "aria-labelledby": "dshsb-snapshots-title" },
            h(
              "div",
              { className: "dshsb-sectionHead" },
              h(
                "div",
                { className: "dshsb-sectionTitleWrap" },
                h("h2", { className: "dshsb-sectionTitle", id: "dshsb-snapshots-title", ref: snapshotsTitleRef, tabIndex: -1 }, t("snapshotsTitle")),
                h("span", { className: "dshsb-count" }, tr(t("snapshotsCount"), { n: snapshots.length })),
              ),
              h("input", {
                type: "search",
                className: "dshsb-search",
                value: query,
                placeholder: t("searchPlaceholder"),
                "aria-label": t("searchAria"),
                onChange: (event) => setQuery(event.target.value),
              }),
            ),
            h(
              "div",
              { className: "dshsb-list", style: { marginTop: "10px" } },
              snapshots.length === 0
                ? h(
                  "div",
                  { className: "dshsb-empty", "data-dshsb-empty": "none" },
                  h("div", { className: "dshsb-emptyIcon" }, h(ArchiveGlyph, { size: 22 })),
                  h("h3", { className: "dshsb-emptyTitle" }, t("noSnapshotsTitle")),
                  h("p", { className: "dshsb-emptyDesc" }, t("noSnapshotsHint")),
                )
                : filtered.length === 0
                  ? h(
                    "div",
                    { className: "dshsb-empty", "data-dshsb-empty": "search" },
                    h("h3", { className: "dshsb-emptyTitle" }, t("noMatchesTitle")),
                    h("p", { className: "dshsb-emptyDesc" }, t("noMatchesHint")),
                    h(
                      "button",
                      { type: "button", className: "dshsb-btn dshsb-btnSmall", onClick: () => setQuery("") },
                      t("clearSearch"),
                    ),
                  )
                  : filtered.map((snapshot) => renderSnapshotCard(snapshot, now)),
            ),
          ),
          h(
            "p",
            { className: "dshsb-foot" },
            t("footerIntro"),
            h("code", null, data.backupDir),
            " " + t("footerNote"),
          ),
        );
      };

      return h(
        "div",
        {
          className: "dshsb-root",
          "data-dshsb-root": "",
          "aria-busy": busy !== null ? "true" : "false",
        },
        renderContent(),
        renderModal(),
      );
    }

    function mountStyle() {
      if (typeof document === "undefined") return null;
      const selector = "style[data-plugin-css=" + JSON.stringify(STYLE_ID) + "]";
      if (document.querySelector(selector) !== null) return null;
      const tag = document.createElement("style");
      tag.dataset.plugin = "dsh-session-backup";
      tag.dataset.pluginCss = STYLE_ID;
      tag.textContent = CSS;
      document.head.appendChild(tag);
      return tag;
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS);
      const style = mountStyle();
      ctx.effect(() => ctx.locale.register(NS, STRINGS), "session-backup: dictionaries");
      ctx.slots.inject("plugins.tab", () => ctx.slots.register({
        name: "plugins.tab",
        id: "session-backup",
        order: 50,
        label: () => t("tabLabel"),
        locale: NS,
      }, SessionBackupView));
      ctx.effect(() => () => {
        if (style !== null && style.parentNode) style.parentNode.removeChild(style);
      }, "session-backup: cleanup");
    }

    const inject = ["slots", "locale"];
    return { apply, inject };
  },
});
