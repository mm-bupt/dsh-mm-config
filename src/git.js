/**
 * dsh-mm-config — git 镜像仓库（克隆 / 提交推送 / 拉取回写）。
 *
 * 纪律（沿用 dsh-mm-sync 的实证结论）：
 *  - token 不进 argv（ps 全机可见）、不落 .git/config；远端命令经
 *    GIT_ASKPASS 环境变量注入（askpass 脚本从 DSH_MMC_TOKEN / DSH_MMC_USER 读）。
 *  - Windows 下给 git 子进程注入 MSYS_NO_PATHCONV=1 / MSYS2_ARG_CONV_EXCL='*'
 *    （仅子进程，不写全局环境）。
 *  - 仓库布局：分支的 config/ 目录就是这份配置本身（config/<相对 .dsh 路径> +
 *    config/manifest.json），多台设备同步同一份；仓库里的其它内容不受影响。
 *  - 分支校验与列举规则见 branch.js；本模块只做通用 git 操作。
 */

'use strict'

const fsSync = require('node:fs')
const fsP = require('node:fs/promises')
const { execFile } = require('node:child_process')
const { join, resolve, sep } = require('node:path')
const { dshHome, dataDir, sha1 } = require('./files.js')

/**
 * 远端网络命令（fetch / push / pull / clone）的超时。配置仓库很小，正常几秒内完成；黑洞网络下
 * libcurl 没有连接超时，fetch 会一直挂到系统 SYN 重试结束（Linux 默认约 2 分钟）——靠这个兜底。
 */
const NET_TIMEOUT_MS = 45 * 1000
const PUSH_TIMEOUT_MS = 120 * 1000
const CLONE_TIMEOUT_MS = 180 * 1000
/** 传输停滞判定：连续 20 秒速率低于 1 KB/s 视为卡死（对 KB 级的配置仓库不会误判）。 */
const NET_TUNING_ARGS = ['-c', 'http.lowSpeedLimit=1000', '-c', 'http.lowSpeedTime=20']

const ASKPASS_SH = [
  '#!/bin/sh',
  '# dsh-mm-config askpass: username prompt → $DSH_MMC_USER (provider-specific,',
  '# default oauth2; GitHub wants x-access-token), anything else → the token',
  'case "$1" in',
  '  Username*) echo "${DSH_MMC_USER:-oauth2}" ;;',
  '  *) echo "$DSH_MMC_TOKEN" ;;',
  'esac',
].join('\n') + '\n'

function askpassPath() { return join(dataDir(), '.askpass.sh') }

async function writeAskpass() {
  const p = askpassPath()
  await fsP.mkdir(dataDir(), { recursive: true })
  const tmp = p + '.tmp-' + process.pid
  await fsP.writeFile(tmp, ASKPASS_SH, { mode: 0o700 })
  await fsP.rename(tmp, p).catch(async () => { await fsP.writeFile(p, ASKPASS_SH, { mode: 0o700 }) })
  await fsP.chmod(p, 0o755).catch(() => {})
  return p
}

