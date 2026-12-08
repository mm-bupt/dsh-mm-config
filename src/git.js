/**
 * dsh-mm-config — git 镜像仓库（克隆 / 提交推送 / 拉取回写）。
 *
 * 纪律（沿用 dsh-mm-sync 的实证结论）：
 *  - token 不进 argv（ps 全机可见）、不落 .git/config；远端命令经
 *    GIT_ASKPASS 环境变量注入（askpass 脚本从 DSH_MMC_TOKEN / DSH_MMC_USER 读）。
 *  - Windows 下给 git 子进程注入 MSYS_NO_PATHCONV=1 / MSYS2_ARG_CONV_EXCL='*'
 *    （仅子进程，不写全局环境）。
 *  - 仓库布局：场景分支的 config/ 目录就是这份配置本身（config/<相对 .dsh 路径> +
 *    config/manifest.json），多台设备同步同一份；仓库里的其它内容不受影响。
 *  - 应用场景 ↔ 分支：默认场景 main ↔ main，其它场景 ↔ release/<场景名>
 *    （映射规则见 scenario.js；本模块只做通用 git 操作）。
 */

'use strict'

const fsSync = require('node:fs')
const fsP = require('node:fs/promises')
const { execFile } = require('node:child_process')
const { join, resolve, sep } = require('node:path')
const { dshHome, dataDir, sha1 } = require('./files.js')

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

function gitExec(binary, args, cwd, authEnv, timeoutMs) {
  return new Promise((fulfil, reject) => {
    const opts = {
      cwd,
      timeout: timeoutMs || 10 * 60 * 1000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, ...(msysPathConvEnv() || {}), ...(authEnv || {}) },
    }
    execFile(binary, args, opts, (error, stdout, stderr) => {
      if (error) {
        const tail = String(stderr || error.message || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ')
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

/** 解析仓库 URL → { kind, host, owner, repo }；kind: github | generic。 */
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
  const kind = /(^|\.)github\.com$/.test(host) ? 'github' : 'generic'
  return { kind, host, owner: m[1], repo: m[2] }
}

function githubHttpsCloneUrl(fullName) {
  return `https://github.com/${fullName}.git`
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
      await gitExec(binary, ['clone', '--branch', branch, '--single-branch', url, dir], undefined, authEnv)
    } catch (e) {
      // 空仓库没有分支：退化为普通 clone（git 对空仓 clone 仅告警）
      if (/Remote branch .* not found|couldn't find remote ref/i.test(String(e && e.message))) {
        await gitExec(binary, ['clone', url, dir], undefined, authEnv)
        await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch], dir)
      } else throw e
    }
    return { cloned: true }
  }
  await gitExec(binary, ['remote', 'set-url', 'origin', url], dir)
  let fetched = true
  try { await gitExec(binary, ['fetch', 'origin', branch], dir, authEnv) } catch { fetched = false }
  if (fetched) {
    await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch, `origin/${branch}`], dir)
  } else {
    // 远端还没有该分支（空仓首次）
    await gitExec(binary, [...IDENTITY, 'checkout', '-B', branch], dir)
  }
  return { cloned: false, fetched }
}

/** 提交并推送；返回 { pushed, noChanges, commit } 。推不动时先合再推一次。 */
async function commitAndPush({ binary, dir, branch, authEnv, message }) {
  await gitExec(binary, ['add', '-A'], dir)
  const status = await gitExec(binary, ['status', '--porcelain'], dir)
  if (!status.trim()) return { pushed: false, noChanges: true }
  await gitExec(binary, [...IDENTITY, 'commit', '-m', message], dir)
  const commit = (await gitExec(binary, ['rev-parse', '--short', 'HEAD'], dir)).trim()
  try {
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv)
  } catch (first) {
    // 非快进（别的机器推过）：合并（-X ours，本机优先；实例目录互不相交，正常无冲突）再推
    await gitExec(binary, [...IDENTITY, 'pull', '--no-edit', '--no-rebase', '-X', 'ours', 'origin', branch], dir, authEnv)
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv)
  }
  return { pushed: true, commit }
}

/** 拉取并对齐镜像到远端分支（镜像目录是私有副本，reset --hard 安全）。 */
async function fetchAndReset({ binary, dir, branch, authEnv }) {
  await gitExec(binary, ['fetch', 'origin', branch], dir, authEnv)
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

/** 本地镜像是否有提交（空仓库 clone 后 HEAD 无法解析）。 */
async function hasHead(binary, dir) {
  try { await gitExec(binary, ['rev-parse', '--verify', 'HEAD'], dir, undefined, 15000); return true } catch { return false }
}

/**
 * 基于源分支创建新分支并推送（用于新建场景：默认继承当前场景的配置）。
 *  - 源分支远端存在：以 origin/<from> 为起点；否则以当前 HEAD 为起点（远端还没有该分支 / 空仓库）。
 *  - 空仓库（本地无提交）无法推送空分支，返回 empty:true，等首次 push 时自然创建。
 * @returns {{pushed: boolean, empty: boolean, fromRemote: boolean}}
 */
async function createBranchFrom({ binary, dir, from, to, authEnv }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(String(to || '')) || to.includes('..')) throw new Error(`分支名非法：${to}`)
  let fromRemote = true
  try { await gitExec(binary, ['fetch', 'origin', from], dir, authEnv) } catch { fromRemote = false }
  if (fromRemote) await gitExec(binary, [...IDENTITY, 'checkout', '-B', to, `origin/${from}`], dir)
  else await gitExec(binary, [...IDENTITY, 'checkout', '-B', to], dir)
  if (!(await hasHead(binary, dir))) return { pushed: false, empty: true, fromRemote: false }
  try {
    await gitExec(binary, ['push', '-u', 'origin', to], dir, authEnv)
  } catch (e) {
    // 远端已存在同名分支（并发/别处已建）：不覆盖，直接报错交由上层处理
    throw new Error(`推送新分支失败：${e && e.message || e}`)
  }
  return { pushed: true, empty: false, fromRemote }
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
  isGitRepo,
  hasHead,
  ensureRepo,
  commitAndPush,
  fetchAndReset,
  configRoot,
  readConfigFiles,
  testRemote,
  remoteBranches,
  createBranchFrom,
}
