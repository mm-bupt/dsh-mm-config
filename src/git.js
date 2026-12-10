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
const net = require('node:net')
const dnsLookup = require('node:dns').promises.lookup
const https = require('node:https')
const http = require('node:http')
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

/**
 * TCP 连通性预检 + 给 git 固定可达地址。git(libcurl) 没有连接超时，黑洞网络下 fetch 会一直挂到系统 SYN 重试
 * 结束（Linux 默认约 2 分钟）。国内网络对 github.com 常按 IP 丢包，而 DNS 轮转出的地址有的通有的不通——
 * 所以：把解析出的全部地址逐个试连（最多 3 个，每个 4 秒），探通的那个用 http.curloptResolve 固定给随后的
 * git 命令（否则 git 自己再解析一次可能又选到坏 IP）。结果缓存：成功 60 秒，失败只 10 秒（别让一次坏运气
 * 把之后一分钟内的操作全拦下）。
 */
const NET_PROBE_ATTEMPTS = 3
const NET_PROBE_TIMEOUT_MS = 4000
const NET_PROBE_POSITIVE_TTL_MS = 60000
const NET_PROBE_NEGATIVE_TTL_MS = 10000
const netProbeCache = new Map() // host:port → { address|null, at }
/** 预检探通的地址：{ key: 'host:port', address }；gitExec 以 http.curloptResolve 固定使用（仅影响 http(s) 传输）。 */
let netPin = null

function netTargetOf(url) {
  try {
    const u = new URL(String(url || '').trim())
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return { host: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) || (u.protocol === 'https:' ? 443 : 80), secure: u.protocol === 'https:' }
  } catch { return null }
}

function tcpConnect(address, port, timeoutMs) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: address, port })
    let done = false
    const finish = (ok) => { if (done) return; done = true; socket.destroy(); resolve(ok) }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

/**
 * 对指定地址发一次真实 HTTP(S) 请求（SNI / Host 用主机名）：收到任意 HTTP 响应才算通——TCP 通但数据被丢的
 * 地址要排除。这里不校验证书（只为判断数据通路；真正的证书校验由随后的 git 自己做）。
 */
function httpProbe(address, target, timeoutMs) {
  return new Promise((resolve) => {
    let done = false
    const finish = (ok) => { if (done) return; done = true; try { req.destroy() } catch { /* ignore */ } resolve(ok) }
    const req = (target.secure ? https : http).request({
      host: address, port: target.port, servername: target.secure ? target.host : undefined, rejectUnauthorized: false,
      method: 'HEAD', path: '/', agent: false, timeout: timeoutMs,
      headers: { host: `${target.host}:${target.port}`, 'user-agent': 'dsh-mm-config' },
    }, (res) => { res.resume(); finish(true) })
    req.on('timeout', () => finish(false))
    req.on('error', () => finish(false))
    req.end()
  })
}

/** 解析出的全部地址逐个试：先 TCP 再真实 HTTP(S)；返回第一个可用地址，都不通返回 null。 */
async function probeHost(host, port, secure) {
  let addrs = []
  try { addrs = (await dnsLookup(host, { all: true })).map((a) => a.address) } catch { addrs = [] }
  if (addrs.length === 0) addrs = [host]
  const target = { host, port, secure }
  for (const address of [...new Set(addrs)].slice(0, NET_PROBE_ATTEMPTS)) {
    if (!(await tcpConnect(address, port, NET_PROBE_TIMEOUT_MS))) continue
    if (await httpProbe(address, target, NET_PROBE_TIMEOUT_MS)) return address
  }
  return null
}

/** 作废某远端的预检缓存（git 传输阶段卡死后让下一次预检重新找可用地址）。 */
function invalidateNetProbe(url) {
  const target = netTargetOf(url)
  if (target) netProbeCache.delete(`${target.host}:${target.port}`)
  netPin = null
}

/**
 * 远端可达性预检（仅 http(s) 远端；file:// 跳过），并为随后的 git 命令固定探通的地址。
 * @throws {Error} 所有候选地址都连不上时抛出 code=REMOTE_UNREACHABLE、status=502 的错误（附可操作的提示）。
 */