/** Windows: 仅注入 git 子进程，绝不写全局环境（git-for-windows#685 / build-extra#376）。 */
function msysPathConvEnv() {
  if (process.platform !== 'win32') return undefined
  return { MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' }
}

/**
 * 执行 git。命令行前面统一追加 HTTP 停滞判定（见 NET_TUNING_ARGS）；authEnv 由本插件托管令牌时再追加
 * `-c credential.helper=` 清空 helper 列表：git 取凭据时 helper 优先于 GIT_ASKPASS，否则宿主凭据库（osxkeychain / manager / store）里
 * 之前存下的旧令牌会被优先用上，续期形同虚设；清空后本次令牌也不会被写进用户的凭据库。
 * extraEnv：仅本次子进程追加的环境变量（如导出目录树用的 GIT_INDEX_FILE），不写全局环境。
 */
function gitExec(binary, args, cwd, authEnv, timeoutMs, extraEnv) {
  return new Promise((fulfil, reject) => {
    // -c 选项只对 git 有意义（测试与非 git 可执行文件不追加）
    const isGit = /(^|[\\/])git(\.exe)?$/i.test(String(binary))
    const argv = isGit ? [...NET_TUNING_ARGS, ...(authEnv ? ['-c', 'credential.helper='] : []), ...args] : args
    const opts = {
      cwd,
      timeout: timeoutMs || 10 * 60 * 1000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, ...(msysPathConvEnv() || {}), ...(authEnv || {}), ...(extraEnv || {}) },
    }
    execFile(binary, argv, opts, (error, stdout, stderr) => {
      if (error) {
        const tail = String(stderr || error.message || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ')
        if (error.killed || error.signal) {
          // execFile 超时中止（libcurl 连接阶段没有超时，黑洞网络下会一直等到这里）：归类为网络故障，上层明确报错
          const err = new Error(`git ${args[0]}: 超时中止（${Math.round((timeoutMs || 10 * 60 * 1000) / 1000)} 秒内未完成）`)
          err.code = 'GIT_TIMEOUT'
          reject(err)
          return
        }
        reject(new Error(`git ${args[0]}: ${tail || error.message}`))
        return
      }
      fulfil(String(stdout))
    })
  })
}

let gitProbeCache = null
async function gitAvailable(binary, ttlMs = 60000) {
  const now = Date.now()
  if (gitProbeCache && gitProbeCache.binary === binary && now - gitProbeCache.at < ttlMs) return gitProbeCache.ok
  let ok = false
  try { ok = /git version/.test(await gitExec(binary || 'git', ['--version'], undefined, undefined, 15000)) } catch { ok = false }
  gitProbeCache = { binary, ok, at: Date.now() }
  return ok
}

/** 远端命令的鉴权 env；无 token 时返回 undefined（公开/本地远端）。 */
function authEnvFor(token, username) {
  if (!token) return undefined
  return {
    GIT_ASKPASS: askpassPath(),
    DSH_MMC_TOKEN: String(token),
    DSH_MMC_USER: username || 'oauth2',
    GIT_TERMINAL_PROMPT: '0',
  }
}

/** HTTPS token 用户名：GitHub 必须 x-access-token，其余 oauth2。 */
function gitUsernameForUrl(url) {
  return /(^|\.)github\.com/i.test(hostOf(url)) ? 'x-access-token' : 'oauth2'
}

function hostOf(url) {
  const raw = String(url || '').trim()
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : raw.replace(/^git@([^:]+):/, 'https://$1/'))
    return u.hostname.toLowerCase()
  } catch { return '' }
}

/** 解析仓库 URL → { kind, host, owner, repo }；kind: github | gitee | generic。 */
function parseRepoUrl(url) {
  const raw = String(url || '').trim()
  if (!raw) return null
  const host = hostOf(raw)
  let pathname = ''
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : raw.replace(/^git@([^:]+):/, 'https://$1/'))
    pathname = u.pathname
  } catch { return null }
  const m = pathname.match(/^\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/)
  if (!m) return null
  const kind = /(^|\.)github\.com$/.test(host) ? 'github' : /(^|\.)gitee\.com$/.test(host) ? 'gitee' : 'generic'
  return { kind, host, owner: m[1], repo: m[2] }
}

function githubHttpsCloneUrl(fullName) {
  return `https://github.com/${fullName}.git`
}

/** 托管方（github | gitee）仓库的 HTTPS 克隆地址。 */
function providerCloneUrl(provider, fullName) {
  return provider === 'gitee' ? `https://gitee.com/${fullName}.git` : githubHttpsCloneUrl(fullName)
}

// ── 仓库操作 ───────────────────────────────────────────────────────────────

const IDENTITY = ['-c', 'user.name=dsh-mm-config', '-c', 'user.email=dsh-mm-config@localhost']

