/**
 * dsh-mm-config — Host 插件主入口。
 *
 * 能力：
 *  - 云同步：
 *      · GitHub：基于插件内置的、已申请的 OAuth App 做 Device Flow 登录（无需 Client Secret），
 *        登录后由引导配置选择仓库（默认 dsh-mm-config-repo，不存在可一键创建，默认私有）
 *        与分支（默认 main，直接读写仓库的真实 Git 分支），之后可随时切换或新建。
 *        切换分支前，若本地配置尚未同步，必须先「同步」或「放弃」本地配置。
 *      · 仓库布局：分支的 config/ 目录就是这份配置本身，多台设备同步同一份；
 *        没有「云端实例」概念。
 *      · 普通 Git 仓库（URL + token）：自建/未知托管方的通用接入。
 *      · 回写本机（恢复 / 切换分支 / 合并同步）前自动拍安全快照（滚动保留）。
 *
 * 形态（与 dsh-mm-sync 同源、经真机验证的约定）：
 *  - CJS 插件：module.exports = { name, inject, Config, apply }
 *  - 设置：模块顶层导出 volatile Config（宿主自动生成设置文档），写走
 *    ctx.settings.update()（持久化进 profile patch）；自持 settings.json 兜底
 *    （宿主写回失败时保存仍跨重启生效），墓碑机制处理显式清除。
 *  - HTTP API：ctx.webServer.register({ kind:'prefix', path:'/dsh-mm-config/api', auth:'required' })，
 *    由宿主 WebServer + Connection 完成 Host/Origin 检查与认证并传入 owner Peer
 *    （旧版宿主自动回退 ctx.connection.requestRejection）。
 *  - 机密（GitHub token / git token）只进 ctx.credentials 记录（键为 "<scope>/<id>"，
 *    如 dsh-mm-config/github-token；modifyRecord 不校验键，写坏会让 dsh 启动失败），
 *    永不进 settings、永不进同步与仓库（.credentials.yaml 恒排除）。
 *  - GitHub 访问令牌会过期（默认 8 小时）：登录时一并保存刷新令牌；到期前主动续期，REST 401 /
 *    git 认证失败时续期一次并重试，续不了就作废并明确要求重新登录。续期经 modifyRecord 在
 *    跨进程锁内完成（刷新令牌一次性），见 oauth.js createTokenManager。
 */

'use strict'

const fsSync = require('node:fs')
const fsP = require('node:fs/promises')
const crypto = require('node:crypto')
const { join, resolve, sep } = require('node:path')
const { homedir, hostname } = require('node:os')

const files = require('./files.js')
const gits = require('./git.js')
const oauth = require('./oauth.js')
const branches = require('./branch.js')
const transfer = require('./transfer.js')
const APP = require('./github-app.js')
const GITEE = require('./gitee-app.js')

let PLUGIN_VERSION = '0.0.0'
try { PLUGIN_VERSION = require('../package.json').version || PLUGIN_VERSION } catch { /* ignore */ }