/** git 是否会走代理（环境变量或 git 配置的 http.proxy）：走代理时连通性由代理负责，预检与固定地址都没有意义。 */
let gitProxyCache = { at: 0, url: '', value: false }
async function gitUsesProxy(url) {
  const env = process.env
  if (env.https_proxy || env.HTTPS_PROXY || env.all_proxy || env.ALL_PROXY || env.http_proxy || env.HTTP_PROXY) return true
  if (Date.now() - gitProxyCache.at < NET_PROBE_POSITIVE_TTL_MS && gitProxyCache.url === url) return gitProxyCache.value
  let value = false
  try { value = !!(await new Promise((resolve) => {
    execFile('git', ['config', '--get-urlmatch', 'http.proxy', url], { timeout: 5000 }, (e, out) => resolve(e ? '' : String(out).trim()))
  })) } catch { value = false }
  gitProxyCache = { at: Date.now(), url, value }
  return value
}

async function assertRemoteReachable(url) {
  netPin = null
  if (await gitUsesProxy(url)) return // 走代理：连通性由代理负责，不直连预检也不固定地址
  const target = netTargetOf(url)
  if (!target) return
  const key = `${target.host}:${target.port}`
  const cached = netProbeCache.get(key)
  let address = null
  if (cached && Date.now() - cached.at < (cached.address ? NET_PROBE_POSITIVE_TTL_MS : NET_PROBE_NEGATIVE_TTL_MS)) {
    address = cached.address
  } else {
    address = await probeHost(target.host, target.port, target.secure)
    netProbeCache.set(key, { address, at: Date.now() })
  }
  if (address) { netPin = { key, address }; return }
  const err = new Error(
    `无法连接 ${key}（已尝试 ${NET_PROBE_ATTEMPTS} 个地址）。git 同步直连该地址，与仓库列表用的 API 不是同一个地址；`
    + '请检查网络，或为 git 配置代理后重试，例如：git config --global http.proxy http://127.0.0.1:<端口>',
  )
  err.status = 502
  err.code = 'REMOTE_UNREACHABLE'
  throw err
}

/** gitExec 用：预检探通的地址 → `-c http.curloptResolve=host:port:addr`。 */
function netPinArgs() {
  if (!netPin) return []
  const address = netPin.address.includes(':') ? `[${netPin.address}]` : netPin.address
  return ['-c', `http.curloptResolve=${netPin.key}:${address}`]
}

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
 */
function gitExec(binary, args, cwd, authEnv, timeoutMs) {
  return new Promise((fulfil, reject) => {
    // -c 选项只对 git 有意义（测试与非 git 可执行文件不追加）
    const isGit = /(^|[\\/])git(\.exe)?$/i.test(String(binary))
    const argv = isGit ? [...NET_TUNING_ARGS, ...netPinArgs(), ...(authEnv ? ['-c', 'credential.helper='] : []), ...args] : args
    const opts = {
      cwd,
      timeout: timeoutMs || 10 * 60 * 1000,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, ...(msysPathConvEnv() || {}), ...(authEnv || {}) },
    }
    execFile(binary, argv, opts, (error, stdout, stderr) => {
      if (error) {
        const tail = String(stderr || error.message || '').split(/\r?\n/).filter(Boolean).slice(-3).join(' ')
        if (error.killed || error.signal) {
          // execFile 超时中止（libcurl 连接阶段没有超时，黑洞网络下会一直等到这里）：归类为网络故障，上层换地址重试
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

/** 提交并推送；返回 { pushed, noChanges, commit } 。推不动时先合再推一次。 */
async function commitAndPush({ binary, dir, branch, authEnv, message }) {
  await gitExec(binary, ['add', '-A'], dir)
  const status = await gitExec(binary, ['status', '--porcelain'], dir)
  if (!status.trim()) return { pushed: false, noChanges: true }
  await gitExec(binary, [...IDENTITY, 'commit', '-m', message], dir)
  const commit = (await gitExec(binary, ['rev-parse', '--short', 'HEAD'], dir)).trim()
  try {
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
  } catch (first) {
    // 非快进（别的机器推过）：合并（-X ours，本机优先；实例目录互不相交，正常无冲突）再推
    await gitExec(binary, [...IDENTITY, 'pull', '--no-edit', '--no-rebase', '-X', 'ours', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
    await gitExec(binary, ['push', '-u', 'origin', branch], dir, authEnv, PUSH_TIMEOUT_MS)
  }
  return { pushed: true, commit }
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
 * 基于源分支创建新分支并推送（用于新建场景：默认继承当前场景的配置）。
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

module.exports = {
  ASKPASS_SH,
  askpassPath,
  writeAskpass,
  msysPathConvEnv,
  gitExec,
  gitAvailable,
  assertRemoteReachable,
  invalidateNetProbe,
  netTargetOf,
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
  commitAndPush,
  fetchAndReset,
  configRoot,
  readConfigFiles,
  testRemote,
  remoteBranches,
  createBranchFrom,
}