async function isGitRepo(binary, dir) {
  try { await gitExec(binary, ['rev-parse', '--is-inside-work-tree'], dir); return true } catch { return false }
}

/**
 * 确保镜像仓库可用：不存在则 clone；存在则校正 origin 并 fetch + 对齐到远端分支。
 * 远端分支不存在（新空仓）时本地新建分支。
 */
async function ensureRepo({ binary, dir, url, branch, authEnv }) {
  await fsP.mkdir(join(dir, '..'), { recursive: true })
  if (!(await isGitRepo(binary, dir))) {
    await fsP.rm(dir, { recursive: true, force: true }).catch(() => {})
    try {
      await gitExec(binary, ['clone', '--branch', branch, '--single-branch', url, dir], undefined, authEnv, CLONE_TIMEOUT_MS)
    } catch (e) {
      // 空仓库没有分支：退化为普通 clone（git 对空仓 clone 仅告警）
      if (/Remote branch .* not found|couldn't find remote ref/i.test(String(e && e.message))) {
        await gitExec(binary, ['clone', url, dir], undefined, authEnv, CLONE_TIMEOUT_MS)
        await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch], dir)
      } else throw e
    }
    return { cloned: true }
  }
  await gitExec(binary, ['remote', 'set-url', 'origin', url], dir)
  let fetched = true
  try {
    await gitExec(binary, ['fetch', 'origin', branch], dir, authEnv, NET_TIMEOUT_MS)
  } catch (e) {
    // 只有「远端还没有该分支」（空仓库首次）才能继续；认证 / 网络错误直接抛出，别让上层再等一轮 fetch
    if (!/couldn't find remote ref|Remote branch .* not found/i.test(String(e && e.message || e))) throw e
    fetched = false
  }
  if (fetched) {
    await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch, `origin/${branch}`], dir)
  } else {
    // 远端还没有该分支（空仓首次）
    await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch], dir)
  }
  return { cloned: false, fetched }
}

/**
 * 提交当前工作树里的改动；无改动时返回 noChanges。不推送。
 * dates：可选的 ISO 时间，同时作为作者 / 提交者时间——内容、说明、父提交、时间都相同时得到的是同一个提交
 * （智能合并用它保证「同步」推上去的就是「应用」时让用户看过的那个提交）。
 */
async function commitChanges({ binary, dir, branch, message, dates }) {
  await gitExec(binary, ['add', '-A'], dir)
  const status = await gitExec(binary, ['status', '--porcelain'], dir)
  if (!status.trim()) return { committed: false, noChanges: true }
  const env = dates ? { GIT_AUTHOR_DATE: dates, GIT_COMMITTER_DATE: dates } : undefined
  await gitExec(binary, [...IDENTITY, 'commit', '-m', message], dir, undefined, undefined, env)
  const commit = (await gitExec(binary, ['rev-parse', '--short', 'HEAD'], dir)).trim()
  return { committed: true, noChanges: false, commit }
}

/** 推送当前分支；非快进（别的机器推过）时先合并（-X ours，本机优先；实例目录互不相交，正常无冲突）再推。 */
async function pushBranch({ binary, dir, branch, authEnv }) {
  try {
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
  } catch (first) {
    await gitExec(binary, [...IDENTITY, 'pull', '--no-edit', '--no-rebase', '-X', 'ours', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
  }
  return { pushed: true }
}

/** 提交并推送；返回 { pushed, noChanges, commit } 。推不动时先合再推一次。 */
async function commitAndPush({ binary, dir, branch, authEnv, message }) {
  const c = await commitChanges({ binary, dir, branch, message })
  if (c.noChanges) return { pushed: false, noChanges: true }
  await pushBranch({ binary, dir, branch, authEnv })
  return { pushed: true, commit: c.commit }
}

/** 拉取并对齐镜像到远端分支（镜像目录是私有副本，reset --hard 安全）。 */
/**
 * 拉取并对齐镜像到远端分支（镜像目录是私有副本，reset --hard 安全）。skipFetch：紧随 ensureRepo（它刚 fetch 过当前分支）
 * 调用时跳过再一次网络往返，直接对齐到已更新的 origin/<branch>。
 */
async function fetchAndReset({ binary, dir, branch, authEnv, skipFetch = false }) {
  if (!skipFetch) {
    await gitExec(binary, ['fetch', 'origin', branch], dir, authEnv, NET_TIMEOUT_MS)
  } else if (!(await hasRef(binary, dir, `origin/${branch}`))) {
    // 远端还没有该分支：报成与 fetch 相同的文案，上层的「分支不存在」判定不必区分来源
    throw new Error(`git fetch: couldn't find remote ref refs/heads/${branch}`)
  }
  await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch, `origin/${branch}`], dir)
  await gitExec(binary, ['reset', '--hard', `origin/${branch}`], dir)
  await gitExec(binary, ['clean', '-fd'], dir)
}

