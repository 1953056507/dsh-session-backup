import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (file) => readFileSync(join(root, file), 'utf8')
const failures = []
const check = (condition, message) => { if (!condition) failures.push(message) }

const pkg = JSON.parse(read('package.json'))
check(pkg.name === 'dsh-session-backup', 'package name must be dsh-session-backup')
check(pkg.type === 'module', 'package must be ESM')
check(pkg.main === 'index.js', 'main must point to index.js')
check(pkg.exports?.['.'] === './index.js', 'exports["."] mismatch')
check(pkg.exports?.['./client'] === './client.js', 'exports["./client"] mismatch')
check(pkg.exports?.['./package.json'] === './package.json', 'exports["./package.json"] missing')
check(pkg.exports?.['./icon'] === './icon.svg', 'exports["./icon"] missing')
check(pkg.exports?.['./locale/*.json'] === './locale/*.json', 'locale export missing')
check(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'missing dsh.bundle.patch')
check(pkg.dsh?.client?.platform === 'web', 'missing web client declaration')
check(Array.isArray(pkg.dsh?.client?.inject), 'missing client inject list')
check(typeof pkg.engines?.dsh === 'string' && pkg.engines.dsh.includes('0.4.0-rc.1'), 'DSH engine range must target 0.4.0-rc.1')
check(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0, 'runtime dependencies must stay empty')
for (const file of [
  'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'LICENSE',
  'NOTICE.md', 'README.md', 'README.en.md', 'CHANGELOG.md',
  'locale/zh.json', 'locale/en.json', 'lib/service.js', 'lib/api.js',
  'lib/tools.js', 'lib/attachments.js', 'lib/util.js', 'lib/config.js', 'lib/git.js',
  'tests/service.test.js',
]) {
  check(existsSync(join(root, file)), `missing file: ${file}`)
}
for (const entry of pkg.files ?? []) {
  if (entry.includes('*')) continue
  check(existsSync(join(root, entry)), `package files entry missing: ${entry}`)
}
check(pkg.files?.includes('lib'), 'files must include lib')
check(pkg.files?.includes('locale'), 'files must include locale')
check((read('icon.svg').length) <= 256 * 1024, 'icon exceeds 256 KiB')

const patch = read('cordis.patch.yml')
check(patch.includes('id: session-backup') && patch.includes('name: dsh-session-backup'), 'cordis patch row mismatch')
for (const locale of ['zh', 'en']) {
  const meta = JSON.parse(read(`locale/${locale}.json`))
  check(typeof meta.meta?.title === 'string' && meta.meta.title.length > 0, `locale/${locale}.json lacks meta.title`)
  check(typeof meta.meta?.description === 'string' && meta.meta.description.length > 30, `locale/${locale}.json lacks a useful meta.description`)
}

const client = read('client.js')
check(client.includes('id: "dsh-session-backup"'), 'client loader id mismatch')
check(client.includes('id: "session-backup"'), 'plugins.tab id mismatch')
check(client.includes('locale: NS'), 'plugins.tab registration must pass locale namespace')
check(!client.includes('document.body.appendChild'), 'client must not append UI to document.body')
for (const [pattern, label] of [
  [/var\(--dsw-alias-[a-z0-9-]+/gu, 'theme token'],
]) {
  const matches = client.match(pattern) ?? []
  check(matches.length > 20, `client should style with ${label}s`)
}
// The CSS string must not contain literal colors; artwork lives in icon.svg.
const cssBlock = client.match(/const CSS = \[([\s\S]*?)\]\.join\("\\n"\);/u)
check(Boolean(cssBlock), 'could not locate CSS block in client.js')
if (cssBlock) {
  const cssText = cssBlock[1]
  check(!/#[0-9a-fA-F]{3,8}\b/u.test(cssText), 'CSS block must not contain literal hex colors')
  check(!/\brgba?\(/u.test(cssText), 'CSS block must not contain literal rgb/rgba colors')
  check(!/\bhsla?\(/u.test(cssText), 'CSS block must not contain literal hsl/hsla colors')
}

const stringsMatch = client.match(/const STRINGS = (\{[\s\S]*?\n    \});\n\n    const CSS/u)
check(Boolean(stringsMatch), 'could not locate STRINGS block in client.js')
if (stringsMatch) {
  let strings
  try {
    strings = Function(`"use strict"; return (${stringsMatch[1]})`)()
  } catch (error) {
    failures.push(`could not parse STRINGS: ${error.message}`)
    strings = null
  }
  if (strings) {
    const zhKeys = Object.keys(strings.zh ?? {}).sort()
    const enKeys = Object.keys(strings.en ?? {}).sort()
    check(zhKeys.length > 40, 'zh dictionary looks too small')
    check(JSON.stringify(zhKeys) === JSON.stringify(enKeys), 'zh and en dictionaries must have identical keys')
    const used = new Set()
    for (const match of client.matchAll(/\bt\("([A-Za-z0-9_]+)"\)/gu)) used.add(match[1])
    for (const match of client.matchAll(/\bdictString\("([A-Za-z0-9_]+)"\)/gu)) used.add(match[1])
    for (const key of used) {
      if (!(key in strings.zh)) failures.push(`client uses missing zh string key: ${key}`)
      if (!(key in strings.en)) failures.push(`client uses missing en string key: ${key}`)
    }
    for (const key of zhKeys) {
      if (!client.includes(`"${key}"`)) failures.push(`unused dictionary key: ${key}`)
    }
  }
}

for (const file of ['index.js', 'client.js', 'lib/service.js', 'lib/api.js', 'lib/tools.js', 'lib/attachments.js', 'lib/util.js', 'lib/config.js', 'lib/git.js']) {
  try {
    execFileSync(process.execPath, ['--check', join(root, file)], { stdio: 'pipe' })
  } catch (error) {
    failures.push(`syntax check failed for ${file}: ${error.stderr?.toString() ?? error.message}`)
  }
}

if (failures.length > 0) {
  console.error('Package checks failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}
console.log(`Package checks passed: ${pkg.name}@${pkg.version}, ${pkg.files.length} packed paths, ${usedKeyCount()} UI strings.`)

function usedKeyCount() {
  const match = client.match(/const STRINGS = (\{[\s\S]*?\n    \});\n\n    const CSS/u)
  if (!match) return 0
  try {
    return Object.keys(Function(`"use strict"; return (${match[1]})`)().zh).length
  } catch {
    return 0
  }
}
