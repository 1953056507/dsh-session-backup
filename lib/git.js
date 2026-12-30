import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { BackupError, ensureDir, errorMessage, pathExists, sanitizeMessage } from './util.js'

const GIT_TIMEOUT_MS = 120_000
const MAX_GIT_OUTPUT = 16 * 1024 * 1024

/**
 * Accept an HTTPS/SSH Git remote or a local absolute/bare path. Credentials
 * must never be embedded in the URL: the local Git credential helper owns
 * them, so the plugin never stores a token in its profile configuration.
 */
export function normalizeGitRemote(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw new BackupError('Git 仓库地址必须是文本。', 'INVALID_GIT_REMOTE', 400)
  }
  const remote = value.trim()
  if (remote.length === 0) return ''
  if (remote.length > 500 || /[\u0000-\u0020\u007f]/u.test(remote) || remote.startsWith('-')) {
    throw new BackupError('Git 仓库地址格式无效，不能包含空白、控制字符或以“-”开头。', 'INVALID_GIT_REMOTE', 400)
  }
  if (isAbsolute(remote) || /^file:\/\//iu.test(remote)) return remote
  if (/^https:\/\//iu.test(remote) || /^ssh:\/\//iu.test(remote)) {
    let parsed
    try {
      parsed = new URL(remote)
    } catch {
      throw new BackupError('Git 仓库地址不是有效的 URL。', 'INVALID_GIT_REMOTE', 400)
    }
    if (parsed.username || parsed.password) {
      throw new BackupError('Git 仓库地址不能内嵌用户名或令牌，请交给本机 Git 凭据助手管理。', 'INVALID_GIT_REMOTE', 400)
    }
    return remote
  }
  if (/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[^\s]+$/u.test(remote)) return remote
  throw new BackupError('Git 仓库地址格式不支持；请使用 https://、ssh://、git@host:repo 或本机绝对路径，且不要内嵌令牌。', 'INVALID_GIT_REMOTE', 400)
}

export function normalizeGitBranch(value) {
  if (typeof value !== 'string') {
    throw new BackupError('Git 分支名称必须是文本。', 'INVALID_GIT_BRANCH', 400)
  }
  const branch = value.trim()
  const invalid = branch.length === 0
    || branch.length > 120
    || branch.startsWith('-')
    || branch.startsWith('.')
    || branch.startsWith('/')
    || branch.endsWith('/')
    || branch.endsWith('.')
    || branch.endsWith('.lock')
    || branch.includes('..')
    || branch.includes('//')
    || !/^[A-Za-z0-9._/-]+$/u.test(branch)
    || branch.split('/').some((part) => part.length === 0 || part.startsWith('.') || part.endsWith('.lock'))
  if (invalid) {
    throw new BackupError('Git 分支名称无效。', 'INVALID_GIT_BRANCH', 400)
  }
  return branch
}

function gitWorkDir(cacheRoot, remote, branch) {
  const hash = createHash('sha256').update(`${remote}\n${branch}`).digest('hex').slice(0, 16)
  return join(cacheRoot, hash)
}

/**
 * Run one Git command without a shell, with prompts disabled so a missing
 * credential fails fast instead of hanging a Host request.
 */
export function runGit(args, { cwd, timeoutMs = GIT_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    execFile('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: MAX_GIT_OUTPUT,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
      },
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || stdout || errorMessage(error)).trim()
        reject(new BackupError(`Git 命令失败：${sanitizeMessage(detail, errorMessage(error))}`, 'GIT_COMMAND_FAILED', 502, error))
        return
      }
      resolve(String(stdout))
    })
  })
}

async function remoteBranchExists(dir, remote, branch) {
  const out = await runGit(['ls-remote', '--heads', remote, `refs/heads/${branch}`], { cwd: dir })
  return out.trim().length > 0
}

/**
 * Prepare a derived cache checkout for one remote/branch pair. The cache is
 * disposable: it is reset to the remote branch before every mirror operation.
 * A missing remote branch starts from a clean empty repository and is created
 * by the first push.
 */
export async function prepareGitWorkdir({ cacheRoot, remote, branch }) {
  const dir = gitWorkDir(cacheRoot, remote, branch)
  await ensureDir(dir)
  const hasRemoteBranch = await remoteBranchExists(dir, remote, branch)
  const repoExists = await pathExists(join(dir, '.git'))

  if (!hasRemoteBranch) {
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    await runGit(['init', '-q', '-b', branch], { cwd: dir })
    await runGit(['remote', 'add', 'origin', remote], { cwd: dir })
    return { dir, hadRemoteBranch: false }
  }

  if (!repoExists) {
    await runGit(['init', '-q', '-b', branch], { cwd: dir })
    await runGit(['remote', 'add', 'origin', remote], { cwd: dir })
  } else {
    let currentRemote = ''
    try {
      currentRemote = (await runGit(['remote', 'get-url', 'origin'], { cwd: dir })).trim()
    } catch { /* the origin is restored below */ }
    if (currentRemote !== remote) {
      if (currentRemote.length === 0) await runGit(['remote', 'add', 'origin', remote], { cwd: dir })
      else await runGit(['remote', 'set-url', 'origin', remote], { cwd: dir })
    }
  }

  await runGit(['fetch', '-q', '--prune', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd: dir })
  await runGit(['checkout', '-q', '-B', branch, `origin/${branch}`], { cwd: dir })
  await runGit(['reset', '-q', '--hard', `origin/${branch}`], { cwd: dir })
  await runGit(['clean', '-q', '-fdx'], { cwd: dir })
  return { dir, hadRemoteBranch: true }
}