// ── schemastery 装载（候选次序 + 自铸兜底；沿用 dsh-mm-sync 的实证路径）────
// settings 服务要求 schemastery schema（可调用 + toJSON）。宿主沙箱内解析打包
// 依赖可能抛 ERR_INTERNAL_ASSERTION（.pnpm 软链），按候选次序找真正可用的副本；
// 全不可用退回自铸 Config，保证 Config 永不为 undefined。
let lastSchemasteryError = ''
let schemasterySource = ''
function schemasteryIsUsable(S) {
  try { return typeof S === 'function' && typeof S.object === 'function' && typeof S.object({}).volatile === 'function' } catch { return false }
}
function loadSchemastery() {
  const errors = []
  const { createRequire } = require('node:module')
  const candidates = []
  const add = (p) => { if (p && candidates.indexOf(p) === -1) candidates.push(p) }
  try { add(require.resolve('@deepseek-ai/schemastery')) } catch (e) { errors.push('resolve(self): ' + (e && e.code || e)) }
  for (const prefix of [process.env.DSH_GLOBAL_PREFIX, join(homedir(), '.local')].filter(Boolean)) {
    add(join(prefix, 'lib', 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.cjs'))
    add(join(prefix, 'node_modules', '@deepseek-ai', 'dsh', 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.cjs'))
  }
  for (const cached of Object.keys(require.cache || {})) {
    if (/[\\/]schemastery[\\/]lib\/index\.(c?js)$/.test(cached)) add(cached)
  }
  let dir = __dirname
  for (let i = 0; i < 8; i++) {
    add(join(dir, 'node_modules', '@deepseek-ai', 'schemastery', 'lib', 'index.cjs'))
    const parent = resolve(dir, '..')
    if (parent === dir) break
    dir = parent
  }
  for (const candidate of candidates) {
    try {
      const S = createRequire(candidate)(candidate)
      if (schemasteryIsUsable(S)) { schemasterySource = candidate; return S }
      errors.push(candidate + ': 缺少 .volatile()（需 schemastery >= 3.18.4）')
    } catch (e) { errors.push(candidate + ': ' + (e && e.code || e)) }
  }
  try {
    const S = require('@deepseek-ai/schemastery')
    if (schemasteryIsUsable(S)) { schemasterySource = 'require:@deepseek-ai/schemastery'; return S }
    errors.push('require: 缺少 .volatile()')
  } catch (e) { errors.push('require: ' + (e && e.code || e)) }
  lastSchemasteryError = errors.join(' | ')
  console.warn('[dsh-mm-config] schemastery 不可用，改用自铸 Config（设置仍会持久化到本地文件）: ' + lastSchemasteryError)
  return null
}
const Schema = loadSchemastery()

// ── 设置 ──────────────────────────────────────────────────────────────────

const SETTINGS_NS = 'dsh-mm-config'
const DEFAULT_REPO_NAME = 'dsh-mm-config-repo'

const DEFAULT_SETTINGS = {
  // 云同步
  mode: '',                   // '' | 'url' | 'github' | 'gitee'
  repoUrl: '',                // url 模式直接填；github / gitee 模式选仓库后自动写入
  repoFullName: '',           // github / gitee 模式选中的 owner/repo
  repoPrivate: false,         // 选中时校验到的私有性（仅回显）
  branch: 'main',             // 同步分支（直接对应 Git 分支名）
  gitBinary: 'git',
  gitUsername: '',            // url 模式可选；空 = 按托管方默认（github→x-access-token，其它 oauth2）
  allowUnverifiedHost: false, // 自建/未知托管方的风险显式确认
  githubClientId: '',         // 可选：覆盖内置 OAuth App 的 Client ID（Device Flow，无 secret）
  giteeAuthMode: 'connect',   // 'connect'（中转单点登录，默认）| 'direct'（自建应用回环回调）
  giteeConnectUrl: '',        // 可选：覆盖内置 Gitee 中转服务地址（默认 GITEE.CONNECT_URL）
  giteeConnectInsecureTls: false, // 仅限自建自签 HTTPS 证书时显式开启（默认严格校验证书）
  giteeClientId: '',           // 可选：直连模式覆盖内置 Gitee 应用的 Client ID（Client Secret 只存凭据库，不进设置）
  // 刷新策略：同步状态 / 分支 / 仓库列表要走 git 与托管方 API，打开设置页不再现算——有缓存直接给，
  // 后台按间隔刷新；关闭后用各处的刷新按钮手动刷新
  autoRefresh: true,
  refreshIntervalMin: 30,     // 自动刷新间隔（分钟，5–1440）
  notifyRemoteUpdate: false,  // 刷新时若检测到远端有更新则弹出提醒（默认关闭）
}

function settingsSchema(S) {
  return S.object({
    mode: S.string(),
    repoUrl: S.string(),
    repoFullName: S.string(),
    repoPrivate: S.boolean(),
    branch: S.string(),
    gitBinary: S.string(),
    gitUsername: S.string(),
    allowUnverifiedHost: S.boolean(),
    githubClientId: S.string(),
    giteeAuthMode: S.string(),
    giteeConnectUrl: S.string(),
    giteeConnectInsecureTls: S.boolean(),
    giteeClientId: S.string(),
    autoRefresh: S.boolean(),
    refreshIntervalMin: S.number(),
    notifyRemoteUpdate: S.boolean(),
  })
}

/** 规整设置：只保留当前版本认识的字段（已移除功能的旧值不再生效）、废弃值归零、默认值补齐。 */
function normalizeSettings(eff) {
  const out = {}
  for (const key of Object.keys(DEFAULT_SETTINGS)) if (eff[key] !== undefined) out[key] = eff[key]
  if (out.mode !== 'url' && !oauth.PROVIDER_KEYS.includes(out.mode)) out.mode = ''
  if (out.giteeAuthMode !== 'direct') out.giteeAuthMode = 'connect'
  if (!out.branch) out.branch = branches.DEFAULT_BRANCH
  out.refreshIntervalMin = Math.min(1440, Math.max(5, Math.round(Number(out.refreshIntervalMin) || 30)))
  return out
}

/** 当前同步目标的分支。 */
function branchOf(eff) {
  return (eff && eff.branch) || branches.DEFAULT_BRANCH
}

/** OAuth 应用 Client ID 的解析（github | gitee）：设置项 > 环境变量 > 内置常量。 */
function resolveClientId(eff, provider = 'github') {
  const app = provider === 'gitee' ? GITEE : APP
  const settingKey = provider === 'gitee' ? 'giteeClientId' : 'githubClientId'
  const fromSettings = String(eff && eff[settingKey] || '').trim()
  if (fromSettings) return { clientId: fromSettings, source: 'settings' }
  const fromEnv = String(process.env[app.ENV_CLIENT_ID] || '').trim()
  if (fromEnv) return { clientId: fromEnv, source: 'env' }
  if (app.CLIENT_ID) return { clientId: app.CLIENT_ID, source: 'builtin' }
  return { clientId: '', source: null }
}
function resolveGithubClientId(eff) { return resolveClientId(eff, 'github') }

/** Gitee 中转服务地址解析：设置项 > 环境变量 > 内置常量。 */
function resolveGiteeConnectUrl(eff) {
  const fromSettings = String(eff && eff.giteeConnectUrl || '').trim()
  if (fromSettings) return { url: fromSettings.replace(/\/+$/, ''), source: 'settings' }
  const fromEnv = String(process.env[GITEE.ENV_CONNECT_URL] || '').trim()
  if (fromEnv) return { url: fromEnv.replace(/\/+$/, ''), source: 'env' }
  if (GITEE.CONNECT_URL) return { url: String(GITEE.CONNECT_URL).replace(/\/+$/, ''), source: 'builtin' }
  return { url: '', source: null }
}

/** 宿主凭据记录键 "<scope>/<id>"（与 @deepseek-ai/dsh-credentials 的 KEY_SEGMENT_PATTERN 一致）。 */
const CRED_SCOPE = 'dsh-mm-config'
const CRED_SEGMENT = /^[a-z][a-z0-9-]*$/
function credentialKey(id) {
  if (!CRED_SEGMENT.test(CRED_SCOPE) || !CRED_SEGMENT.test(String(id || ''))) {
    throw new Error(`凭据键段非法（须为小写字母开头的 [a-z0-9-]）：${CRED_SCOPE}/${id}`)
  }
  return `${CRED_SCOPE}/${id}`
}

// 自铸 Config：形状与 schemastery 的 toJSON() 等价（宿主 dsh-settings 的
// plainSchema 会按 JSON 重建），每个节点都必须自带 toJSON()。
function buildFallbackConfig() {
  const fieldType = (value) => (typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string')
  const fields = {}
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) fields[key] = { type: fieldType(value), meta: {} }
  const root = {
    type: 'object',
    meta: { default: {} },
    dict: { config: { type: 'object', meta: { default: {}, volatile: true }, dict: fields } },
  }
  const jsonOf = (desc) => {
    const out = { type: desc.type, meta: { ...desc.meta } }
    if (desc.dict) {
      out.dict = {}
      for (const [key, child] of Object.entries(desc.dict)) out.dict[key] = jsonOf(child)
    }
    return out
  }
  const makeNode = (desc) => {
    const node = { type: desc.type, meta: { ...desc.meta } }
    if (desc.dict) {
      node.dict = {}
      for (const [key, child] of Object.entries(desc.dict)) node.dict[key] = makeNode(child)
    }
    node.toJSON = () => jsonOf(desc)
    return node
  }
  const instance = makeNode(root)
  instance['~standard'] = {
    version: 1,
    vendor: 'dsh-mm-config-fallback',
    validate: (input) => ({ value: input === undefined || input === null ? {} : input }),
  }
  return instance
}

let Config
let schemaKind = 'none'
try {
  Config = Schema ? Schema.object({ config: settingsSchema(Schema).volatile() }) : buildFallbackConfig()
  schemaKind = Schema ? 'schemastery' : 'fallback'
} catch (e) {
  lastSchemasteryError = (lastSchemasteryError ? lastSchemasteryError + ' | ' : '') + 'Config: ' + (e && e.message)
  Config = buildFallbackConfig()
  schemaKind = 'fallback'
}

/** 兼容旧版 scenario 设置：该层未显式保存 branch 时，将非 main 场景迁为原对应的 release/<scenario> 分支。 */
function migrateLegacyBranch(src) {
  if (!src || typeof src !== 'object' || src.branch) return src
  if (typeof src.scenario !== 'string') return src
  const sc = src.scenario.trim()
  return sc && sc !== branches.DEFAULT_BRANCH ? { ...src, branch: 'release/' + sc } : src
}

// 自持设置文件解析：只接受已知字段且类型一致的值
function parseSettingsFile(raw) {
  const out = {}
  let parsed
  try { parsed = JSON.parse(raw) } catch { return out }
  const rawCfg = parsed && typeof parsed === 'object' && parsed.config && typeof parsed.config === 'object' ? parsed.config : null
  if (!rawCfg) return out
  const config = migrateLegacyBranch(rawCfg)
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const v = config[key]
    if (v === undefined || v === null) continue
    if (typeof DEFAULT_SETTINGS[key] === typeof v) out[key] = v
  }
  return out
}

function parseClearedKeys(raw) {
  try {
    const parsed = JSON.parse(raw)
    const list = parsed && Array.isArray(parsed.cleared) ? parsed.cleared : []
    return list.filter((k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k))
  } catch { return [] }
}

function pickFileSettingsLayer(fileSettings, fileMtime, hostWriteAt) {
  if (!fileMtime || !fileSettings || Object.keys(fileSettings).length === 0) return {}
  if (hostWriteAt && hostWriteAt > fileMtime) return {}
  return fileSettings
}

// ── HTTP 工具 ──────────────────────────────────────────────────────────────

const MAX_JSON_BODY = 1024 * 1024

function sendJson(res, status, body) {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(payload)
}

function readBody(req, cap) {
  return new Promise((fulfil, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > cap) { reject(new Error('请求体过大')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => fulfil(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

async function readJsonBody(req) {
  const buf = await readBody(req, MAX_JSON_BODY)
  try { return buf.length ? JSON.parse(buf.toString('utf8')) : {} } catch { throw new Error('请求体不是合法 JSON') }
}

/** 带 HTTP 状态码与附加字段的业务错误（如 409 未同步闸门、403 公开仓库确认）。 */
function httpError(status, message, detail) {
  const err = new Error(message)
  err.status = status
  err.detail = detail || null
  return err
}

/**
 * git 子进程的 GitHub 认证失败（令牌被拒）：git 自己的「Authentication failed」会随 git 语言环境翻译，
 * 所以同时匹配 GitHub 服务端返回的英文 remote: 行。另有鉴权失败（令牌有效但无权访问）。
 */
const GIT_AUTH_FAILED = /Authentication failed|Invalid username or (?:password|token)|Support for password authentication was removed|could not read Username/
const GIT_FORBIDDEN = /Permission to .* denied|returned error: 403/
/** git 传输阶段的网络故障（连接失败 / 卡死被 low-speed 中止 / 被重置），与认证、鉴权失败区分开。 */
const GIT_NETWORK_FAILURE = /超时中止|Operation too slow|Failed to connect|Connection timed out|Connection refused|couldn't connect|Could not resolve host|unable to access|Received HTTP code 5\d\d|Connection reset|SSL_ERROR_SYSCALL|unexpected EOF|Remote was suspended/i
function isGitAuthFailure(e) { return GIT_AUTH_FAILED.test(String(e && e.message || e)) }
/** 认证失败或网络故障（含超时中止）：都不能当成「分支不存在 / 尚未推送」吞掉。 */
function isGitFetchFailure(e) { return isGitAuthFailure(e) || GIT_NETWORK_FAILURE.test(String(e && e.message || e)) }

// ── 跨进程锁（多个 dsh 进程共享同一 $DSH_HOME 时防并发同步）───────────────

async function acquireLock(lockFile) {
  try {
    const handle = fsSync.openSync(lockFile, 'wx')
    fsSync.writeSync(handle, String(process.pid))
    fsSync.closeSync(handle)
    return () => { try { fsSync.unlinkSync(lockFile) } catch { /* ignore */ } }
  } catch (e) {
    if (e && e.code === 'ENOENT') {
      try {
        fsSync.mkdirSync(join(lockFile, '..'), { recursive: true })
        const handle = fsSync.openSync(lockFile, 'wx')
        fsSync.writeSync(handle, String(process.pid))
        fsSync.closeSync(handle)
        return () => { try { fsSync.unlinkSync(lockFile) } catch { /* ignore */ } }
      } catch { /* fall through */ }
    }
    if (e && e.code === 'EEXIST') {
      try {
        const pid = parseInt(String(fsSync.readFileSync(lockFile, 'utf8')).trim(), 10)
        if (Number.isFinite(pid)) {
          try { process.kill(pid, 0); return null } catch { /* pid dead → steal */ }
        }
        fsSync.unlinkSync(lockFile)
        const handle = fsSync.openSync(lockFile, 'wx')
        fsSync.writeSync(handle, String(process.pid))
        fsSync.closeSync(handle)
        return () => { try { fsSync.unlinkSync(lockFile) } catch { /* ignore */ } }
      } catch { return null }
    }
    throw e
  }
}

// ── 插件 ──────────────────────────────────────────────────────────────────

module.exports = {
  name: 'dsh-mm-config',
  inject: ['webServer', 'settings', 'connection'],
  Config: Config ?? undefined,
  __internals: {
    DEFAULT_SETTINGS, DEFAULT_REPO_NAME, parseSettingsFile, parseClearedKeys, pickFileSettingsLayer,
    buildFallbackConfig, settingsSchema, acquireLock, normalizeSettings, branchOf, resolveClientId, resolveGithubClientId, resolveGiteeConnectUrl, credentialKey,    isGitAuthFailure, GIT_AUTH_FAILED, GIT_FORBIDDEN,
    getSchemaInfo: () => ({ schemaKind, schemasterySource, lastSchemasteryError }),
  },

  apply(ctx, config = {}) {
    const dh = files.dshHome()
    const dataDir = files.dataDir()
    const stateFile = join(dataDir, 'state.json')
    const settingsFile = join(dataDir, 'settings.json')
    const lockFile = join(dataDir, '.lock')
    const repoDir = files.repoDir()
    const credentials = typeof ctx.get === 'function' ? ctx.get('credentials') : undefined

    // ── 状态（instanceId / 上次结果）──
    let state = { instanceId: null, lastPushAt: null, lastPullAt: null, lastResult: null }
    try {
      const raw = fsSync.readFileSync(stateFile, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') state = { ...state, ...parsed }
    } catch { /* 首装 */ }
    if (!state.instanceId || typeof state.instanceId !== 'string') {
      state.instanceId = 'home-' + crypto.randomBytes(4).toString('hex')
    }
    async function persistState() {
      try {
        await fsP.mkdir(dataDir, { recursive: true })
        await fsP.writeFile(stateFile, JSON.stringify(state, null, 2) + '\n')
      } catch (e) { ctx.logger.warn(`dsh-mm-config: 写 state.json 失败: ${e && e.message}`) }
    }
    const stateLoaded = (async () => { await fsP.mkdir(dataDir, { recursive: true }).catch(() => {}); await persistState() })()

    // ── 后台缓存：同步状态 / 分支列表 / 仓库列表 ─────────────────────────────
    // 这些数据要走 git（fetch / ls-remote）或托管方 API，慢且依赖网络：打开设置页时不再现算——有缓存
    // 直接给（带 cachedAt / refreshError），后台按设置间隔刷新；改动同步状态的操作（推送 / 恢复 / 切换 /
    // 选仓库 / 登录退出）使缓存失效，下一次读取现算。刷新失败时保留旧数据并记下错误。
    const CACHE_KEYS = ['sync', 'branches', 'repos']
    const CACHE_RELEVANT_SETTINGS = ['mode', 'repoUrl', 'repoFullName', 'branch']
    const cache = new Map() // key → { data, at, error }
    let cacheTimer = null
    let cacheRefreshing = null

    // ── 设置持久化（宿主通道 + 自持文件 + 墓碑 + 进程内覆写）──
    let fileSettings = {}
    let clearedKeys = new Set()
    let fileSettingsMtime = 0
    let docUpdatedAt = 0
    let lastPersist = { file: settingsFile, fileOk: null, fileError: null, hostOk: null, hostError: null, at: null }
    try {
      const rawSettings = fsSync.readFileSync(settingsFile, 'utf8')
      fileSettings = parseSettingsFile(rawSettings)
      clearedKeys = new Set(parseClearedKeys(rawSettings))
      try { fileSettingsMtime = fsSync.statSync(settingsFile).mtimeMs } catch { /* ignore */ }
    } catch (e) {
      if (e && e.code !== 'ENOENT') ctx.logger.warn('dsh-mm-config: 读取 ' + settingsFile + ' 失败: ' + (e && e.message))
    }
    async function persistSettingsFile() {
      try {
        await fsP.mkdir(dataDir, { recursive: true })
        const payload = { version: 1, config: fileSettings }
        if (clearedKeys.size > 0) payload.cleared = [...clearedKeys]
        await fsP.writeFile(settingsFile, JSON.stringify(payload, null, 2) + '\n')
        try { fileSettingsMtime = fsSync.statSync(settingsFile).mtimeMs } catch { /* ignore */ }
        lastPersist = { ...lastPersist, fileOk: true, fileError: null, at: new Date().toISOString() }
        return true
      } catch (e) {
        lastPersist = { ...lastPersist, fileOk: false, fileError: String(e && e.message || e), at: new Date().toISOString() }
        return false
      }
    }

    const baseSettings = () => {
      const rawCfg = config && config.config && typeof config.config.get === 'function' ? config.config.get() : (config && config.config)
      const cfg = migrateLegacyBranch((rawCfg && typeof rawCfg === 'object') ? rawCfg : {})
      const base = { ...DEFAULT_SETTINGS }
      for (const key of Object.keys(base)) {
        const v = cfg[key]
        if (v === undefined || v === null) continue
        if (typeof base[key] === typeof v) base[key] = v
      }
      return base
    }
    if (ctx.settings && typeof ctx.settings.configure === 'function' && ctx.fiber && ctx.fiber.ctx) {
      ctx.effect(() => {
        try { return ctx.settings.configure({ auto: false }, ctx.fiber) } catch { return undefined }
      }, 'dsh-mm-config: settings page policy')
    }
    const settingsOverrides = {}
    function readDescriptor() {
      try {
        if (!ctx.settings || typeof ctx.settings.describe !== 'function') return null
        return ctx.settings.describe().find((x) => x.ns === SETTINGS_NS) || null
      } catch { return null }
    }
    function hostDocumentMtime() {
      try {
        const p = (ctx.settings && ctx.settings.documentPath) || null
        if (!p) return 0
        return fsSync.statSync(p).mtimeMs || 0
      } catch { return 0 }
    }
    let liveSettings = {}
    function refreshLive(attempt = 0) {
      const d = readDescriptor()
      if (d) {
        if (d.value && typeof d.value === 'object') liveSettings = d.value
        return
      }
      if (attempt < 15) setTimeout(() => { refreshLive(attempt + 1) }, 2000).unref?.()
    }
    refreshLive()
    // 优先级：默认值 < config.config < 宿主文档 < 自持文件（宿主通道失效时兜底）< 内存覆写 < 规整
    const currentSettings = () => {
      const doc = (liveSettings && typeof liveSettings === 'object') ? liveSettings : {}
      const docCfg = migrateLegacyBranch((doc.config && typeof doc.config === 'object') ? doc.config : {})
      const hostWriteAt = Math.max(docUpdatedAt || 0, hostDocumentMtime())
      const merged = { ...baseSettings(), ...docCfg, ...pickFileSettingsLayer(fileSettings, fileSettingsMtime, hostWriteAt), ...settingsOverrides }
      for (const key of clearedKeys) merged[key] = DEFAULT_SETTINGS[key]
      return normalizeSettings(merged)
    }

    async function persistSettings(patch, cleared) {
      const values = {}
      for (const [key, value] of Object.entries(patch)) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) continue
        if (typeof DEFAULT_SETTINGS[key] !== typeof value) continue
        values[key] = value
        fileSettings[key] = value
        settingsOverrides[key] = value
        clearedKeys.delete(key)
      }
      for (const key of cleared || []) {
        if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) continue
        delete fileSettings[key]
        settingsOverrides[key] = DEFAULT_SETTINGS[key]
        clearedKeys.add(key)
      }
      const fileOk = await persistSettingsFile()
      let hostOk = null
      let hostError = null
      if (ctx.settings && typeof ctx.settings.update === 'function' && (Object.keys(values).length > 0 || (cleared || []).length > 0)) {
        try {
          if (Object.keys(values).length > 0) await ctx.settings.update(SETTINGS_NS, { config: values })
          if ((cleared || []).length > 0 && typeof ctx.settings.mutate === 'function') {
            await ctx.settings.mutate(SETTINGS_NS, (cleared || []).map((key) => ({ op: 'unset', path: ['config', key] })))
          }
          hostOk = true
          docUpdatedAt = Date.now()
          refreshLive()
        } catch (e) {
          hostOk = false
          hostError = String(e && e.message || e)
        }
      }
      lastPersist = { ...lastPersist, hostOk, hostError, at: new Date().toISOString() }
      // 同步相关设置变了 → 缓存作废（下次读取现算）；刷新策略变了 → 重排定时器；关闭更新提醒 → 清除提醒
      const touched = [...Object.keys(values), ...(cleared || [])]
      if (touched.some((k) => CACHE_RELEVANT_SETTINGS.includes(k))) { invalidateCache(); clearUpdateNotice({ resetDismissed: true }) }
      if (touched.some((k) => k === 'giteeAuthMode' || k === 'giteeConnectUrl' || k === 'giteeConnectInsecureTls')) {
        giteeConnectFlow.cancel()
        giteeLoopbackFlow.cancel()
        connectProbeCache = null
      }
      if (touched.includes('notifyRemoteUpdate') && !currentSettings().notifyRemoteUpdate) clearUpdateNotice({ resetDismissed: true })
      if (touched.some((k) => k === 'autoRefresh' || k === 'refreshIntervalMin')) scheduleCacheTimer()
      return { fileOk, hostOk, hostError }
    }

    // ── 凭据（credentials 记录；缺席时相关端点报明确错误）──
    // 宿主要求记录键为 "<scope>/<id>"：scope = 本插件注册名，两段都须匹配 ^[a-z][a-z0-9-]*$。
    // modifyRecord 写入时不校验键、但启动加载时校验——写坏一个键会让 dsh 起不来，所以这里先验。
    const CRED = {
      token: credentialKey('github-token'),
      giteeToken: credentialKey('gitee-token'),
      giteeSecret: credentialKey('gitee-secret'),             // Gitee 直连模式：换令牌 / 续期都要 client_secret，只存凭据库
      giteeConnectToken: credentialKey('gitee-connect-token'), // Gitee 中转模式：中转服务 Bearer 鉴权 Token，只存凭据库
      git: credentialKey('git-token'),
    }
    const TOKEN_KEY = { github: () => CRED.token, gitee: () => CRED.giteeToken }
    function requireCredentials() {
      if (!credentials || typeof credentials.modifyRecord !== 'function') {
        const err = new Error('宿主凭据服务不可用，无法保存机密（token）')
        err.code = 'NO_CREDENTIALS'
        throw err
      }
      return credentials
    }
    async function readCred(key) {
      if (!credentials) return undefined
      try { return await credentials.readRecord(key) } catch { return undefined }
    }
    async function writeCred(key, payload) {
      await requireCredentials().modifyRecord(key, async () => ({ kind: 'grant', payload }))
    }
    async function deleteCred(key) {
      if (!credentials) return
      try { await credentials.deleteRecord(key) } catch { /* ignore */ }
    }

    // 访问令牌（GitHub / Gitee 各一份）：到期前主动续期、401 续期重试、续不了作废（逻辑在 oauth.createTokenManager）。
    // 续期必须走 credentials.modifyRecord：进程内串行 + 跨进程文件锁 + 锁内重读，mutate 返回
    // undefined = 不改并返回当前记录——多个 dsh 进程同时发现过期时只有一个真正去续。
    const giteeSecret = async () => { const p = oauth.grantPayload(await readCred(CRED.giteeSecret)); return p && typeof p.secret === 'string' ? p.secret : '' }
    const giteeConnectToken = async () => { const p = oauth.grantPayload(await readCred(CRED.giteeConnectToken)); return p && typeof p.token === 'string' ? p.token : '' }
    const giteeAuthModeOf = (eff = currentSettings()) => (eff && eff.giteeAuthMode === 'direct' ? 'direct' : 'connect')
    const connectCertSha256For = (eff = currentSettings()) => (resolveGiteeConnectUrl(eff).source === 'builtin' ? (GITEE.CONNECT_CERT_SHA256 || '') : '')
    const CONNECT_PROBE_TTL_MS = 15 * 1000
    let connectProbeCache = null // { url, reachable, version, checkedAt, error }
    async function probeGiteeConnectServer({ force = false } = {}) {
      const eff = currentSettings()
      const conn = resolveGiteeConnectUrl(eff)
      const now = Date.now()
      // 仅对「上次探测已连通」启用短缓存；上次不可连时不复用缓存，每次打开或重新探测都实测满 6 秒超时后再判不可连
      if (!force && connectProbeCache && connectProbeCache.reachable === true && connectProbeCache.url === conn.url && (now - connectProbeCache.checkedAt) < CONNECT_PROBE_TTL_MS) {
        return connectProbeCache
      }
      const res = await oauth.probeGiteeConnect({
        connectUrl: conn.url,
        insecureTls: eff.giteeConnectInsecureTls === true,
        certSha256: connectCertSha256For(eff),
        timeoutMs: GITEE.CONNECT_PROBE_TIMEOUT_MS,
      })
      connectProbeCache = { url: conn.url, ...res }
      return connectProbeCache
    }
    const giteeConnectOptions = async () => {
      const eff = currentSettings()
      return {
        mode: giteeAuthModeOf(eff),
        connectUrl: resolveGiteeConnectUrl(eff).url,
        connectToken: await giteeConnectToken(),
        insecureTls: eff.giteeConnectInsecureTls === true,
        certSha256: connectCertSha256For(eff),
      }
    }
    const tokensByProvider = {}
    for (const provider of oauth.PROVIDER_KEYS) {
      const key = TOKEN_KEY[provider]()
      tokensByProvider[provider] = oauth.createTokenManager({
        provider,
        clientId: () => resolveClientId(currentSettings(), provider).clientId,
        clientSecret: provider === 'gitee' ? giteeSecret : undefined,
        connectOptions: provider === 'gitee' ? giteeConnectOptions : undefined,
        read: async () => {
          const p = oauth.grantPayload(await readCred(key))
          return p && p.accessToken && !p.invalid ? p : null
        },
        modify: (mutate) => requireCredentials().modifyRecord(key, mutate),
        log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      })
    }
    const tokens = tokensByProvider.github // 兼容旧名
    /** 当前同步方式对应的令牌管理器（没配置时按 GitHub）。 */
    const tokensFor = (eff) => tokensByProvider[oauth.isProvider(eff && eff.mode) ? eff.mode : 'github']
    const githubUser = (user) => (user && user.login ? { login: user.login, name: user.name || user.login, avatar: user.avatar || '' } : null)

    // 登录流程：GitHub 走 Device Flow；Gitee 按 giteeAuthMode 走中转单点登录（connect）或本机回环回调（direct）
    const flowManager = oauth.createDeviceFlowManager({
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (payload) => { await writeCred(CRED.token, payload); invalidateCache(['repos']) },
    })
    const giteeConnectFlow = oauth.createGiteeConnectFlow({
      connectUrl: () => resolveGiteeConnectUrl(currentSettings()).url,
      connectToken: giteeConnectToken,
      insecureTls: () => currentSettings().giteeConnectInsecureTls === true,
      certSha256: () => connectCertSha256For(currentSettings()),
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (payload) => { await writeCred(CRED.giteeToken, payload); invalidateCache(['repos']) },
    })
    const giteeLoopbackFlow = oauth.createLoopbackFlow({
      clientId: () => resolveClientId(currentSettings(), 'gitee').clientId,
      clientSecret: giteeSecret,
      scope: GITEE.SCOPE,
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (payload) => { await writeCred(CRED.giteeToken, payload); invalidateCache(['repos']) },
    })
    const flowFor = (provider) => {
      if (provider !== 'gitee') return flowManager
      return giteeAuthModeOf() === 'direct' ? giteeLoopbackFlow : giteeConnectFlow
    }
    ctx.effect(() => () => { giteeConnectFlow.close(); giteeLoopbackFlow.close() }, 'dsh-mm-config: gitee oauth flows')

    // askpass 先于任何远端 git 命令落盘
    gits.writeAskpass().catch((e) => ctx.logger.warn(`dsh-mm-config: askpass 初始化失败: ${e && e.message}`))

    // ── 安全快照（回写本机前自动拍，滚动保留）──
    async function saveSnapshot(name) {
      const { files: list, skipped } = files.enumerateFiles(dh)
      if (list.length === 0) throw new Error('同步范围内没有文件')
      const { buffer, manifest } = files.buildBackupZip(list, {
        kind: 'snapshot',
        instanceId: state.instanceId,
        host: hostname(),
        pluginVersion: PLUGIN_VERSION,
      })
      const fileName = files.snapshotFileName(name)
      await fsP.mkdir(files.snapshotsDir(), { recursive: true })
      await fsP.writeFile(join(files.snapshotsDir(), fileName), buffer)
      await files.pruneSnapshots()
      return { name: fileName, count: manifest.files.length, bytes: buffer.length, skipped: skipped.length }
    }

    // ── 同步编排 ──
    let syncCurrent = null

    async function syncAuthEnv(eff) {
      if (oauth.isProvider(eff.mode)) { // github | gitee：同一套令牌管理，用户名按托管方
        const token = await tokensFor(eff).validToken()
        return gits.authEnvFor(token.accessToken, gits.gitUsernameForUrl(eff.repoUrl))
      }
      if (eff.mode === 'url') {
        const rec = await readCred(CRED.git)
        const payload = rec && rec.kind === 'grant' ? rec.payload : null
        const username = eff.gitUsername || gits.gitUsernameForUrl(eff.repoUrl)
        return gits.authEnvFor(payload && payload.token, username)
      }
      throw new Error('尚未配置同步方式')
    }

    function requireSyncConfig(eff) {
      if (!eff.mode) throw new Error('尚未配置同步方式')
      if (!eff.repoUrl) throw new Error(eff.mode === 'url' ? '尚未填写仓库地址' : '尚未选择仓库')
      return eff
    }

    /** 分支列表与切换功能用于 GitHub / Gitee 两种托管方模式；url 模式保留自由填写的 branch。 */
    function requireOAuthSyncConfig(eff) {
      if (!oauth.isProvider(eff.mode) || !eff.repoUrl || !eff.repoFullName) {
        throw new Error(`请先登录 ${oauth.providerOf(eff.mode).label} 并选择同步仓库`)
      }
      return eff
    }
    const requireGithubSyncConfig = requireOAuthSyncConfig // 兼容旧名

    async function gitReady(eff) {
      if (!(await gits.gitAvailable(eff.gitBinary))) throw new Error('找不到 git 可执行文件（可在设置里配置路径）')
    }

    /**
     * 统一的同步前置：git 可用 → 鉴权 env → askpass → 进程内串行 + 跨进程锁 → 镜像仓库就位（当前分支）。
     * job(eff, authEnv) 在锁内执行。
     * GitHub 模式下 git 报认证失败（令牌被吊销，或本机时钟偏差让它提前过期）：有刷新令牌就续期
     * 一次再试；续不了则作废，明确要求重新登录——而不是留一句 git 的「Authentication failed」。
     */
    async function withRepoLock(job) {
      const eff = requireSyncConfig(currentSettings())
      try {
        return await runLocked(eff, job)
      } catch (e) {
        if (!oauth.isProvider(eff.mode)) throw e
        const msg = String(e && e.message || e)
        const label = oauth.providerOf(eff.mode).label
        const tokens = tokensFor(eff)
        if (GIT_AUTH_FAILED.test(msg)) {
          let renewed = null
          let failure = null
          try { renewed = await tokens.renew({ staleAccessToken: e.githubToken || '' }) } catch (e2) { failure = e2 }
          if (renewed) return runLocked(eff, job)
          await tokens.invalidate(e.githubToken || '', 'git authentication failed').catch(() => {})
          throw httpError(401, `${oauth.unauthorizedMessage(eff.mode)}；自动续期失败：${failure.message || failure}`, { code: oauth.unauthorizedCode(eff.mode) })
        }
        if (GIT_FORBIDDEN.test(msg)) {
          throw new Error(`${label} 拒绝访问仓库 ${eff.repoFullName}（403）：当前令牌无权访问。请确认仓库存在且该账号有权限，或重新登录有权限的账号`)
        }
        throw e
      }
    }

    /** withRepoLock 的一轮：鉴权 env → askpass → 跨进程锁 → 镜像仓库就位 → job。git 直连远端，失败按 git 自己的报错明确抛出。git 认证失败时把所用令牌附在错误上再抛出。 */
    async function runLocked(eff, job) {
      await gitReady(eff)
      const authEnv = await syncAuthEnv(eff)
      await gits.writeAskpass()
      const release = await acquireLock(lockFile)
      if (!release) throw new Error('另一个 dsh 进程正在同步，请稍后再试')
      try {
        await gits.ensureRepo({ binary: eff.gitBinary, dir: repoDir, url: eff.repoUrl, branch: branchOf(eff), authEnv })
        return await job(eff, authEnv)
      } catch (e) {
        if (authEnv && isGitAuthFailure(e)) e.githubToken = authEnv.DSH_MMC_TOKEN
        throw e
      } finally {
        release()
      }
    }
    /** 同步操作进程内串行（排队而非拒绝：自动状态检查与用户点击不会互相打断）。job 为返回 Promise 的函数。 */
    let syncQueue = Promise.resolve()
    const withSyncLock = (job) => {
      const run = syncQueue.then(async () => {
        syncCurrent = job
        try { return await job() } finally { if (syncCurrent === job) syncCurrent = null }
      })
      syncQueue = run.catch(() => {})
      return run
    }

    /** 本地同步范围内文件的 (path, sha1) 签名。 */
    function localFileSigs() {
      const { files: list } = files.enumerateFiles(dh)
      return list.map((f) => ({ path: f.path, sha1: files.sha1(fsSync.readFileSync(f.abs)) }))
    }

    /**
     * 同步状态：把镜像仓库对齐到当前分支的远端，再与本机文件比对。
     * 远端分支不存在 / 拉不到 → neverPushed（视为未同步）；但 GitHub 认证失败要原样抛出，
     * 交给 withRepoLock 续期 / 要求重新登录，否则界面只会显示一句误导性的「尚未同步」。
     */
    async function computeSyncState(eff, authEnv) {
      const local = localFileSigs()
      let remoteFiles
      try {
        await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: branchOf(eff), authEnv, skipFetch: true })
        remoteFiles = await gits.readConfigFiles(repoDir)
      } catch (e) {
        if (isGitFetchFailure(e)) throw e
        return { synced: false, neverPushed: true, remoteUpdated: false, remoteHead: null, remoteHeadAt: null, reason: String(e && e.message || e), added: local.map((f) => f.path), removed: [], changed: [], localCount: local.length, remoteCount: 0 }
      }
      const remoteMap = new Map(remoteFiles.map((f) => [f.path, f.sha1]))
      const localMap = new Map(local.map((f) => [f.path, f.sha1]))
      const added = local.filter((f) => !remoteMap.has(f.path)).map((f) => f.path)
      const removed = remoteFiles.filter((f) => !localMap.has(f.path)).map((f) => f.path)
      const changed = local.filter((f) => remoteMap.has(f.path) && remoteMap.get(f.path) !== f.sha1).map((f) => f.path)
      const branch = branchOf(eff)
      const remoteHead = (await gits.gitExec(eff.gitBinary, ['rev-parse', '--verify', '--quiet', `origin/${branch}`], repoDir).catch(() => '')).trim() || null
      const localVersion = localSyncVersion(eff)
      const synced = added.length === 0 && removed.length === 0 && changed.length === 0
      const neverPushed = remoteFiles.length === 0
      const remoteHeadAt = !neverPushed && remoteHead
        ? (await gits.gitExec(eff.gitBinary, ['show', '-s', '--format=%cI', remoteHead], repoDir).catch(() => '')).trim() || null
        : null
      // 远端有更新：远端有配置且与本机不一致，且远端提交不同于本机上次同步到的提交（仅本机改动不算远端更新）
      const remoteUpdated = !neverPushed && !synced && !!remoteHead && (!localVersion || localVersion.commit !== remoteHead)
      return {
        synced,
        neverPushed,
        remoteUpdated,
        remoteHead,
        remoteHeadAt,
        reason: null,
        added, removed, changed,
        localCount: local.length,
        remoteCount: remoteFiles.length,
      }
    }

    function gateMessage(eff, sync) {
      const b = branchOf(eff)
      if (sync.neverPushed) return `当前本地配置还没有同步到分支「${b}」。切换前请先「同步」（推送到当前分支）或「放弃」本地配置。`
      const n = sync.added.length + sync.changed.length + sync.removed.length
      return `当前本地配置相对分支「${b}」有 ${n} 处未同步的更改。切换前请先「同步」（推送到当前分支）或「放弃」本地配置。`
    }

    /**
     * profile 组合文件：改了就能靠宿主 HMR 不重启直接重组。cordis.patch.yml 本身就在 HMR 的监视列表里
     * （写完约 2 秒自动生效），cordis.yml / package.json 没被监视——所以回写后显式 reconcileProfile 一次，
     * 三者都走热生效。其余文件（settings.yaml 等）仍需重启。
     */
    const COMPOSITION_FILE = /^(?:profiles\/[^/]+\/(?:cordis\.yml|cordis\.patch\.yml|package\.json)|cordis\.patch\.yml)$/
    /** 预览计划里标注每个文件的生效方式：profile 组合文件且宿主 HMR 可用 → live（热生效）；否则 restart（需重启）；不变的不标。 */
    function annotatePlan(plan) {
      const svc = typeof ctx.get === 'function' ? ctx.get('hmr') : null
      const live = !!(svc && typeof svc.reconcileProfile === 'function')
      return plan.map((p) => ({ ...p, effect: p.action === 'same' ? 'none' : live && COMPOSITION_FILE.test(p.path) ? 'live' : 'restart' }))
    }
    /** 回写并尽量热生效；返回 { written, hmr: { state, coversAll, detail, warnings } }。
     *  state: none（没写组合文件）| live（已热生效）| partial（组合生效，但有已加载模块需重启）| restart | unavailable（HMR 未启用）| failed */
    async function applyWithHmr(list, plan) {
      const written = await files.applyFiles(dh, list, plan)
      const composition = written.filter((p) => COMPOSITION_FILE.test(p))
      const hmr = { state: 'none', coversAll: false, detail: null, warnings: [] }
      if (composition.length === 0) return { written, hmr }
      hmr.coversAll = composition.length === written.length
      const svc = typeof ctx.get === 'function' ? ctx.get('hmr') : null
      if (!svc || typeof svc.reconcileProfile !== 'function') { hmr.state = 'unavailable'; return { written, hmr } }
      try {
        const run = () => svc.reconcileProfile()
        const r = await (typeof svc.runExclusive === 'function' ? svc.runExclusive(run) : run())
        hmr.warnings = (r && r.warnings) || []
        if (r && r.restartReason) { hmr.state = 'restart'; hmr.detail = String(r.restartReason) }
        else if (r && Array.isArray(r.pending) && r.pending.length > 0) { hmr.state = 'partial'; hmr.detail = String(r.pending.length) }
        else hmr.state = 'live'
      } catch (e) {
        hmr.state = 'failed'
        hmr.detail = String(e && e.message || e)
      }
      return { written, hmr }
    }

    /**
     * 用镜像仓库当前检出分支 config/ 里的配置回写本地（恢复 / 切换分支 / 基于其它分支新建时调用）。
     * 写前自动拍安全快照（label：pre-restore | pre-switch）。云端没有配置返回 null。
     */
    async function applyRemoteConfig(label) {
      const remoteFiles = await gits.readConfigFiles(repoDir)
      if (remoteFiles.length === 0) return null
      let safety = null
      try { safety = await saveSnapshot(label) } catch (e) { ctx.logger.warn(`dsh-mm-config: 回写前快照失败: ${e && e.message}`) }
      const plan = files.planApply(dh, remoteFiles)
      const { written, hmr } = await applyWithHmr(remoteFiles, plan)
      return { written, total: remoteFiles.length, safetySnapshot: safety && safety.name || null, hmr }
    }

    // ── 同步版本标签 ──────────────────────────────────────────────────────────
    // 本机配置每次同步成功（本机 == 镜像 HEAD 的 config/）都在这个提交上打一个同步标签并推送
    // （dsh-mm-config/<分支>/v<UTC 时间>，规则见 git.js），并把 { commit, tag } 记进 state.lastSync：
    // 之后用 git 就能直接查到「本机这份配置对应云端的哪个版本」（git tag -l / git diff / git describe），
    // 智能合并也据此找回三方合并的基准。标签只是标记：打标签 / 推标签失败都不影响同步本身，
    // 如实带 tagError 返回。以下两个函数都必须在仓库锁内、HEAD 已对齐本次同步的提交时调用。

    /** 给镜像 HEAD 打同步标签：远端已有指向它的标签就复用；否则复用本地没推上去的或新建，再推送。 */
    async function tagSyncedHead(eff, authEnv, branch, message) {
      const head = (await gits.gitExec(eff.gitBinary, ['rev-parse', 'HEAD'], repoDir).catch(() => '')).trim()
      if (!/^[0-9a-f]{40}$/.test(head)) return { commit: null, tag: null, created: false, error: '无法读取当前提交' }
      let remote = []
      try { remote = await gits.remoteTags({ binary: eff.gitBinary, url: eff.repoUrl, authEnv, branch }) } catch { /* 查不到远端标签：按本地继续 */ }
      const found = remote.find((t) => t.commit === head)
      if (found) return { commit: head, tag: found.name, created: false, error: null }

      try {
        const local = await gits.localTagsAt({ binary: eff.gitBinary, dir: repoDir, branch, commit: head })
        let name = local[local.length - 1] || ''
        let created = false
        for (let attempt = 0; attempt < 3; attempt++) {
          if (!name) {
            const base = gits.newTagName(branch)
            const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`
            try {
              await gits.createTag({ binary: eff.gitBinary, dir: repoDir, name: candidate, commit: head, message })
              created = true
              name = candidate
            } catch (e) {
              // 本地已有同名标签（同一秒内连续两次同步）：换后缀再来
              if (attempt === 2) throw e
              continue
            }
          }
          try {
            await gits.pushTag({ binary: eff.gitBinary, dir: repoDir, name, authEnv })
            return { commit: head, tag: name, created, error: null }
          } catch (e) {
            // 只有「远端已有同名标签（指向别的提交）」才换个名字重试；网络 / 权限失败原样抛出
            if (attempt === 2 || !/already exists|already alive|\[rejected\]/.test(String(e && e.message || e))) throw e
            await gits.deleteTag({ binary: eff.gitBinary, dir: repoDir, name }) // 这个名字在远端已被占用，本地留着也没用
            name = ''
            created = false
          }
        }
      } catch (e) {
        return { commit: head, tag: null, created: false, error: String(e && e.message || e) }
      }
      return { commit: head, tag: null, created: false, error: '打同步标签失败' }
    }

    /** 同步成功后记录「本机配置对应的云端版本」并写入 state.lastSync；永不抛出（标签失败只记 tagError）。 */
    async function recordSyncVersion(eff, authEnv, kind, { branch = branchOf(eff), message } = {}) {
      const at = new Date().toISOString()
      const base = { kind, branch, repo: eff.repoUrl, at, host: hostname() }
      const v = await tagSyncedHead(eff, authEnv, branch, message || `dsh-mm-config sync (${kind}): ${branch} @ ${hostname()}`)
      const versionAt = v.commit
        ? (await gits.gitExec(eff.gitBinary, ['show', '-s', '--format=%cI', v.commit], repoDir).catch(() => '')).trim() || null
        : null
      state.lastSync = { ...base, commit: v.commit, tag: v.tag, versionAt, ...(v.error ? { tagError: v.error } : {}) }
      if (v.error) ctx.logger.warn(`dsh-mm-config: 打同步标签失败（同步本身已成功）: ${v.error}`)
      else ctx.logger.info(`dsh-mm-config: 同步版本 ${v.tag}${v.created ? '（新标签）' : ''} → ${String(v.commit).slice(0, 7)}`)
      await persistState()
      return state.lastSync
    }

    /** 本机当前这份配置上次同步到的云端版本（仅当它属于当前仓库的当前分支；换仓库 / 换分支后旧记录不再适用）。 */
    const localSyncVersion = (eff) => {
      const s = state.lastSync
      return s && s.branch === branchOf(eff) && s.repo === eff.repoUrl ? s : null
    }

    async function runPush() {
      return withRepoLock(async (eff, authEnv) => {
        try {
          // 分支的 config/ 目录 = 这份配置本身（多设备共用）：全量镜像本机同步范围内的文件。
          const { files: list, skipped } = files.enumerateFiles(dh)
          if (list.length === 0) throw new Error('同步范围内没有文件')
          const cfgRoot = gits.configRoot(repoDir)
          // 旧版按实例分目录的布局（backup/<instanceId>/）一次性清理
          await fsP.rm(join(repoDir, 'backup'), { recursive: true, force: true }).catch(() => {})
          const wanted = new Set(list.map((f) => f.path))
          // 1) 删除不在新集合里的旧文件
          const existing = await gits.readConfigFiles(repoDir, { withData: false })
          for (const old of existing) {
            if (!wanted.has(old.path)) await fsP.rm(old.abs, { force: true }).catch(() => {})
          }
          // 2) 写入/更新文件
          const manifestFiles = []
          for (const f of list) {
            const data = await fsP.readFile(f.abs)
            manifestFiles.push({ path: f.path, size: data.length, sha1: files.sha1(data) })
            const target = join(cfgRoot, ...f.path.split('/'))
            const resolvedTarget = resolve(target)
            if (!resolvedTarget.startsWith(resolve(cfgRoot) + sep)) throw new Error(`路径越界：${f.path}`)
            await fsP.mkdir(join(resolvedTarget, '..'), { recursive: true })
            await fsP.writeFile(resolvedTarget, data, f.path === '.credentials.yaml' ? { mode: 0o600 } : undefined)
          }
          // 3) manifest：语义对比（忽略 createdAt / host / 推送者），内容相同则保留旧 manifest → 整轮 noChanges
          const branch = branchOf(eff)
          const manifest = {
            ...files.buildManifest({
              kind: 'repo', instanceId: state.instanceId, host: hostname(),
              pluginVersion: PLUGIN_VERSION, files: manifestFiles,
            }),
            branch,
          }
          const semantic = (m) => JSON.stringify({ files: m.files, includeCredentials: m.includeCredentials, branch: m.branch })
          const manifestPath = join(cfgRoot, 'manifest.json')
          let oldManifest = null
          try { oldManifest = JSON.parse(await fsP.readFile(manifestPath, 'utf8')) } catch { /* 首次 */ }
          if (!oldManifest || semantic(oldManifest) !== semantic(manifest)) {
            await fsP.mkdir(cfgRoot, { recursive: true })
            await fsP.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
          }
          const result = await gits.commitAndPush({
            binary: eff.gitBinary, dir: repoDir, branch, authEnv,
            message: `config(${branch}): ${manifest.files.length} files @ ${hostname()} ${new Date().toISOString()}`,
          })
          // 同步成功：给这个提交打同步标签并记下「本机对应的云端版本」（内容没变时 HEAD 就是上次那个提交，标签复用）
          const sync = await recordSyncVersion(eff, authEnv, 'push', { message: `dsh-mm-config sync: ${manifest.files.length} files @ ${hostname()}` })
          state.lastPushAt = sync.at
          state.lastResult = { kind: 'push', ok: true, at: state.lastPushAt, branch, commit: result.commit || sync.commit, noChanges: result.noChanges === true, fileCount: manifest.files.length, skipped: skipped.length, tag: sync.tag }
          await persistState()
          return { ...result, commit: result.commit || sync.commit, branch, fileCount: manifest.files.length, skipped, tag: sync.tag, tagError: sync.tagError }
        } catch (e) {
          state.lastResult = { kind: 'push', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
          await persistState()
          throw e
        }
      })
    }

    /** 从当前分支恢复：config/ 回写本地（写前 pre-restore 安全快照）。 */
    async function runPull() {
      return withRepoLock(async (eff, authEnv) => {
        try {
          const branch = branchOf(eff)
          await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch, authEnv })
          const r = await applyRemoteConfig('pre-restore')
          if (!r) throw new Error(`云端分支「${branch}」还没有配置，先推送一次`)
          // 恢复后本机 == 云端 HEAD：记下这个版本（旧版插件推的提交没有标签，就在这里补上）
          const sync = await recordSyncVersion(eff, authEnv, 'pull')
          state.lastPullAt = sync.at
          state.lastResult = { kind: 'pull', ok: true, at: state.lastPullAt, written: r.written.length, total: r.total, safetySnapshot: r.safetySnapshot, tag: sync.tag }
          await persistState()
          return { ...r, tag: sync.tag, tagError: sync.tagError }
        } catch (e) {
          state.lastResult = { kind: 'pull', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
          await persistState()
          throw e
        }
      })
    }

    // ── 智能合并（合并会话）──
    // 「推送 / 恢复」之外的第三种方式：不覆盖任何一方，而是让助手把两份配置合起来。
    // 发起时：把本机 / 云端两个版本（以及三方合并的基准，如果有）拷进一个合并工作区，创建一个无工作区的
    // 会话（不加入任何 Workspace；cwd 指向合并工作区——会话里的文件工具只能写 cwd 之内；创造模式 preset
    // 「cordis」），两份配置的路径随首条消息传进会话。
    // dsh-mm-config 给这个会话提供两个工具：apply（应用配置 = 写入镜像仓库 + git 提交，不推送）与 sync
    // （同步 = 推送 + 打同步标签 + 把合并结果回写本机）。工具注册时按会话过滤（when），执行时再校验一次：
    // 只在这个合并会话里存在——仅此对话生效。绑定关系记在 state 里，重启后同一个会话仍能继续合并。
    const mergeRootDir = join(dataDir, 'merge')
    const MERGE_SESSIONS_MAX = 30
    /** 合并会话：sessionId → { mergeId, dirs, repo, branch }。这个集合就是「仅此对话生效」的凭据。 */
    const activeMergeSessions = new Map()
    /** 合并工具是否注册成功；失败原因给界面（按钮禁用并说明）。 */
    let mergeTools = { ok: false, reason: '尚未注册' }

    function mergeDirs(mergeId) {
      if (!/^m-[a-z0-9]+-[0-9a-f]{6}$/.test(String(mergeId || ''))) throw new Error('mergeId 非法')
      const root = join(mergeRootDir, mergeId)
      return { root, local: join(root, 'local'), remote: join(root, 'remote'), base: join(root, 'base'), merged: join(root, 'merged') }
    }

    /** 从 state 恢复合并会话绑定：合并工作区还在（没被清理）才有效。 */
    function restoreMergeSessions() {
      const saved = state.mergeSessions && typeof state.mergeSessions === 'object' ? state.mergeSessions : {}
      for (const [sessionId, rec] of Object.entries(saved)) {
        if (!rec || !/^m-[a-z0-9]+-[0-9a-f]{6}$/.test(String(rec.mergeId || ''))) continue
        const dirs = mergeDirs(rec.mergeId)
        if (fsSync.existsSync(dirs.root)) activeMergeSessions.set(sessionId, sessionRecord(rec.mergeId, rec))
      }
    }

    const sessionRecord = (mergeId, rec) => ({ mergeId, dirs: mergeDirs(mergeId), repo: rec.repo || null, branch: rec.branch || null, remoteHead: rec.remoteHead || null })

    /** 登记一个合并会话（含它合并的是哪个仓库的哪个分支、依据的云端版本）；超过上限时丢掉最早的，其目录之后可被清理。 */
    async function bindMergeSession(sessionId, { mergeId, repo, branch, remoteHead }) {
      activeMergeSessions.set(sessionId, sessionRecord(mergeId, { repo, branch, remoteHead }))
      const saved = { ...(state.mergeSessions || {}), [sessionId]: { mergeId, repo, branch, remoteHead, at: new Date().toISOString() } }
      const oldest = Object.entries(saved).sort((a, b) => String(a[1].at).localeCompare(String(b[1].at)))
      for (const [id] of oldest.slice(0, Math.max(0, oldest.length - MERGE_SESSIONS_MAX))) { delete saved[id]; activeMergeSessions.delete(id) }
      state.mergeSessions = saved
      await persistState()
    }

    /** 启动清理：仍被某个合并会话引用的目录保留；其余按名字时间序只保留最近 N 份。 */
    async function pruneMergeDirs(keep = 10) {
      restoreMergeSessions()
      const entries = await fsP.readdir(mergeRootDir).catch(() => [])
      const referenced = new Set([...activeMergeSessions.values()].map((s) => s.mergeId))
      const ids = entries.filter((e) => /^m-/.test(e) && !referenced.has(e)).sort()
      for (const old of ids.slice(0, Math.max(0, ids.length - keep))) {
        await fsP.rm(join(mergeRootDir, old), { recursive: true, force: true }).catch(() => {})
      }
    }
    pruneMergeDirs().catch(() => {})

    async function writeMergeFile(root, rel, data) {
      const target = join(root, ...String(rel).split('/'))
      const resolvedTarget = resolve(target)
      if (!resolvedTarget.startsWith(resolve(root) + sep)) throw new Error(`路径越界：${rel}`)
      await fsP.mkdir(join(resolvedTarget, '..'), { recursive: true })
      await fsP.writeFile(resolvedTarget, data)
    }

    /** 工具调用方（when / execute 里的 agent）→ 合并会话的记录本身（可在上面记 apply 的提交信息）；不是合并会话返回 null。agent.id 即会话 id。 */
    const mergeSessionOf = (agent) => {
      const id = agent && String(agent.id || (agent.session && agent.session.id) || '')
      const rec = id && activeMergeSessions.get(id)
      return rec ? Object.assign(rec, { id }) : null
    }

    /** 某个版本的叫法：有同步标签用标签，否则用短提交号。 */
    const versionLabel = (commit, tag) => tag || (commit ? String(commit).slice(0, 7) : '未知')

    /** 目录下全部常规文件的 (path, sha1) 签名，按路径排序（用来判断两个目录树内容是否相同）。 */
    function treeSigs(root) {
      const out = []
      const walk = (abs, rel, depth) => {
        if (depth > 8) return
        let entries
        try { entries = fsSync.readdirSync(abs, { withFileTypes: true }) } catch { return }
        for (const ent of entries) {
          const childAbs = join(abs, ent.name)
          const childRel = rel ? rel + '/' + ent.name : ent.name
          if (ent.isDirectory()) walk(childAbs, childRel, depth + 1)
          else if (ent.isFile()) out.push({ path: childRel, sha1: files.sha1(fsSync.readFileSync(childAbs)) })
        }
      }
      walk(root, '', 0)
      out.sort((a, b) => (a.path < b.path ? -1 : 1))
      return out
    }
    const sameSigs = (a, b) => a.length === b.length && a.every((x, i) => x.path === b[i].path && x.sha1 === b[i].sha1)

    /**
     * 合并会话的首条消息：两份配置（和基准）的路径 + 版本信息 + 合并规则 + 两个工具的用法
     * （apply 提交 → 向用户汇报并询问是否同步 → 同意后 sync）。
     */
    function mergePrompt({ branch, dirs, localCount, remoteCount, base, baseCount, remoteVersion, localVersion }) {
      const lines = [
        '请帮我合并两份 DeepSeek Harness（dsh）配置，并把合并结果提交到云端。这是配置管理插件 dsh-mm-config 的「智能合并」发起的任务，本对话里有它提供的两个专属工具（见文末）。',
        '',
        '## 两份配置在哪里',
        '目录布局相同：里面的相对路径就是文件在 dsh 配置目录（~/.dsh）下的相对路径。',
        `- 本机版本  local/ ：${dirs.local}（${localCount} 个文件）`,
        `- 云端版本  remote/：${dirs.remote}（${remoteCount} 个文件；分支 ${branch}）`,
      ]
      if (base) lines.push(`- 共同基准  base/  ：${dirs.base}（${baseCount} 个文件）`)
      else lines.push('- 没有可用的共同基准（这份本机配置不是从云端某个已知版本改出来的，或记录已失效），只能对比两侧做两方合并。')
      lines.push(`- 合并结果  merged/：${dirs.merged}（目前是空目录，把最终结果写到这里）`, '',
        '## 版本信息',
        `- 云端当前版本：${remoteVersion}`,
        `- 本机上次同步到的版本：${localVersion}`)
      if (base) lines.push('- 共同基准就是本机上次同步到的那个版本。')
      lines.push('', '## 怎么合并')
      lines.push(base
        ? [
            '这是三方合并：base/ 是两侧分开时的样子。',
            '- 本机在此之后的改动 = local/ 相对 base/ 的差异；云端在此之后的改动 = remote/ 相对 base/ 的差异。',
            '- 结果 = base/ + 两侧改动的并集：只在一侧改过的内容直接采用；两侧都改了同一个文件时，把两边的改动都保留下来（按语义合并），只有改到同一处、无法并存时才需要取舍。',
            '- 一侧删掉、另一侧没动的文件不保留；一侧新增的文件保留。',
          ].join('\n')
        : [
            '这是两方合并：没有基准可比。',
            '- 两侧都有的文件按语义合并，尽量保留两边的内容；只在一侧存在的文件保留。',
          ].join('\n'))
      lines.push(
        '- YAML / JSON 这类结构化配置按键合并，不要直接拼接文本；pnpm-lock.yaml 这类锁文件不要手工拼接，以本机版本（local/）为准。',
        `- merged/ 就是最终结果的完整文件集合：要保留的文件都必须写进 ${dirs.merged}；不写的文件视为删除。`,
        '- local/、remote/、base/ 只是参照，不要修改它们。',
        '- 配置里可能有 .credentials.yaml（凭据库）等敏感文件：只保留两侧已有内容的并集，不要凭空编造条目。',
        '',
        '## 合并完之后',
        '1. 调用 dsh_mm_config_merge_apply：它把 merged/ 应用为这个分支的配置并做一次 git 提交（不推送）。',
        '2. 向我汇报合并结果：保留 / 修改 / 删除了哪些文件、关键取舍是什么。',
        '3. 问我是否同步到云端。只有在我明确同意之后，才调用 dsh_mm_config_merge_sync：它把合并结果推送到云端并打上同步标签，再把合并结果写回本机配置（写之前自动拍安全快照）。我同意之前不要调用它。',
      )
      return lines.join('\n')
    }

    /**
     * 准备合并工作区（仓库锁内：ensureRepo 已把镜像对齐到远端分支）：本机副本 + 云端副本 + 三方合并基准 + 首条消息。
     * 基准 = 本机上次同步到的版本（state.lastSync，见「同步版本标签」）的 config/，该提交得还在云端分支的历史里才拿得到。
     * 两种无需合并的情况直接拦下并告诉用户该点哪个按钮：云端自那以后没变（结果 = 本机，直接推送）、
     * 本机自那以后没变（结果 = 云端，直接恢复）。
     */
    async function runMergeBegin() {
      return withRepoLock(async (eff, authEnv) => {
        const branch = branchOf(eff)
        const remoteFiles = await gits.readConfigFiles(repoDir)
        if (remoteFiles.length === 0) throw new Error(`云端分支「${branch}」还没有配置：先推送一次，再合并`)
        const { files: list } = files.enumerateFiles(dh)
        if (list.length === 0) throw new Error('同步范围内没有文件')
        const remoteHead = (await gits.gitExec(eff.gitBinary, ['rev-parse', '--verify', '--quiet', `origin/${branch}`], repoDir).catch(() => '')).trim()
        const localVersion = localSyncVersion(eff)
        const knownBase = !!(localVersion && /^[0-9a-f]{40}$/.test(String(localVersion.commit || '')) && remoteHead
          && await gits.isAncestor({ binary: eff.gitBinary, dir: repoDir, ancestor: localVersion.commit, commit: remoteHead }))
        if (knownBase && localVersion.commit === remoteHead) {
          throw httpError(409, `云端自本机上次同步（${versionLabel(localVersion.commit, localVersion.tag)}）之后没有变化，无需合并：直接「推送」即可。`, { code: 'MERGE_NOT_NEEDED', reason: 'remote-unchanged' })
        }

        const mergeId = 'm-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex')
        const dirs = mergeDirs(mergeId)
        await fsP.rm(dirs.root, { recursive: true, force: true }).catch(() => {})
        const tags = await gits.remoteTags({ binary: eff.gitBinary, url: eff.repoUrl, authEnv, branch }).catch((e) => {
          ctx.logger.warn(`dsh-mm-config: 读取远端同步标签失败（首条消息里改用短提交号）: ${e && e.message}`)
          return []
        })
        const tagOf = (commit) => (tags.find((t) => t.commit === commit) || {}).name
        let base = null
        let baseCount = 0
        if (knownBase) {
          try {
            baseCount = await gits.exportTree({ binary: eff.gitBinary, dir: repoDir, treeIsh: `${localVersion.commit}:config`, destDir: dirs.base, indexFile: join(dirs.root, '.export.index') })
            // config/manifest.json 是插件写给云端仓库的清单，不属于配置本身：基准里只留配置文件（与 local/、remote/ 同布局）
            if (fsSync.existsSync(join(dirs.base, 'manifest.json'))) {
              await fsP.rm(join(dirs.base, 'manifest.json'), { force: true })
              baseCount -= 1
            }
            // 本机自上次同步后一行没改：合并结果就等于云端，不必劳烦助手
            if (sameSigs(localFileSigs(), treeSigs(dirs.base))) {
              await fsP.rm(dirs.root, { recursive: true, force: true }).catch(() => {})
              throw httpError(409, `本机自上次同步（${versionLabel(localVersion.commit, localVersion.tag)}）之后没有变化，无需合并：直接「恢复」即可。`, { code: 'MERGE_NOT_NEEDED', reason: 'local-unchanged' })
            }
            base = { commit: localVersion.commit, tag: tagOf(localVersion.commit) || localVersion.tag || null, count: baseCount }
          } catch (e) {
            if (e && e.status === 409) throw e
            ctx.logger.warn(`dsh-mm-config: 导出合并基准失败（按无基准合并）: ${e && e.message}`)
          }
        }
        for (const f of list) await writeMergeFile(dirs.local, f.path, fsSync.readFileSync(f.abs))
        for (const f of remoteFiles) await writeMergeFile(dirs.remote, f.path, f.data)
        await fsP.mkdir(dirs.merged, { recursive: true })
        const prompt = mergePrompt({
          branch, dirs, localCount: list.length, remoteCount: remoteFiles.length, base, baseCount,
          remoteVersion: versionLabel(remoteHead, tagOf(remoteHead)),
          localVersion: localVersion ? versionLabel(localVersion.commit, localVersion.tag) : '没有记录',
        })
        return { mergeId, dirs, prompt, base, localCount: list.length, remoteCount: remoteFiles.length, branch, repo: eff.repoUrl, remoteHead }
      })
    }

    /** 宿主的会话控制器（core seam）：智能合并靠它在进程内创建会话、发首条消息。不可用时返回 null。 */
    const sessionControllerOf = () => {
      const svc = typeof ctx.get === 'function' ? ctx.get('sessionController') : null
      return svc && typeof svc.create === 'function' && typeof svc.prompt === 'function' ? svc : null
    }
    /** 智能合并对界面是否可用（工具注册成功 + 宿主能建会话）；不可用时带原因。 */
    const mergeSupport = () => {
      if (!mergeTools.ok) return { supported: false, reason: mergeTools.reason }
      if (!sessionControllerOf()) return { supported: false, reason: '宿主没有 sessionController 服务，无法创建合并会话' }
      return { supported: true, reason: null }
    }

    /**
     * 发起智能合并：准备合并工作区（同步队列 + 仓库锁内）→ 创建无工作区的创造模式会话 → 登记为合并会话 →
     * 改个看得懂的标题 → 把两份配置的路径（首条消息）发进去。会话相关调用走宿主的 sessionController（进程内直接调用）。
     */
    async function startMerge(body) {
      // 工具没注册成功就不开这个会话：助手在里面没法应用 / 同步，只会白跑一趟
      const support = mergeSupport()
      if (!support.supported) throw new Error(`无法发起智能合并：${support.reason}`)
      const prep = await withSyncLock(() => runMergeBegin())
      const svc = sessionControllerOf()
      if (!svc) throw new Error('宿主没有可用的 sessionController 服务，无法创建合并会话')
      let sessionId
      try {
        // 无工作区：不传 workspaceId（不加入任何 Workspace）；cwd = 合并工作区（会话里的文件工具只能写 cwd 之内）
        sessionId = String((await svc.create({ cwd: prep.dirs.root, agentPreset: 'cordis' }) || {}).sessionId || '')
      } catch (e) {
        const available = e && e.details && Array.isArray(e.details.available) ? e.details.available.join(', ') : ''
        throw new Error(`创建合并会话失败：${e && e.message || e}${available ? `（可用的预设：${available}）` : ''}`)
      }
      if (!sessionId) throw new Error('宿主没有返回合并会话的 id')
      await bindMergeSession(sessionId, prep)
      const title = String(body && body.title || '').trim().slice(0, 120)
      if (title && typeof svc.rename === 'function') {
        await svc.rename({ sessionId, title }).catch((e) => ctx.logger.warn(`dsh-mm-config: 合并会话改名失败: ${e && e.message}`))
      }
      try {
        await svc.prompt({ requestId: 'dsh-mm-config-merge-' + crypto.randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: prep.prompt }] }, new AbortController().signal)
      } catch (e) {
        throw new Error(`合并会话已创建，但首条消息发送失败：${e && e.message || e}。可以在侧栏「未分组」里打开它继续。`)
      }
      state.lastResult = { kind: 'merge-begin', ok: true, at: new Date().toISOString(), branch: prep.branch, sessionId }
      await persistState()
      return { ...prep, sessionId }
    }

    /** 读取 merged/ 文件集（manifest.json 由插件生成，不取 agent 写的；路径安全 + 上限）。 */
    async function readMergeTree(root) {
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
            if (!rel && ent.name === 'manifest.json') continue
            if (!files.sanitizeRelPath(childRel)) throw new Error(`merged 里有非法路径：${childRel}`)
            const data = await fsP.readFile(childAbs)
            if (data.length > 5 * 1024 * 1024) throw new Error(`merged 文件过大（>5MB）：${childRel}`)
            if (out.length >= 2000) throw new Error('merged 文件数超过上限（2000）')
            out.push({ path: childRel, data, size: data.length, sha1: files.sha1(data) })
          }
        }
      }
      await walk(root, '', 0)
      out.sort((a, b) => (a.path < b.path ? -1 : 1))
      return out
    }

    /** 合并会话仍然对着当前的同步目标（仓库 + 分支）吗？发起之后用户若换了仓库 / 分支，这次合并就不能再落下去。 */
    function assertMergeTarget(sess, eff) {
      if ((!sess.repo || sess.repo === eff.repoUrl) && (!sess.branch || sess.branch === branchOf(eff))) return
      throw new Error(`这次合并是为分支「${sess.branch || '?'}」准备的，而当前的同步目标已经变了：请切回原来的分支 / 仓库，或重新发起合并`)
    }

    /**
     * 云端在合并期间有没有新改动。仓库锁前置刚把镜像对齐到远端，origin/<分支> 就是最新的云端；
     * 它和发起合并时不一样，说明合并所依据的云端版本已经过时——落下去会盖掉别人的新改动，必须重新发起。
     */
    async function assertRemoteUnchanged(sess, eff) {
      if (!sess.remoteHead) return
      const now = (await gits.gitExec(eff.gitBinary, ['rev-parse', '--verify', '--quiet', `origin/${branchOf(eff)}`], repoDir).catch(() => '')).trim()
      if (now && now !== sess.remoteHead) throw new Error('云端配置在合并期间有了新的改动，这次的合并结果已经过时：请回到配置管理页重新发起合并')
    }

    /**
     * 把一棵文件树镜像进仓库 config/（config/ 里不在集合内的文件删除）+ 写 manifest（内容没变时保留旧 manifest，整轮才算无改动）。不提交。
     * at：manifest 的 createdAt（给定时固定）——同一份合并结果重复落盘得到完全相同的文件树，提交才是同一个。
     */
    async function mirrorConfigTree(eff, tree, { at } = {}) {
      const cfgRoot = gits.configRoot(repoDir)
      const wanted = new Set(tree.map((f) => f.path))
      for (const old of await gits.readConfigFiles(repoDir, { withData: false })) {
        if (!wanted.has(old.path)) await fsP.rm(old.abs, { force: true }).catch(() => {})
      }
      const manifestFiles = []
      for (const f of tree) {
        if (!files.sanitizeRelPath(f.path)) throw new Error(`路径非法：${f.path}`)
        manifestFiles.push({ path: f.path, size: f.data.length, sha1: files.sha1(f.data) })
        const resolvedTarget = resolve(join(cfgRoot, ...f.path.split('/')))
        if (!resolvedTarget.startsWith(resolve(cfgRoot) + sep)) throw new Error(`路径越界：${f.path}`)
        await fsP.mkdir(join(resolvedTarget, '..'), { recursive: true })
        await fsP.writeFile(resolvedTarget, f.data, f.path === '.credentials.yaml' ? { mode: 0o600 } : undefined)
      }
      const branch = branchOf(eff)
      const manifest = {
        ...files.buildManifest({
          kind: 'repo', instanceId: state.instanceId, host: hostname(),
          pluginVersion: PLUGIN_VERSION, files: manifestFiles,
        }),
        ...(at ? { createdAt: at } : {}),
        branch,
      }
      const semantic = (m) => JSON.stringify({ files: m.files, includeCredentials: m.includeCredentials, branch: m.branch })
      const manifestPath = join(cfgRoot, 'manifest.json')
      let oldManifest = null
      try { oldManifest = JSON.parse(await fsP.readFile(manifestPath, 'utf8')) } catch { /* 首次 */ }
      if (!oldManifest || semantic(oldManifest) !== semantic(manifest)) {
        await fsP.mkdir(cfgRoot, { recursive: true })
        await fsP.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
      }
      return manifest
    }

    /**
     * apply 工具：merged/ → 镜像仓库 config/（镜像语义）+ manifest + git 提交（不推送）。可重复调用：每次都以 merged/ 当前内容为准。
     * 提交是确定性的——同样的 merged/ 内容 + 同样的说明 → 同一个提交（时间也固定在第一次）：sync 时即使镜像已被
     * 对齐回远端、提交被重建，推上去的仍然是用户在这里看到过的那一个。
     */
    async function runMergeApply(args, exec) {
      const sess = mergeSessionOf(exec && exec.agent)
      if (!sess) throw new Error('该工具只在智能合并会话里可用')
      const note = String(args && args.note || '').trim().replace(/\s+/g, ' ').slice(0, 200)
      return withSyncLock(() => withRepoLock(async (eff, authEnv) => {
        assertMergeTarget(sess, eff)
        await assertRemoteUnchanged(sess, eff)
        const mergedFiles = await readMergeTree(sess.dirs.merged)
        if (mergedFiles.length === 0) throw new Error('merged/ 目录还是空的：先把合并结果写进 merged/，再调用本工具')
        const branch = branchOf(eff)
        const message = `config(${branch}): smart merge${note ? ' — ' + note : ''} (${mergedFiles.length} files @ ${hostname()})`
        const at = sess.apply && sess.apply.message === message ? sess.apply.at : new Date().toISOString()
        sess.apply = { message, at, fileCount: mergedFiles.length }
        const manifest = await mirrorConfigTree(eff, mergedFiles, { at })
        const c = await gits.commitChanges({ binary: eff.gitBinary, dir: repoDir, branch, message, dates: at })
        state.lastResult = { kind: 'merge', phase: 'apply', ok: true, at: new Date().toISOString(), branch, commit: c.commit || null, noChanges: c.noChanges === true, fileCount: manifest.files.length, sessionId: sess.id }
        await persistState()
        return { ok: true, committed: c.committed === true, noChanges: c.noChanges === true, commit: c.commit || '', fileCount: manifest.files.length, branch }
      }))
    }

    /**
     * sync 工具：把合并结果同步出去 = 推送云端 + 打同步标签 + 记录版本 + 把同一份合并结果回写本机（两侧就此一致）。
     * 镜像每次都先被仓库锁前置对齐到远端，apply 的提交可能已被别的操作（刷新 / 推送 / 恢复）对齐掉：这里以 merged/
     * 为准重新落一遍——文件树、说明、时间都与 apply 相同，重建出来的就是同一个提交；提交还在的话则什么都不用做。
     */
    async function runMergeSync(args, exec) {
      const sess = mergeSessionOf(exec && exec.agent)
      if (!sess) throw new Error('该工具只在智能合并会话里可用')
      return withSyncLock(() => withRepoLock(async (eff, authEnv) => {
        assertMergeTarget(sess, eff)
        await assertRemoteUnchanged(sess, eff)
        const mergedFiles = await readMergeTree(sess.dirs.merged)
        if (mergedFiles.length === 0) throw new Error('merged/ 目录是空的：合并结果不见了，请重新发起合并')
        const branch = branchOf(eff)
        const message = (sess.apply && sess.apply.message) || `config(${branch}): smart merge (${mergedFiles.length} files @ ${hostname()})`
        const at = (sess.apply && sess.apply.at) || new Date().toISOString()
        const manifest = await mirrorConfigTree(eff, mergedFiles, { at })
        await gits.commitChanges({ binary: eff.gitBinary, dir: repoDir, branch, message, dates: at })
        await gits.pushBranch({ binary: eff.gitBinary, dir: repoDir, branch, authEnv })
        const sync = await recordSyncVersion(eff, authEnv, 'merge', { message: `dsh-mm-config smart merge: ${manifest.files.length} files @ ${hostname()}` })
        // 云端已是合并结果：把同一份结果写回本机（写前 pre-merge 安全快照；profile 组合文件热生效）
        let local = { written: 0, safetySnapshot: '', error: '' }
        try {
          let safety = null
          try { safety = await saveSnapshot('pre-merge') } catch (e) { ctx.logger.warn(`dsh-mm-config: 合并回写前快照失败: ${e && e.message}`) }
          const r = await applyWithHmr(mergedFiles, files.planApply(dh, mergedFiles))
          local = { written: r.written.length, safetySnapshot: safety && safety.name || '', error: '', hmr: r.hmr }
        } catch (e) { local.error = String(e && e.message || e) }
        state.lastResult = { kind: 'merge', phase: 'sync', ok: true, at: sync.at, branch, commit: sync.commit || null, tag: sync.tag, tagError: sync.tagError || null, fileCount: manifest.files.length, written: local.written, applyError: local.error || null, sessionId: sess.id }
        await persistState()
        invalidateCache(['sync', 'branches'])
        clearUpdateNotice({ resetDismissed: true })
        return { ok: true, pushed: true, commit: sync.commit || '', tag: sync.tag, branch, fileCount: manifest.files.length, appliedFiles: local.written, safetySnapshot: local.safetySnapshot, applyError: local.error }
      }))
    }

    /**
     * 合并会话专属工具（仅此对话生效）：通过 ctx.tools.include() 引入按 Agent 过滤的注册表（DSH >= 0.2.3-alpha.2，
     * 旧宿主回退 register(def, { when })）——只有发起合并的那个会话才解析得出它，其它会话既看不到声明也派发不到；
     * execute 里再按会话校验一次。
     * output.schema 只能用宿主支持的 JSON Schema 子集，且返回值的每个键都要声明（additionalProperties: false）。
     * 注册失败（宿主没有 tools 服务 / 定义不被接受）不能拖垮整个插件：记下原因，界面据此禁用「智能合并」。
     */
    function registerMergeTools() {
      const toolsSvc = typeof ctx.get === 'function' ? ctx.get('tools') : null
      if (!toolsSvc || (typeof toolsSvc.include !== 'function' && typeof toolsSvc.register !== 'function')) {
        mergeTools = { ok: false, reason: '宿主没有 tools 服务' }
        ctx.logger.warn('dsh-mm-config: 宿主没有 tools 服务，智能合并不可用')
        return
      }
      const onlyMergeSession = ({ agent }) => !!mergeSessionOf(agent)
      const applyDef = {
        name: 'dsh_mm_config_merge_apply',
        description: '【智能合并】应用配置：把合并结果目录 merged/ 里的完整文件集合应用为当前云同步分支的配置——写入配置仓库（merged/ 里没有的文件视为删除）并做一次 git 提交，不推送。只在智能合并会话里可用；merged/ 为空会报错。可重复调用，每次都以 merged/ 当前内容为准重新提交。',
        host: 'independent',
        parameters: {
          type: 'object',
          properties: { note: { type: 'string', description: '提交说明（一句话：这次合并保留了什么、取舍了什么）' } },
        },
        output: {
          schema: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              committed: { type: 'boolean', description: '是否产生了新的提交' },
              noChanges: { type: 'boolean', description: 'merged/ 与云端配置完全一致，没有可提交的改动' },
              commit: { type: 'string', description: '提交短哈希；没有新提交时为空串' },
              fileCount: { type: 'number', description: '合并结果包含的文件数' },
              branch: { type: 'string', description: '提交所在的分支' },
            },
            required: ['ok', 'committed', 'noChanges', 'commit', 'fileCount', 'branch'],
            additionalProperties: false,
          },
          render: (args, value) => [{ type: 'text', text: value && value.committed
            ? `已把 merged/ 应用为配置并提交 ${value.commit}（${value.fileCount} 个文件，分支 ${value.branch}），尚未推送。请向我汇报合并结果并询问是否同步；我同意后再调用 dsh_mm_config_merge_sync。`
            : 'merged/ 与云端配置完全一致，没有产生提交：两侧没有需要合并的差异。把这个结论告诉我即可，不需要同步。' }],
        },
        execute: (args, exec) => runMergeApply(args, exec),
      }
      const syncDef = {
        name: 'dsh_mm_config_merge_sync',
        description: '【智能合并】同步：把合并结果推送到云端并打上同步标签，同时把合并结果写回本机配置（写之前自动拍安全快照）。只在智能合并会话里可用，且要先调用过 dsh_mm_config_merge_apply、并在用户明确同意同步之后才能调用。',
        host: 'independent',
        parameters: { type: 'object', properties: {} },
        output: {
          schema: {
            type: 'object',
            properties: {
              ok: { type: 'boolean' },
              pushed: { type: 'boolean' },
              commit: { type: 'string', description: '云端现在的提交短哈希' },
              tag: { oneOf: [{ type: 'string' }, { type: 'null' }], description: '这次同步的版本标签；打标签失败时为 null' },
              branch: { type: 'string' },
              fileCount: { type: 'number', description: '同步到云端的文件数' },
              appliedFiles: { type: 'number', description: '写回本机时实际改动的文件数' },
              safetySnapshot: { type: 'string', description: '写回本机前拍的安全快照名；没有则为空串' },
              applyError: { type: 'string', description: '写回本机失败的原因；成功时为空串' },
            },
            required: ['ok', 'pushed', 'commit', 'tag', 'branch', 'fileCount', 'appliedFiles', 'safetySnapshot', 'applyError'],
            additionalProperties: false,
          },
          render: (args, value) => [{ type: 'text', text: value && value.pushed
            ? `已同步：云端分支 ${value.branch} 现在是提交 ${value.commit || '-'}${value.tag ? `，版本标签 ${value.tag}` : ''}。`
              + (value.applyError
                ? `但合并结果写回本机失败：${value.applyError}——请到「设置 → 配置管理」点「恢复」把云端配置拉回本机。`
                : `本机配置也已更新为合并结果（改动 ${value.appliedFiles} 个文件${value.safetySnapshot ? `，安全快照 ${value.safetySnapshot}` : ''}）。`)
            : '推送没有完成，请把报错告诉我。' }],
        },
        execute: (args, exec) => runMergeSync(args, exec),
      }
      try {
        if (typeof toolsSvc.include === 'function') {
          const defs = [applyDef, syncDef]
          const byName = new Map(defs.map((d) => [d.name, d]))
          const mergeRegistry = {
            get(name, scope) {
              if (scope !== undefined && !mergeSessionOf(scope)) return undefined
              return byName.get(name)
            },
            getAll(scope) {
              if (scope === undefined) return defs
              return mergeSessionOf(scope) ? defs : []
            },
          }
          const disposeTools = toolsSvc.include(mergeRegistry)
          ctx.effect(() => () => { disposeTools() }, 'dsh-mm-config: merge tools')
        } else {
          const disposeApply = toolsSvc.register(applyDef, { when: onlyMergeSession })
          const disposeSync = toolsSvc.register(syncDef, { when: onlyMergeSession })
          ctx.effect(() => () => { disposeApply(); disposeSync() }, 'dsh-mm-config: merge tools')
        }
        mergeTools = { ok: true, reason: null }
      } catch (e) {
        mergeTools = { ok: false, reason: `注册合并工具失败：${e && e.message || e}` }
        ctx.logger.warn(`dsh-mm-config: ${mergeTools.reason}`)
      }
    }
    registerMergeTools()

    // ── 分支操作（直接读写真实 Git 分支）──

    async function runBranchList(eff, authEnv) {
      const remote = await gits.remoteBranches({ binary: eff.gitBinary, url: eff.repoUrl, authEnv })
      const cur = branchOf(eff)
      return { branches: branches.listBranches(remote, cur), current: cur }
    }

    async function runBranchPreview(body, eff, authEnv) {
      const target = String(body.branch || '').trim()
      if (!target) throw new Error('请选择要切换到的分支')
      const same = target === branchOf(eff)
      const syncState = await computeSyncState(eff, authEnv)
      let hasTarget = true
      if (!same) {
        try { await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: target, authEnv }) } catch (e) { if (isGitFetchFailure(e)) throw e; hasTarget = false }
      }
      let plan = null
      let total = 0
      if (hasTarget) {
        const remoteFiles = await gits.readConfigFiles(repoDir)
        total = remoteFiles.length
        if (total > 0) plan = annotatePlan(files.planApply(dh, remoteFiles))
      }
      return { branch: target, same, unsynced: syncState, hasTarget, hasBackup: total > 0, total, plan }
    }

    function assertGate(eff, syncState, body) {
      if (syncState.synced || body.discardLocal === true) return
      throw httpError(409, gateMessage(eff, syncState), { code: 'UNSYNCED', unsynced: true, sync: syncState })
    }

    async function runBranchSwitch(body, eff, authEnv) {
      const target = String(body.branch || '').trim()
      if (!target) throw new Error('请选择要切换到的分支')
      if (target === branchOf(eff)) throw new Error(`「${target}」已经是当前分支`)
      const syncState = await computeSyncState(eff, authEnv)
      assertGate(eff, syncState, body)
      let hasTarget = true
      try { await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: target, authEnv }) } catch (e) { if (isGitFetchFailure(e)) throw e; hasTarget = false }
      const applied = hasTarget ? await applyRemoteConfig('pre-switch') : null
      await persistSettings({ branch: target }, [])
      // 回写了目标分支的配置 → 本机 == 目标分支 HEAD，记下版本；目标分支没有配置（本地保持不变）→ 这个分支上没有版本可记
      if (applied) await recordSyncVersion(eff, authEnv, 'switch', { branch: target })
      else state.lastSync = null
      state.lastResult = { kind: 'switch', ok: true, at: new Date().toISOString(), branch: target, applied: !!applied, safetySnapshot: applied && applied.safetySnapshot || null }
      await persistState()
      return { ok: true, branch: target, hasTarget, applied, tag: applied ? state.lastSync.tag : undefined, tagError: applied ? state.lastSync.tagError : undefined }
    }

    async function runBranchCreate(body, eff, authEnv) {
      const name = String(body.name || '').trim()
      const invalid = branches.validateBranchName(name)
      if (invalid) throw new Error(invalid)
      const from = String(body.from || '').trim() || branchOf(eff)
      const same = from === branchOf(eff)
      const remote = await gits.remoteBranches({ binary: eff.gitBinary, url: eff.repoUrl, authEnv })
      if (name === branchOf(eff) || remote.includes(name)) throw new Error(`分支「${name}」已存在，请直接切换`)
      if (!same) {
        const syncState = await computeSyncState(eff, authEnv)
        assertGate(eff, syncState, body)
      }
      const created = await gits.createBranchFrom({ binary: eff.gitBinary, dir: repoDir, from, to: name, authEnv })
      const applied = !same && created.fromRemote ? await applyRemoteConfig('pre-switch') : null
      await persistSettings({ branch: name }, [])
      // 版本记录跟着分支走：回写了新分支的配置 → 本机 == 新分支 HEAD；
      // 基于当前分支且本机原本就与当前分支同步 → 新分支起点就是同一个提交，本机仍然等于它；其余情况这个分支上没有版本可记
      const prev = same && created.fromRemote ? localSyncVersion(eff) : null
      const head = prev ? (await gits.gitExec(eff.gitBinary, ['rev-parse', 'HEAD'], repoDir).catch(() => '')).trim() : ''
      if (applied || (prev && head === prev.commit)) await recordSyncVersion(eff, authEnv, 'create', { branch: name })
      else state.lastSync = null
      state.lastResult = { kind: 'create', ok: true, at: new Date().toISOString(), branch: name, pushed: created.pushed, applied: !!applied }
      await persistState()
      return { ok: true, branch: name, from, ...created, applied }
    }

    // ── 仓库（GitHub REST）──

    function parseFullName(raw) {
      const s = String(raw || '').trim()
      if (!/^[\w.-]+\/[\w.-]+$/.test(s)) throw new Error('仓库全名非法（应为 owner/repo）')
      return s
    }

    /** 公开仓库闸门：提醒 + 显式确认。 */
    function assertRepoPolicy(repo, allowPublic) {
      if (repo.private) return
      if (allowPublic !== true) {
        throw httpError(403, '这是一个公开仓库：配置含机器配置与插件设置，推送到公开仓库会导致信息泄露。确认要使用请再次确认。', { code: 'PUBLIC_REPO', repo })
      }
    }

    async function selectOAuthRepo(eff, provider, fullName, allowPublic) {
      const repo = await tokensByProvider[provider].request((token) => oauth.getRepo(token.accessToken, fullName, provider))
      if (!repo) throw new Error(`仓库 ${fullName} 不存在或不可见`)
      assertRepoPolicy(repo, allowPublic)
      const same = repo.fullName.toLowerCase() === String(eff.repoFullName || '').toLowerCase()
      await persistSettings({
        mode: provider, repoUrl: gits.providerCloneUrl(provider, repo.fullName), repoFullName: repo.fullName,
        repoPrivate: repo.private, branch: same ? branchOf(eff) : branches.DEFAULT_BRANCH,
        allowUnverifiedHost: false,
      }, [])
      return repo
    }

    // ── 缓存的现算 / 刷新 / 读取 ────────────────────────────────────────────

    /** 各缓存项的现算。失败抛错；「远端分支不存在」属于合法的「尚未推送」，不算失败。 */
    async function computeCacheData(key, provider = 'github') {
      if (key === 'repos') {
        return tokensByProvider[provider].request(async (token) => ({
          repos: await oauth.listRepos(token.accessToken, provider),
          login: token.user && token.user.login || '',
          defaultRepoName: DEFAULT_REPO_NAME,
        }))
      }
      return withSyncLock(() => withRepoLock(async (eff, authEnv) => {
        if (key === 'branches') { requireOAuthSyncConfig(eff); return runBranchList(eff, authEnv) }
        const s = await computeSyncState(eff, authEnv)
        if (s.neverPushed && s.reason && !/couldn't find remote ref|Remote branch .* not found/i.test(s.reason)) throw new Error(s.reason)
        return { ...s, branch: branchOf(eff) }
      }))
    }

    /** 该缓存项目前是否适用（没配置同步方式 / GitHub 未选仓库时不算）。 */
    function cacheApplicable(key) {
      const eff = currentSettings()
      if (!eff.mode || !eff.repoUrl) return false
      if (key === 'repos') return oauth.isProvider(eff.mode)
      if (key === 'branches') return oauth.isProvider(eff.mode) && !!eff.repoFullName
      return true
    }

    /** 缓存键：仓库列表按托管方区分（repos:github / repos:gitee）。 */
    const cacheKeyOf = (key, provider) => (key === 'repos' ? `repos:${provider || 'github'}` : key)
    function invalidateCache(keys = CACHE_KEYS) {
      for (const k of keys) {
        if (k === 'repos') { for (const existing of [...cache.keys()]) if (existing.startsWith('repos')) cache.delete(existing) }
        else cache.delete(k)
      }
    }

    // ── 远端更新提醒（SSE 推送给前端浮层；默认关闭，开启后在刷新检测到远端有新提交时提醒）──
    const sseClients = new Set()
    let pendingUpdateNotice = null // { repo, branch, commit, added, changed, removed, total, at }
    let dismissedUpdate = null     // { repo, branch, commit }

    function writeSse(res, event, data) {
      try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) } catch { sseClients.delete(res) }
    }
    function broadcastUpdateNotice() {
      for (const res of [...sseClients]) writeSse(res, 'update-notice', { notice: pendingUpdateNotice })
    }
    function setPendingUpdateNotice(next) {
      const keyOf = (n) => (n ? `${n.repo}|${n.branch}|${n.commit}|${n.at}` : '')
      const changed = keyOf(pendingUpdateNotice) !== keyOf(next)
      pendingUpdateNotice = next || null
      if (changed) broadcastUpdateNotice()
    }
    function clearUpdateNotice({ resetDismissed = false } = {}) {
      if (resetDismissed) dismissedUpdate = null
      setPendingUpdateNotice(null)
    }
    function evaluateUpdateNotice(eff, data, { manual = false } = {}) {
      if (!eff.notifyRemoteUpdate || !data || !data.remoteUpdated || !data.remoteHead) {
        setPendingUpdateNotice(null)
        return null
      }
      const repo = eff.repoFullName || eff.repoUrl || ''
      const branch = data.branch || branchOf(eff)
      const commit = data.remoteHead
      // 自动刷新：同一远端提交已忽略过则不重复弹出；手动点 ⟳ 刷新时重新提醒
      if (!manual && dismissedUpdate && dismissedUpdate.repo === repo && dismissedUpdate.branch === branch && dismissedUpdate.commit === commit) {
        return null
      }
      if (manual) dismissedUpdate = null
      const added = (data.added || []).length
      const changed = (data.changed || []).length
      const removed = (data.removed || []).length
      const notice = { repo, branch, commit, added, changed, removed, total: added + changed + removed, at: Date.now() }
      setPendingUpdateNotice(notice)
      return notice
    }
    const ssePing = setInterval(() => {
      for (const res of [...sseClients]) { try { res.write(': ping\n\n') } catch { sseClients.delete(res) } }
    }, 30000)
    ssePing.unref?.()
    ctx.effect(() => () => {
      clearInterval(ssePing)
      for (const res of [...sseClients]) { try { res.end() } catch { /* ignore */ } }
      sseClients.clear()
    }, 'dsh-mm-config: sse clients')

    /** 现算一项并写入缓存；失败时保留旧数据、记录错误与尝试时间（okAt 保留上次成功查询的时间）。 */
    async function refreshCache(key, provider, { manual = false } = {}) {
      const prev = cache.get(cacheKeyOf(key, provider))
      const at = Date.now()
      try {
        const data = await computeCacheData(key, provider)
        cache.set(cacheKeyOf(key, provider), { data, at, okAt: at, error: null })
        if (key === 'sync') evaluateUpdateNotice(currentSettings(), data, { manual })
      } catch (e) {
        cache.set(cacheKeyOf(key, provider), { data: prev && prev.data || null, at, okAt: prev && prev.okAt || null, error: e })
      }
      return cache.get(cacheKeyOf(key, provider))
    }

    /** 刷新全部适用的缓存项（定时器 / 启动预热 / 手动「全部刷新」）；同一时刻只跑一轮。 */
    function refreshCacheAll() {
      if (cacheRefreshing) return cacheRefreshing
      cacheRefreshing = (async () => {
        for (const key of CACHE_KEYS) if (cacheApplicable(key)) await refreshCache(key, oauth.isProvider(currentSettings().mode) ? currentSettings().mode : 'github')
      })().finally(() => { cacheRefreshing = null })
      return cacheRefreshing
    }

    /** 读缓存：有且未要求强制 → 直接给（带 cachedAt / refreshError）；否则现算。没有可用数据时抛出原错误。 */
    async function serveCache(key, force, provider = 'github') {
      const hit = !force && cache.get(cacheKeyOf(key, provider))
      if (hit && hit.data) {
        const extra = key === 'sync' ? { updateNotice: pendingUpdateNotice, refreshedAt: hit.okAt || hit.at } : {}
        return { ...hit.data, ...extra, cachedAt: hit.at, refreshError: hit.error ? String(hit.error.message || hit.error) : null }
      }
      const entry = await refreshCache(key, provider, { manual: force })
      if (!entry.data) throw entry.error || new Error('缓存刷新失败')
      const extra = key === 'sync' ? { updateNotice: pendingUpdateNotice, refreshedAt: entry.okAt || entry.at } : {}
      return { ...entry.data, ...extra, cachedAt: entry.at, refreshError: entry.error ? String(entry.error.message || entry.error) : null }
    }

    function scheduleCacheTimer() {
      if (cacheTimer) { clearInterval(cacheTimer); cacheTimer = null }
      if (!currentSettings().autoRefresh) return
      cacheTimer = setInterval(() => { void refreshCacheAll() }, currentSettings().refreshIntervalMin * 60 * 1000)
      cacheTimer.unref?.()
    }
    scheduleCacheTimer()
    // 启动预热：配置好同步后稍后在后台算一遍，用户打开设置页时直接有缓存可用
    const cacheWarmup = setTimeout(() => { if (currentSettings().autoRefresh) void refreshCacheAll() }, 15000)
    cacheWarmup.unref?.()
    ctx.effect(() => () => { if (cacheTimer) clearInterval(cacheTimer); clearTimeout(cacheWarmup) }, 'dsh-mm-config: cache timer')

    /** 给界面的托管方状态（GitHub / Gitee 同形；Gitee 多出 authMode / 中转服务状态 / 直连 secretConfigured / callbackUrl）。 */
    async function providerStatus(provider) {
      const eff = currentSettings()
      const app = resolveClientId(eff, provider)
      const gh = await tokensByProvider[provider].status()
      const out = {
        appConfigured: !!app.clientId,
        appSource: app.source,
        defaultRepoName: DEFAULT_REPO_NAME,
        authorized: gh.authorized,
        user: githubUser(gh.user),
        refreshable: gh.refreshable,
        tokenExpiresAt: gh.expiresAt,
        flow: flowFor(provider).status(),
      }
      if (provider === 'gitee') {
        const conn = resolveGiteeConnectUrl(eff)
        const probe = connectProbeCache && connectProbeCache.url === conn.url ? connectProbeCache : null
        out.authMode = giteeAuthModeOf(eff)
        out.connectConfigured = !!conn.url
        out.connectUrlSource = conn.source
        out.connectTokenConfigured = !!(await giteeConnectToken())
        out.connectReachable = probe ? probe.reachable : null
        out.connectProbeError = probe ? probe.error : null
        out.connectProbedAt = probe ? probe.checkedAt : null
        out.secretConfigured = !!(await giteeSecret())
        out.callbackUrl = oauth.giteeRedirectUri()
      }
      return out
    }

    /** HTTP 路由准入：DSH >= 0.2.2-rc.2 由 WebServer 按 auth:'required' 完成来源检查与认证并传入 peer，管理接口要求 owner Peer；旧宿主回退 connection.requestRejection。 */
    function admitRequest(req, peer) {
      if (peer !== undefined) {
        return peer && peer.principal && peer.principal.kind === 'owner' ? undefined : 403
      }
      if (ctx.connection && typeof ctx.connection.requestRejection === 'function') {
        return ctx.connection.requestRejection(req)
      }
      if (ctx.connection && typeof ctx.connection.admit === 'function') {
        const res = ctx.connection.admit(req)
        if (!res || 'rejection' in res) return (res && res.rejection) || 401
        return res.peer && res.peer.principal && res.peer.principal.kind === 'owner' ? undefined : 403
      }
      return 401
    }

    // ── HTTP API ──
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: '/dsh-mm-config/api',
      auth: 'required',
      handler: async (req, res, peer) => {
        // 与其它 host 路由一致的信任栅栏：Host/Origin 检查 + 浏览器认证 + owner Peer 校验
        const rejection = admitRequest(req, peer)
        if (rejection !== undefined) {
          res.writeHead(rejection, { 'cache-control': 'no-store' })
          res.end()
          return
        }
        const fail = (e, status) => sendJson(res, status || (e && e.status) || 400, { error: String(e && e.message || e), code: e && e.code, ...((e && e.detail) || {}) })
        try {
          const url = new URL(req.url || '/', 'http://dsh.local')
          const path = url.pathname.replace(/\/+$/, '')
          const q = url.searchParams
          const P = '/dsh-mm-config/api'

          // ── 状态 / 设置 ──
          if (req.method === 'GET' && path === P + '/status') {
            await stateLoaded
            const eff = currentSettings()
            const gitRec = await readCred(CRED.git)
            const syncEntry = cache.get('sync')
            sendJson(res, 200, {
              instanceId: state.instanceId,
              dshHome: dh,
              gitAvailable: await gits.gitAvailable(eff.gitBinary),
              repoDir,
              repoExists: await gits.isGitRepo(eff.gitBinary, repoDir).catch(() => false),
              settings: eff,
              branch: branchOf(eff),
              hasGitToken: !!(gitRec && gitRec.kind === 'grant' && gitRec.payload && gitRec.payload.token),
              // 托管方状态（GitHub / Gitee 同形）：刷新令牌在手 → 访问令牌到期会自动续期；tokenExpiresAt 为空 = 不过期的令牌
              github: await providerStatus('github'),
              gitee: await providerStatus('gitee'),
              credentialsAvailable: !!credentials,
              cache: {
                autoRefresh: eff.autoRefresh === true,
                intervalMin: eff.refreshIntervalMin,
                entries: Object.fromEntries(CACHE_KEYS.map((k) => {
                  const e = cache.get(cacheKeyOf(k, oauth.isProvider(eff.mode) ? eff.mode : 'github'))
                  return [k, e ? { at: e.at, ok: !!e.data && !e.error, error: e.error ? String(e.error.message || e.error) : null } : null]
                })),
              },
              lastPushAt: state.lastPushAt,
              lastPullAt: state.lastPullAt,
              // 本机配置上次同步到的云端版本（分支 / 提交 / 同步标签）；换了仓库或分支后旧记录不再适用
              lastSync: state.lastSync || null,
              // 从远端查询刷新的时间 & 远端当前分支最新版本的创建时间（来自最近一次成功的远端查询缓存）
              lastRefreshedAt: (syncEntry && syncEntry.okAt) || null,
              remoteLatestAt: (syncEntry && syncEntry.data && syncEntry.data.remoteHeadAt) || null,
              updateNotice: pendingUpdateNotice,
              // 智能合并是否可用（需要合并工具注册成功 + 宿主能创建会话）；不可用时给出原因
              merge: { ...mergeSupport(), sessions: activeMergeSessions.size },
              lastResult: state.lastResult,
              syncRunning: syncCurrent !== null,
              persist: lastPersist,
              schemaKind,
              provider: eff.repoUrl ? (gits.parseRepoUrl(eff.repoUrl) || { kind: 'generic' }) : null,
            })
            return
          }

          if (req.method === 'PUT' && path === P + '/settings') {
            const body = await readJsonBody(req)
            const patch = {}
            const cleared = []
            const ignored = []
            for (const key of Object.keys(DEFAULT_SETTINGS)) {
              if (body[key] === undefined) continue
              if (body[key] === null) { cleared.push(key); continue }
              if (typeof body[key] === typeof DEFAULT_SETTINGS[key]) patch[key] = body[key]
              else ignored.push(key)
            }
            if (patch.giteeConnectUrl !== undefined && patch.giteeConnectUrl.trim() !== '') {
              try { patch.giteeConnectUrl = oauth.normalizeConnectUrl(patch.giteeConnectUrl) } catch (e) { fail(e); return }
            }
            if (Object.keys(patch).length === 0 && cleared.length === 0) {
              sendJson(res, 200, { ok: false, nothing: true, ignored })
              return
            }
            const result = await persistSettings(patch, cleared)
            sendJson(res, 200, { ok: true, saved: Object.keys(patch), cleared, ignored, ...result })
            return
          }

          if (req.method === 'GET' && path === P + '/events') {
            res.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache, no-transform',
              'connection': 'keep-alive',
              'x-accel-buffering': 'no',
            })
            sseClients.add(res)
            req.on('close', () => { sseClients.delete(res) })
            writeSse(res, 'update-notice', { notice: pendingUpdateNotice })
            return
          }

          if (req.method === 'POST' && path === P + '/update-notice/dismiss') {
            const body = await readJsonBody(req)
            const cur = pendingUpdateNotice
            const repo = String(body.repo || (cur && cur.repo) || '')
            const branch = String(body.branch || (cur && cur.branch) || '')
            const commit = String(body.commit || (cur && cur.commit) || '')
            if (commit) dismissedUpdate = { repo, branch, commit }
            if (!cur || !commit || (cur.commit === commit && cur.branch === branch && cur.repo === repo)) {
              setPendingUpdateNotice(null)
            }
            sendJson(res, 200, { ok: true })
            return
          }

          // ── 托管方登录：GitHub 走 Device Flow；Gitee 按 giteeAuthMode 走中转单点登录或本机回环回调。?provider=gitee，缺省 github ──
          const provider = oauth.isProvider(q.get('provider')) ? q.get('provider') : 'github'
          if (req.method === 'POST' && path === P + '/oauth/begin') {
            try {
              // resume=1：只取回进行中流程的授权页地址（设置页刷新后「打开授权页」按钮靠它恢复），不发起新流程
              if (q.get('resume') === '1') {
                const flow = flowFor(provider)
                sendJson(res, 200, { ok: true, provider, ...(typeof flow.resume === 'function' ? flow.resume() : flow.status()) })
                return
              }
              const eff = currentSettings()
              if (provider === 'gitee' && giteeAuthModeOf(eff) === 'connect') {
                const conn = resolveGiteeConnectUrl(eff)
                if (!conn.url) throw new Error('应用服务器不可连')
                if (!(await giteeConnectToken())) throw new Error('尚未填写鉴权 Token，请先在下方填写')
                let result
                try {
                  result = await giteeConnectFlow.begin()
                  connectProbeCache = { url: conn.url, reachable: true, version: '', checkedAt: Date.now(), error: null }
                } catch (e) {
                  if (e && e.code === 'CONNECT_UNREACHABLE') {
                    connectProbeCache = { url: conn.url, reachable: false, version: '', checkedAt: Date.now(), error: e.message || '应用服务器不可连' }
                  }
                  throw e
                }
                sendJson(res, 200, { ok: true, provider, ...result })
                return
              }
              const app = resolveClientId(eff, provider)
              if (!app.clientId) throw new Error(`未配置 ${oauth.providerOf(provider).label} 应用的 Client ID（内置常量为空，且未设置环境变量）`)
              if (provider === 'gitee' && !(await giteeSecret())) throw new Error('尚未填写 Gitee 应用的 Client Secret（换令牌与续期都必须带它），请先在下方填写')
              const result = await flowFor(provider).begin(app.clientId)
              sendJson(res, 200, { ok: true, provider, ...result })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/oauth/status') {
            const gh = await tokensByProvider[provider].status()
            sendJson(res, 200, {
              provider,
              authorized: gh.authorized,
              user: githubUser(gh.user),
              refreshable: gh.refreshable,
              tokenExpiresAt: gh.expiresAt,
              flow: flowFor(provider).status(),
            })
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/cancel') {
            if (provider === 'gitee') { giteeConnectFlow.cancel(); giteeLoopbackFlow.cancel() }
            else flowFor(provider).cancel()
            sendJson(res, 200, { ok: true })
            return
          }

          // 手动完成 Gitee 直连回环登录：仅直连模式（direct）需要；中转模式（connect）由服务端自动完成
          if (req.method === 'POST' && path === P + '/oauth/callback') {
            try {
              const flow = flowFor(provider)
              if (typeof flow.completeManually !== 'function') {
                const msg = provider === 'gitee'
                  ? '当前 Gitee 使用中转单点登录模式，浏览器授权后会自动完成，无需手动粘贴回调地址'
                  : `只有 Gitee 登录需要回调（${oauth.providerOf(provider).label} 走设备码）`
                throw new Error(msg)
              }
              const body = await readJsonBody(req)
              sendJson(res, 200, { ok: true, provider, ...(await flow.completeManually(body)) })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/logout') {
            await deleteCred(TOKEN_KEY[provider]())
            if (provider === 'gitee') { giteeConnectFlow.cancel(); giteeLoopbackFlow.cancel() }
            else flowFor(provider).cancel()
            await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false, branch: branches.DEFAULT_BRANCH, allowUnverifiedHost: false }, [])
            sendJson(res, 200, { ok: true })
            return
          }

          // Gitee Client Secret（直连模式）：只写不读回（凭据库），状态接口只报「已配置」
          if (req.method === 'PUT' && path === P + '/oauth/gitee/secret') {
            try {
              const body = await readJsonBody(req)
              const secret = String(body.secret || '').trim()
              if (!secret) throw new Error('Client Secret 不能为空')
              await writeCred(CRED.giteeSecret, { secret, savedAt: Date.now() })
              sendJson(res, 200, { ok: true })
            } catch (e) { fail(e) }
            return
          }
          if (req.method === 'POST' && path === P + '/oauth/gitee/secret/clear') {
            await deleteCred(CRED.giteeSecret)
            sendJson(res, 200, { ok: true })
            return
          }

          // Gitee 中转服务鉴权 Token（connect 模式）：只写不读回（凭据库），状态接口只报「已配置」
          if (req.method === 'PUT' && path === P + '/oauth/gitee/connect-token') {
            try {
              const body = await readJsonBody(req)
              const token = String(body.token || '').trim()
              if (!token) throw new Error('鉴权 Token 不能为空')
              await writeCred(CRED.giteeConnectToken, { token, savedAt: Date.now() })
              sendJson(res, 200, { ok: true })
            } catch (e) { fail(e) }
            return
          }
          if (req.method === 'POST' && path === P + '/oauth/gitee/connect-token/clear') {
            await deleteCred(CRED.giteeConnectToken)
            giteeConnectFlow.cancel()
            sendJson(res, 200, { ok: true })
            return
          }
          // 自动探测 Gitee 应用服务器连通性（?refresh=1 强制重新探测）；不暴露内置地址 IP
          if (req.method === 'GET' && path === P + '/oauth/gitee/connect/probe') {
            try {
              const r = await probeGiteeConnectServer({ force: q.get('refresh') === '1' })
              sendJson(res, 200, { ok: true, reachable: r.reachable, version: r.version, checkedAt: r.checkedAt, error: r.error })
            } catch (e) { fail(e) }
            return
          }
          // 校验 Gitee 中转服务连通性、Token 有效性及服务端 Gitee 应用是否已就绪
          if (req.method === 'POST' && path === P + '/oauth/gitee/connect/test') {
            try {
              const body = await readJsonBody(req)
              const eff = currentSettings()
              const customUrl = String(body.url || '').trim()
              const conn = resolveGiteeConnectUrl(eff)
              const connectUrl = customUrl || conn.url
              const connectToken = String(body.token || '').trim() || (await giteeConnectToken())
              const insecureTls = typeof body.insecureTls === 'boolean' ? body.insecureTls : eff.giteeConnectInsecureTls === true
              const certSha256 = customUrl ? '' : connectCertSha256For(eff)
              const info = await oauth.verifyGiteeConnect({ connectUrl, connectToken, insecureTls, certSha256 })
              connectProbeCache = { url: connectUrl, reachable: true, version: info.version || '', checkedAt: Date.now(), error: null }
              sendJson(res, 200, { ok: true, ...info })
            } catch (e) {
              if (e && e.code === 'CONNECT_UNREACHABLE') {
                const eff = currentSettings()
                connectProbeCache = { url: resolveGiteeConnectUrl(eff).url, reachable: false, version: '', checkedAt: Date.now(), error: e.message || '应用服务器不可连' }
              }
              fail(e)
            }
            return
          }

          if (req.method === 'GET' && path === P + '/oauth/repos') {
            try {
              sendJson(res, 200, { ok: true, ...(await serveCache('repos', q.get('refresh') === '1', provider)) })
            } catch (e) { fail(e) }
            return
          }

          // 仓库存在性检查：不带 owner 时默认落在登录用户名下（默认 dsh-mm-config-repo）
          if (req.method === 'GET' && path === P + '/oauth/repos/check') {
            try {
              const raw = String(q.get('name') || '').trim()
              if (!raw) throw new Error('请输入仓库名')
              const r = await tokensByProvider[provider].request(async (token) => {
                const fullName = raw.includes('/') ? raw : `${token.user && token.user.login || ''}/${raw}`.replace(/^\//, '')
                if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) throw new Error('仓库名只允许字母、数字、- _ .，形如 owner/repo 或 repo')
                const repo = await oauth.getRepo(token.accessToken, fullName, provider)
                return { fullName, exists: !!repo, repo, canCreate: !repo }
              })
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // 创建仓库：默认私有
          if (req.method === 'POST' && path === P + '/oauth/repos/create') {
            try {
              const body = await readJsonBody(req)
              const createProvider = oauth.isProvider(body.provider) ? body.provider : provider
              const isPrivate = body.isPrivate !== false
              const repo = await tokensByProvider[createProvider].request((token) => oauth.createRepo(token.accessToken, {
                owner: String(body.owner || '').trim(), name: String(body.name || '').trim(), isPrivate,
                login: token.user && token.user.login || '',
              }, createProvider))
              if (!repo || !repo.fullName) throw new Error(`${oauth.providerOf(createProvider).label} 未返回仓库信息`)
              invalidateCache(['repos'])
              sendJson(res, 200, { ok: true, repo })
            } catch (e) { fail(e) }
            return
          }

          // 选择仓库：公开仓库需 allowPublic 显式确认；换仓库时分支重置为 main
          if (req.method === 'POST' && path === P + '/repo/select') {
            try {
              const body = await readJsonBody(req)
              const selectProvider = oauth.isProvider(body.provider) ? body.provider : oauth.isProvider(currentSettings().mode) ? currentSettings().mode : 'github'
              const repo = await selectOAuthRepo(currentSettings(), selectProvider, parseFullName(body.fullName), body.allowPublic === true)
              sendJson(res, 200, { ok: true, repo, repoUrl: gits.providerCloneUrl(selectProvider, repo.fullName) })
            } catch (e) { fail(e) }
            return
          }

          // ── 普通 Git 仓库（URL + token）──
          if (req.method === 'POST' && path === P + '/repo/connect') {
            const body = await readJsonBody(req)
            const repoUrl = String(body.repoUrl || '').trim()
            const branch = String(body.branch || '').trim() || 'main'
            const isFile = /^file:\/\//i.test(repoUrl)
            if (!isFile && !/^https?:\/\//i.test(repoUrl)) { fail(new Error('只支持 http(s):// 或 file:// 仓库地址')); return }
            const parsed = gits.parseRepoUrl(repoUrl)
            const knownHost = isFile || (parsed && parsed.kind === 'github')
            if (!knownHost && body.allowUnverifiedHost !== true) {
              fail(new Error('无法校验该托管方的仓库私有性；如确认风险请勾选「我已了解风险」后再保存'))
              return
            }
            const eff = currentSettings()
            if (!(await gits.gitAvailable(eff.gitBinary))) { fail(new Error('找不到 git 可执行文件')); return }
            // token：传了新值就更新；没传沿用已存
            if (typeof body.token === 'string' && body.token !== '') {
              await writeCred(CRED.git, { token: body.token, username: body.username || '', savedAt: Date.now() })
            }
            const rec = await readCred(CRED.git)
            const tokenPayload = rec && rec.kind === 'grant' ? rec.payload : null
            const username = (typeof body.username === 'string' && body.username) || (tokenPayload && tokenPayload.username) || gits.gitUsernameForUrl(repoUrl)
            try {
              const refs = await gits.testRemote({
                binary: eff.gitBinary, url: repoUrl,
                authEnv: gits.authEnvFor(tokenPayload && tokenPayload.token, username),
              })
              await persistSettings({ mode: 'url', repoUrl, branch, repoFullName: '', repoPrivate: false, allowUnverifiedHost: !knownHost, gitUsername: username }, [])
              sendJson(res, 200, { ok: true, refs, provider: parsed })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/repo/disconnect') {
            await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false, branch: branches.DEFAULT_BRANCH, allowUnverifiedHost: false }, [])
            sendJson(res, 200, { ok: true })
            return
          }

          // 清除 URL 模式保存的令牌（凭据只能覆盖不能删会带来困惑，补上显式清除）
          if (req.method === 'POST' && path === P + '/repo/token/clear') {
            await deleteCred(CRED.git)
            invalidateCache()
            sendJson(res, 200, { ok: true })
            return
          }

          // ── 同步 ──
          // 状态检查走缓存：打开设置页不再现算；?refresh=1 强制刷新（各处的 ⟳ 按钮）
          if (req.method === 'POST' && path === P + '/sync/check') {
            try {
              sendJson(res, 200, { ok: true, ...(await serveCache('sync', q.get('refresh') === '1')) })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/sync/push') {
            try {
              const r = await withSyncLock(() => runPush())
              invalidateCache(['sync', 'branches'])
              clearUpdateNotice({ resetDismissed: true })
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // 从当前分支恢复：先看回写计划
          if (req.method === 'GET' && path === P + '/sync/preview') {
            try {
              const r = await withSyncLock(() => withRepoLock(async (eff, authEnv) => {
                await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: branchOf(eff), authEnv })
                const remoteFiles = await gits.readConfigFiles(repoDir)
                return { branch: branchOf(eff), plan: remoteFiles.length ? annotatePlan(files.planApply(dh, remoteFiles)) : null, total: remoteFiles.length }
              }))
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/sync/pull') {
            try {
              const r = await withSyncLock(() => runPull())
              invalidateCache(['sync', 'branches'])
              clearUpdateNotice({ resetDismissed: true })
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // ── 智能合并：准备合并工作区 → 创建无工作区的创造模式会话 → 把两份配置的路径发进去；返回 sessionId 供界面跳转 ──
          if (req.method === 'POST' && path === P + '/merge/begin') {
            const body = await readJsonBody(req)
            try {
              const r = await startMerge(body)
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // ── 分支（GitHub / Gitee 模式直接列出与切换远端分支；url 模式保留自由填写的 branch）──
          if (req.method === 'POST' && path === P + '/branch/list') {
            try {
              sendJson(res, 200, { ok: true, ...(await serveCache('branches', q.get('refresh') === '1')) })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/branch/preview') {
            const body = await readJsonBody(req)
            try {
              const r = await withSyncLock(() => withRepoLock((eff, authEnv) => { requireOAuthSyncConfig(eff); return runBranchPreview(body, eff, authEnv) }))
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          if ((req.method === 'POST' && path === P + '/branch/switch') || (req.method === 'POST' && path === P + '/branch/create')) {
            const body = await readJsonBody(req)
            const create = path.endsWith('/create')
            try {
              const r = await withSyncLock(() => withRepoLock((eff, authEnv) => {
                requireOAuthSyncConfig(eff)
                return create ? runBranchCreate(body, eff, authEnv) : runBranchSwitch(body, eff, authEnv)
              }))
              invalidateCache(['sync', 'branches'])
              clearUpdateNotice({ resetDismissed: true })
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // ── 诊断 ──
          if (req.method === 'GET' && path === P + '/diag') {
            await stateLoaded
            sendJson(res, 200, {
              schemaKind, schemasterySource: schemasterySource || null, schemasteryError: lastSchemasteryError || null,
              settingsNs: SETTINGS_NS,
              descriptorVisible: !!readDescriptor(),
              documentPath: (ctx.settings && ctx.settings.documentPath) || null,
              lastPersist, settingsFile,
              fileSettingsKeys: Object.keys(fileSettings),
              dataDir, state,
            })
            return
          }

          // ── 跨设备配置导出 / 导入（仅模块配置，不含实际同步文件与任何凭据）──
          if (req.method === 'POST' && path === P + '/config/export') {
            try {
              const body = await readJsonBody(req)
              if (body.passphrase !== undefined && typeof body.passphrase !== 'string') throw new Error('密钥必须是字符串')
              const r = transfer.exportConfig(currentSettings(), { passphrase: body.passphrase, pluginVersion: PLUGIN_VERSION })
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }
          if (req.method === 'POST' && path === P + '/config/import') {
            try {
              const body = await readJsonBody(req)
              if (body.passphrase !== undefined && typeof body.passphrase !== 'string') throw new Error('密钥必须是字符串')
              const r = transfer.importConfig(String(body.text || ''), { passphrase: body.passphrase })
              if (body.preview === true) {
                sendJson(res, 200, { ok: true, preview: true, schemaVersion: r.schemaVersion, pluginVersion: r.pluginVersion, exportedAt: r.exportedAt, config: r.config })
                return
              }
              // 导入 = 用导出端模块配置覆盖本机对应设置；凭据与同步内容不随配置流转，导入后在新设备登录鉴权即可同步
              const patch = {}
              for (const k of transfer.EXPORTABLE_KEYS) {
                if (r.config[k] !== undefined) patch[k] = r.config[k]
              }
              const result = await persistSettings(patch, [])
              flowManager.cancel()
              giteeConnectFlow.cancel()
              giteeLoopbackFlow.cancel()
              sendJson(res, 200, { ok: true, schemaVersion: r.schemaVersion, pluginVersion: r.pluginVersion, exportedAt: r.exportedAt, settings: currentSettings(), ...result })
            } catch (e) { fail(e) }
            return
          }

          sendJson(res, 404, { error: 'not found' })
        } catch (e) {
          fail(e, 500)
        }
      },
    }), 'dsh-mm-config: http api')

    // Device Flow 轮询随插件卸载停止
    ctx.effect(() => () => flowManager.close(), 'dsh-mm-config: device flow')
  },
}