/** 镜像仓库里同步配置的根目录：config/<相对 .dsh 路径> + config/manifest.json。 */
function configRoot(dir) { return join(dir, 'config') }

const MANIFEST_NAME = 'manifest.json'

/**
 * 读取镜像仓库 config/ 下的同步文件集 → [{path, abs, size, sha1, data?}]（从工作树读，不写本地）。
 * 排除 config/manifest.json；withData=false 时不读内容（只用于删除对比）。
 */
async function readConfigFiles(dir, { withData = true } = {}) {
  const root = configRoot(dir)
  const out = []
  const walk = async (abs, rel, depth) => {
    if (depth > 8) return
    let entries
    try { entries = await fsP.readdir(abs, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      const childAbs = join(abs, ent.name)
      const childRel = rel ? rel + '/' + ent.name : ent.name
      if (ent.isDirectory()) await walk(childAbs, childRel, depth + 1)
      else if (ent.isFile()) {
        if (!rel && ent.name === MANIFEST_NAME) continue
        if (!withData) {
          const st = await fsP.stat(childAbs).catch(() => null)
          if (st) out.push({ path: childRel, abs: childAbs, size: st.size })
          continue
        }
        const data = await fsP.readFile(childAbs)
        out.push({ path: childRel, abs: childAbs, data, size: data.length, sha1: sha1(data) })
      }
    }
  }
  await walk(root, '', 0)
  out.sort((a, b) => (a.path < b.path ? -1 : 1))
  return out
}

/** 测试远端连通性（ls-remote）。返回首个 ref 行数。 */
async function testRemote({ binary, url, authEnv }) {
  const out = await gitExec(binary, ['ls-remote', '--heads', url], undefined, authEnv, 60000)
  return out.split('\n').filter(Boolean).length
}

/** 列出远端全部分支名（ls-remote --heads；不需要本地镜像存在）。 */
async function remoteBranches({ binary, url, authEnv }) {
  const out = await gitExec(binary, ['ls-remote', '--heads', url], undefined, authEnv, 60000)
  const names = []
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^[0-9a-f]{40,}\s+refs\/heads\/(.+)$/)
    if (m && m[1]) names.push(m[1])
  }
  names.sort()
  return names
}

/** 某个 ref 是否存在（用于 skipFetch 时确认 origin/<branch> 已由上一次 fetch 带下来）。 */
async function hasRef(binary, dir, ref) {
  try { await gitExec(binary, ['rev-parse', '--verify', '--quiet', ref], dir, undefined, 15000); return true } catch { return false }
}

/** 本地镜像是否有提交（空仓库 clone 后 HEAD 无法解析）。 */
async function hasHead(binary, dir) {
  try { await gitExec(binary, ['rev-parse', '--verify', 'HEAD'], dir, undefined, 15000); return true } catch { return false }
}

/**
 * 基于源分支创建新分支并推送（用于新建分支：默认基于当前分支）。
 *  - 源分支远端存在：以 origin/<from> 为起点；否则以当前 HEAD 为起点（远端还没有该分支 / 空仓库）。
 *  - 空仓库（本地无提交）无法推送空分支，返回 empty:true，等首次 push 时自然创建。
 * @returns {{pushed: boolean, empty: boolean, fromRemote: boolean}}
 */
async function createBranchFrom({ binary, dir, from, to, authEnv }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(String(to || '')) || to.includes('..')) throw new Error(`分支名非法：${to}`)
  let fromRemote = true
  try {
    await gitExec(binary, ['fetch', 'origin', from], dir, authEnv, NET_TIMEOUT_MS)
  } catch (e) {
    // 只有「源分支远端还没有」才能退化为从本地 HEAD 起；认证 / 网络错误直接抛出
    if (!/couldn't find remote ref|Remote branch .* not found/i.test(String(e && e.message || e))) throw e
    fromRemote = false
  }
  if (fromRemote) await gitExec(binary, [...IDENTITY, 'checkout', '-B', to, `origin/${from}`], dir)
  else await gitExec(binary, [...IDENTITY, 'checkout', '-B', to], dir)
  if (!(await hasHead(binary, dir))) return { pushed: false, empty: true, fromRemote: false }
  try {
    await gitExec(binary, ['push', '-u', 'origin', to], dir, authEnv, PUSH_TIMEOUT_MS)
  } catch (e) {
    // 远端已存在同名分支（并发/别处已建）：不覆盖，直接报错交由上层处理
    throw new Error(`推送新分支失败：${e && e.message || e}`)
  }
  return { pushed: true, empty: false, fromRemote }
}

// ── 同步版本标签 ────────────────────────────────────────────────────────────
// 本机配置每次同步成功（本机 == 某个云端提交的 config/）都在该提交上打一个标签并推送：
//   dsh-mm-config/<分支 slug>/v<UTC 时间 YYYYMMDD-HHMMSS>      如 dsh-mm-config/main/v20261211-143920
// 标签是仓库全局的 ref（不属于某个分支），所以名字里带分支；时间戳保证多设备并发也不会撞名。
// 有了它就能用 git 直接查版本：git tag -l 'dsh-mm-config/main/*'、
// git diff dsh-mm-config/main/vA dsh-mm-config/main/vB、git describe --tags --match 'dsh-mm-config/main/*'。

const TAG_PREFIX = 'dsh-mm-config'

/** 分支名 → 标签名里可用的 slug（release/work → release-work；其余字符折成 -，不能以 . 开头 / 以 .lock 结尾）。 */
function tagSlugOf(branch) {
  return String(branch || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/\.lock$/i, 'lock')
    .slice(0, 80) || 'branch'
}

/** 某分支的标签命名空间：dsh-mm-config/<slug>。 */
function tagNamespace(branch) { return `${TAG_PREFIX}/${tagSlugOf(branch)}` }

/** 新标签名：命名空间 + v + UTC 时间戳（秒级）。 */
function newTagName(branch, at = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  const stamp = `${at.getUTCFullYear()}${p(at.getUTCMonth() + 1)}${p(at.getUTCDate())}-${p(at.getUTCHours())}${p(at.getUTCMinutes())}${p(at.getUTCSeconds())}`
  return `${tagNamespace(branch)}/v${stamp}`
}

/**
 * 远端上某分支命名空间下的同步标签 → [{ name, commit }]（按名字排序）。
 * 带注解的标签 ls-remote 会多给一行 `<ref>^{}`（标签指向的提交），以它为准；轻量标签用 ref 行的哈希。
 */
async function remoteTags({ binary, url, authEnv, branch }) {
  const ns = tagNamespace(branch)
  const out = await gitExec(binary, ['ls-remote', '--tags', url, `refs/tags/${ns}/*`], undefined, authEnv, 60000)
  const direct = new Map()
  const peeled = new Map()
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([0-9a-f]{40,})\s+refs\/tags\/(\S+?)(\^\{\})?$/)
    if (!m) continue
    if (m[3]) peeled.set(m[2], m[1])
    else direct.set(m[2], m[1])
  }
  return [...new Set([...direct.keys(), ...peeled.keys()])].sort().map((name) => ({ name, commit: peeled.get(name) || direct.get(name) }))
}

/** 本地镜像仓库里指向某个提交的同步标签名（某分支命名空间），按名字排序。 */
async function localTagsAt({ binary, dir, branch, commit }) {
  let out = ''
  try { out = await gitExec(binary, ['tag', '--list', `${tagNamespace(branch)}/*`, '--points-at', commit], dir, undefined, 30000) } catch { return [] }
  return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).sort()
}

/** 在 commit 上创建带注解的标签（git tag -n 可看到说明）。 */
async function createTag({ binary, dir, name, commit, message }) {
  await gitExec(binary, [...IDENTITY, 'tag', '-a', name, '-m', message, commit], dir)
}

/** 把一个标签推到远端。 */
async function pushTag({ binary, dir, name, authEnv }) {
  await gitExec(binary, ['push', 'origin', `refs/tags/${name}`], dir, authEnv, PUSH_TIMEOUT_MS)
}

async function deleteTag({ binary, dir, name }) {
  await gitExec(binary, ['tag', '-d', name], dir).catch(() => {})
}

// ── 历史导出（合并基准）────────────────────────────────────────────────────

/** ancestor 是否在 commit 的历史里（对象缺失 / 不是祖先都返回 false）。 */
async function isAncestor({ binary, dir, ancestor, commit }) {
  if (!/^[0-9a-f]{7,40}$/.test(String(ancestor || '')) || !/^[\w./-]+$/.test(String(commit || ''))) return false
  try { await gitExec(binary, ['merge-base', '--is-ancestor', ancestor, commit], dir, undefined, 30000); return true } catch { return false }
}

/**
 * 把某个 tree-ish（如 <commit>:config）里的全部文件导出到 destDir：不检出整个仓库、不碰镜像的工作区与当前索引——
 * 用仓库外的临时索引文件 read-tree，再 checkout-index --prefix 写出。indexFile 放在 destDir 之外，用完即删。
 * @returns 导出的文件数
 */
async function exportTree({ binary, dir, treeIsh, destDir, indexFile }) {
  await fsP.mkdir(destDir, { recursive: true })
  const env = { GIT_INDEX_FILE: indexFile }
  const prefix = resolve(destDir).replace(/\\/g, '/') + '/'
  try {
    await gitExec(binary, ['read-tree', treeIsh], dir, undefined, 60000, env)
    await gitExec(binary, ['checkout-index', '-a', '-f', `--prefix=${prefix}`], dir, undefined, 60000, env)
  } finally { await fsP.rm(indexFile, { force: true }).catch(() => {}) }
  return countFiles(destDir)
}

function countFiles(root) {
  let n = 0
  const walk = (abs, depth) => {
    if (depth > 8) return
    let entries
    try { entries = fsSync.readdirSync(abs, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      if (ent.isDirectory()) walk(join(abs, ent.name), depth + 1)
      else if (ent.isFile()) n++
    }
  }
  walk(root, 0)
  return n
}

module.exports = {
  ASKPASS_SH,
  askpassPath,
  writeAskpass,
  msysPathConvEnv,
  gitExec,
  gitAvailable,
  authEnvFor,
  gitUsernameForUrl,
  hostOf,
  parseRepoUrl,
  githubHttpsCloneUrl,
  providerCloneUrl,
  isGitRepo,
  hasRef,
  hasHead,
  ensureRepo,
  commitChanges,
  pushBranch,
  commitAndPush,
  fetchAndReset,
  configRoot,
  readConfigFiles,
  testRemote,
  remoteBranches,
  createBranchFrom,
  TAG_PREFIX,
  tagSlugOf,
  tagNamespace,
  newTagName,
  remoteTags,
  localTagsAt,
  createTag,
  pushTag,
  deleteTag,
  isAncestor,
  exportTree,
}
