/**
 * dsh-mm-config — Host 插件主入口。
 *
 * 能力：
 *  - 配置备份导出（zip 下载）/ 备份导入（预览 → 确认回写，写前自动安全快照）
 *  - 本地快照（滚动保留 N 份）
 *  - 云同步：
 *      · GitHub：基于插件内置的、已申请的 OAuth App 做 Device Flow 登录（无需 Client Secret），
 *        登录后由引导配置选择仓库（默认 dsh-mm-config-repo，不存在可一键创建，默认私有）
 *        与应用场景（场景 ↔ 分支：main / release/<场景名>，默认 main），之后可随时修改。
 *        切换场景前，若本地配置尚未同步，必须先「同步」或「放弃」本地配置。
 *      · 仓库布局：场景分支的 config/ 目录就是这份配置本身，多台设备同步同一份；
 *        没有「云端实例」概念。
 *      · 普通 Git 仓库（URL + token）：自建/未知托管方的通用接入。
 *
 * 形态（与 dsh-mm-sync 同源、经真机验证的约定）：
 *  - CJS 插件：module.exports = { name, inject, Config, apply }
 *  - 设置：模块顶层导出 volatile Config（宿主自动生成设置文档），写走
 *    ctx.settings.update()（持久化进 profile patch）；自持 settings.json 兜底
 *    （宿主写回失败时保存仍跨重启生效），墓碑机制处理显式清除。
 *  - HTTP API：ctx.webServer.register({ kind:'prefix', path:'/dsh-mm-config/api' })，
 *    统一过 ctx.connection.requestRejection 信任栅栏。
 *  - 机密（GitHub token / git token）只进 ctx.credentials 记录（键为 "<scope>/<id>"，
 *    如 dsh-mm-config/github-token；modifyRecord 不校验键，写坏会让 dsh 启动失败），
 *    永不进 settings、永不进备份包（.credentials.yaml 默认排除）。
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
const scenario = require('./scenario.js')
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
  // 备份范围
  includeCredentials: false,  // 备份/同步是否包含 .credentials.yaml（默认不含）
  extraIncludes: '',          // 额外 include glob，一行一个
  extraExcludes: '',          // 额外 exclude glob，一行一个
  snapshotKeep: 30,           // 本地快照滚动保留份数
  // 云同步
  mode: '',                   // '' | 'url' | 'github'
  repoUrl: '',                // url 模式直接填；github 模式选仓库后自动写入
  repoFullName: '',           // github 模式选中的 owner/repo
  repoPrivate: false,         // 选中时校验到的私有性（仅回显）
  scenario: 'main',           // github 模式：应用场景（分支 main / release/<scenario>）
  branch: 'main',             // url 模式：分支
  gitBinary: 'git',
  gitUsername: '',            // url 模式可选；空 = 按托管方默认（github→x-access-token，其它 oauth2）
  allowUnverifiedHost: false, // 自建/未知托管方的风险显式确认
  githubClientId: '',         // 可选：覆盖内置 OAuth App 的 Client ID（Device Flow，无 secret）
  giteeClientId: '',           // 可选：覆盖内置 Gitee 应用的 Client ID（Client Secret 只存凭据库，不进设置）
  // 刷新策略：同步状态 / 场景 / 仓库列表要走 git 与 GitHub API，打开设置页不再现算——有缓存直接给，
  // 后台按间隔刷新；关闭后用各处的刷新按钮手动刷新
  autoRefresh: true,
  refreshIntervalMin: 30,     // 自动刷新间隔（分钟，5–1440）
}

function settingsSchema(S) {
  return S.object({
    includeCredentials: S.boolean(),
    extraIncludes: S.string(),
    extraExcludes: S.string(),
    snapshotKeep: S.number(),
    mode: S.string(),
    repoUrl: S.string(),
    repoFullName: S.string(),
    repoPrivate: S.boolean(),
    scenario: S.string(),
    branch: S.string(),
    gitBinary: S.string(),
    gitUsername: S.string(),
    allowUnverifiedHost: S.boolean(),
    githubClientId: S.string(),
    giteeClientId: S.string(),
    autoRefresh: S.boolean(),
    refreshIntervalMin: S.number(),
  })
}

/** 规整设置：废弃值归零、默认值补齐（兼容旧版本的 gitee 模式与缺失字段）。 */
function normalizeSettings(eff) {
  const out = { ...eff }
  if (out.mode !== 'url' && !oauth.PROVIDER_KEYS.includes(out.mode)) out.mode = ''
  if (!out.scenario) out.scenario = scenario.DEFAULT_SCENARIO
  if (!out.branch) out.branch = 'main'
  out.refreshIntervalMin = Math.min(1440, Math.max(5, Math.round(Number(out.refreshIntervalMin) || 30)))
  return out
}

/** 当前同步目标的分支：github 模式由场景决定；url 模式为自由填写的 branch。 */
function branchOf(eff) {
  return oauth.isProvider(eff.mode) ? scenario.branchForScenario(eff.scenario) : (eff.branch || 'main')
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

// 自持设置文件解析：只接受已知字段且类型一致的值
function parseSettingsFile(raw) {
  const out = {}
  let parsed
  try { parsed = JSON.parse(raw) } catch { return out }
  const config = parsed && typeof parsed === 'object' && parsed.config && typeof parsed.config === 'object' ? parsed.config : null
  if (!config) return out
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
const MAX_ZIP_BODY = 128 * 1024 * 1024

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
    buildFallbackConfig, settingsSchema, acquireLock, normalizeSettings, branchOf, resolveClientId, resolveGithubClientId, credentialKey,
    isGitAuthFailure, GIT_AUTH_FAILED, GIT_FORBIDDEN,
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

    // ── 后台缓存：同步状态 / 场景列表 / 仓库列表 ─────────────────────────────
    // 这些数据要走 git（fetch / ls-remote）或 GitHub API，慢且依赖网络：打开设置页时不再现算——有缓存
    // 直接给（带 cachedAt / refreshError），后台按设置间隔刷新；改动同步状态的操作（推送 / 恢复 / 切换 /
    // 选仓库 / 登录退出 / 改范围）使缓存失效，下一次读取现算。刷新失败时保留旧数据并记下错误。
    const CACHE_KEYS = ['sync', 'scenarios', 'repos']
    const CACHE_RELEVANT_SETTINGS = ['mode', 'repoUrl', 'repoFullName', 'scenario', 'branch', 'includeCredentials', 'extraIncludes', 'extraExcludes']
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
      const cfg = (config.config && typeof config.config === 'object') ? config.config : {}
      const base = { ...DEFAULT_SETTINGS }
      for (const key of Object.keys(base)) {
        const v = cfg[key]
        if (v === undefined || v === null) continue
        if (typeof base[key] === typeof v) base[key] = v
      }
      return base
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
      const docCfg = (doc.config && typeof doc.config === 'object') ? doc.config : {}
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
      // 同步相关设置变了 → 缓存作废（下次读取现算）；刷新策略变了 → 重排定时器
      const touched = [...Object.keys(values), ...(cleared || [])]
      if (touched.some((k) => CACHE_RELEVANT_SETTINGS.includes(k))) invalidateCache()
      if (touched.some((k) => k === 'autoRefresh' || k === 'refreshIntervalMin')) scheduleCacheTimer()
      return { fileOk, hostOk, hostError }
    }

    // ── 凭据（credentials 记录；缺席时相关端点报明确错误）──
    // 宿主要求记录键为 "<scope>/<id>"：scope = 本插件注册名，两段都须匹配 ^[a-z][a-z0-9-]*$。
    // modifyRecord 写入时不校验键、但启动加载时校验——写坏一个键会让 dsh 起不来，所以这里先验。
    const CRED = {
      token: credentialKey('github-token'),
      giteeToken: credentialKey('gitee-token'),
      giteeSecret: credentialKey('gitee-secret'), // Gitee 换令牌 / 续期都要 client_secret：只存凭据库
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
    const tokensByProvider = {}
    for (const provider of oauth.PROVIDER_KEYS) {
      const key = TOKEN_KEY[provider]()
      tokensByProvider[provider] = oauth.createTokenManager({
        provider,
        clientId: () => resolveClientId(currentSettings(), provider).clientId,
        clientSecret: provider === 'gitee' ? giteeSecret : undefined,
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

    // 登录流程：GitHub 走 Device Flow（宿主轮询 GitHub）；Gitee 走授权码 + 本机回环回调（端口固定，须在应用里登记）
    const flowManager = oauth.createDeviceFlowManager({
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (payload) => { await writeCred(CRED.token, payload); invalidateCache(['repos']) },
    })
    const giteeFlow = oauth.createLoopbackFlow({
      clientId: () => resolveClientId(currentSettings(), 'gitee').clientId,
      clientSecret: giteeSecret,
      scope: GITEE.SCOPE,
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (payload) => { await writeCred(CRED.giteeToken, payload); invalidateCache(['repos']) },
    })
    const flowFor = (provider) => (provider === 'gitee' ? giteeFlow : flowManager)
    ctx.effect(() => () => giteeFlow.close(), 'dsh-mm-config: gitee loopback flow')

    // askpass 先于任何远端 git 命令落盘
    gits.writeAskpass().catch((e) => ctx.logger.warn(`dsh-mm-config: askpass 初始化失败: ${e && e.message}`))

    // ── 备份范围 ──
    const scopeOptions = (eff) => ({
      includeCredentials: eff.includeCredentials === true,
      extraIncludes: eff.extraIncludes,
      extraExcludes: eff.extraExcludes,
    })

    async function createSnapshotZip(name, kind) {
      const eff = currentSettings()
      const { files: list, skipped } = files.enumerateFiles(dh, scopeOptions(eff))
      if (list.length === 0) throw new Error('备份范围内没有文件')
      const { buffer, manifest } = files.buildBackupZip(list, {
        kind: kind || 'snapshot',
        instanceId: state.instanceId,
        host: hostname(),
        includeCredentials: eff.includeCredentials === true,
        pluginVersion: PLUGIN_VERSION,
      })
      return { buffer, manifest, skipped }
    }

    async function saveSnapshot(name) {
      const { buffer, manifest, skipped } = await createSnapshotZip(name, 'snapshot')
      const fileName = files.snapshotFileName(name)
      await fsP.mkdir(files.snapshotsDir(), { recursive: true })
      await fsP.writeFile(join(files.snapshotsDir(), fileName), buffer)
      const eff = currentSettings()
      await files.pruneSnapshots(eff.snapshotKeep)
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

    /** 场景功能用于 GitHub / Gitee 两种托管方模式；url 模式保留自由填写的 branch。 */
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
      return withRepoLockAttempt(job, true)
    }
    /**
     * 网络层面的失败（预检不通 / 连接失败 / 传输卡死被中止）换地址重试一次：对 github.com 的干扰是按时间窗
     * 进行的，几秒后换一个地址往往就通。只重试一次，避免把真正的断网拖成漫长的等待。
     */
    async function withRepoLockAttempt(job, mayRetry) {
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
          throw httpError(401, `${label} 拒绝了本机保存的令牌（git 认证失败），且无法自动续期。请重新登录 ${label}`, { code: oauth.unauthorizedCode(eff.mode) })
        }
        if (GIT_FORBIDDEN.test(msg)) {
          throw new Error(`${label} 拒绝访问仓库 ${eff.repoFullName}（403）：当前令牌无权访问。请确认仓库存在且该账号有权限，或重新登录有权限的账号`)
        }
        const unreachable = e && e.code === 'REMOTE_UNREACHABLE'
        if (mayRetry && eff.repoUrl && (unreachable || GIT_NETWORK_FAILURE.test(msg))) {
          ctx.logger.info(`dsh-mm-config: git 网络故障，换地址重试一次: ${msg.slice(0, 120)}`)
          if (unreachable) await new Promise((r) => setTimeout(r, 3000))
          gits.invalidateNetProbe(eff.repoUrl)
          return withRepoLockAttempt(job, false)
        }
        throw e
      }
    }

    /** withRepoLock 的一轮：可达性预检 → 鉴权 env → askpass → 跨进程锁 → 镜像仓库就位 → job。git 认证失败时把所用令牌附在错误上再抛出。 */
    async function runLocked(eff, job) {
      await gitReady(eff)
      // git(libcurl) 没有连接超时：远端黑洞时 fetch 会挂到系统 SYN 重试结束。先用 8 秒 TCP 预检快速失败并给出可操作的提示，
      // 而不是让队列堵住、界面转圈几分钟后只报一句「宿主正忙」。
      await gits.assertRemoteReachable(eff.repoUrl)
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

    /** 本地备份范围内文件的 (path, sha1) 签名。 */
    function localFileSigs(eff) {
      const { files: list } = files.enumerateFiles(dh, scopeOptions(eff))
      return list.map((f) => ({ path: f.path, sha1: files.sha1(fsSync.readFileSync(f.abs)) }))
    }

    /**
     * 同步状态：把镜像仓库对齐到当前分支的远端，再与本机文件比对。
     * 远端分支不存在 / 拉不到 → neverPushed（视为未同步）；但 GitHub 认证失败要原样抛出，
     * 交给 withRepoLock 续期 / 要求重新登录，否则界面只会显示一句误导性的「尚未同步」。
     */
    async function computeSyncState(eff, authEnv) {
      const local = localFileSigs(eff)
      let remoteFiles
      try {
        await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: branchOf(eff), authEnv, skipFetch: true })
        remoteFiles = await gits.readConfigFiles(repoDir)
      } catch (e) {
        if (isGitFetchFailure(e)) throw e
        return { synced: false, neverPushed: true, reason: String(e && e.message || e), added: local.map((f) => f.path), removed: [], changed: [], localCount: local.length, remoteCount: 0 }
      }
      const remoteMap = new Map(remoteFiles.map((f) => [f.path, f.sha1]))
      const localMap = new Map(local.map((f) => [f.path, f.sha1]))
      const added = local.filter((f) => !remoteMap.has(f.path)).map((f) => f.path)
      const removed = remoteFiles.filter((f) => !localMap.has(f.path)).map((f) => f.path)
      const changed = local.filter((f) => remoteMap.has(f.path) && remoteMap.get(f.path) !== f.sha1).map((f) => f.path)
      return {
        synced: added.length === 0 && removed.length === 0 && changed.length === 0,
        neverPushed: remoteFiles.length === 0,
        reason: null,
        added, removed, changed,
        localCount: local.length,
        remoteCount: remoteFiles.length,
      }
    }

    function gateMessage(eff, sync) {
      if (sync.neverPushed) return `当前本地配置还没有同步到场景「${eff.scenario}」。切换前请先「同步」（推送到当前场景）或「放弃」本地配置。`
      const n = sync.added.length + sync.changed.length + sync.removed.length
      return `当前本地配置相对场景「${eff.scenario}」有 ${n} 处未同步的更改。切换前请先「同步」（推送到当前场景）或「放弃」本地配置。`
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
     * 用镜像仓库当前检出分支 config/ 里的配置回写本地（恢复 / 切换场景 / 继承其它场景时调用）。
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

    async function runPush() {
      return withRepoLock(async (eff, authEnv) => {
        try {
          // 场景分支的 config/ 目录 = 这份配置本身（多设备共用）：全量镜像本机备份范围内的文件。
          const { files: list, skipped } = files.enumerateFiles(dh, scopeOptions(eff))
          if (list.length === 0) throw new Error('备份范围内没有文件')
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
              includeCredentials: eff.includeCredentials === true, pluginVersion: PLUGIN_VERSION, files: manifestFiles,
            }),
            scenario: oauth.isProvider(eff.mode) ? eff.scenario : null,
            branch,
          }
          const semantic = (m) => JSON.stringify({ files: m.files, includeCredentials: m.includeCredentials, scenario: m.scenario, branch: m.branch })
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
          state.lastPushAt = new Date().toISOString()
          state.lastResult = { kind: 'push', ok: true, at: state.lastPushAt, scenario: eff.scenario, branch, commit: result.commit || null, noChanges: result.noChanges === true, fileCount: manifest.files.length, skipped: skipped.length }
          await persistState()
          return { ...result, branch, fileCount: manifest.files.length, skipped }
        } catch (e) {
          state.lastResult = { kind: 'push', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
          await persistState()
          throw e
        }
      })
    }

    /** 从当前场景分支恢复：config/ 回写本地（写前 pre-restore 安全快照）。 */
    async function runPull() {
      return withRepoLock(async (eff, authEnv) => {
        try {
          const branch = branchOf(eff)
          await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch, authEnv })
          const r = await applyRemoteConfig('pre-restore')
          if (!r) throw new Error(`云端场景「${eff.scenario}」还没有配置，先推送一次`)
          state.lastPullAt = new Date().toISOString()
          state.lastResult = { kind: 'pull', ok: true, at: state.lastPullAt, written: r.written.length, total: r.total, safetySnapshot: r.safetySnapshot }
          await persistState()
          return r
        } catch (e) {
          state.lastResult = { kind: 'pull', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
          await persistState()
          throw e
        }
      })
    }

    // ── 场景操作 ──

    async function runScenarioList(eff, authEnv) {
      const remote = await gits.remoteBranches({ binary: eff.gitBinary, url: eff.repoUrl, authEnv })
      return { scenarios: scenario.listScenariosFromBranches(remote, eff.scenario), current: eff.scenario }
    }

    async function runScenarioPreview(body, eff, authEnv) {
      const target = String(body.scenario || '').trim()
      if (!target) throw new Error('请选择要切换到的场景')
      const targetBranch = scenario.branchForScenario(target)
      const same = targetBranch === branchOf(eff)
      const syncState = await computeSyncState(eff, authEnv)
      let hasTarget = true
      if (!same) {
        try { await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: targetBranch, authEnv }) } catch (e) { if (isGitFetchFailure(e)) throw e; hasTarget = false }
      }
      let plan = null
      let total = 0
      if (hasTarget) {
        const remoteFiles = await gits.readConfigFiles(repoDir)
        total = remoteFiles.length
        if (total > 0) plan = annotatePlan(files.planApply(dh, remoteFiles))
      }
      return { scenario: target, branch: targetBranch, same, unsynced: syncState, hasTarget, hasBackup: total > 0, total, plan }
    }

    function assertGate(eff, syncState, body) {
      if (syncState.synced || body.discardLocal === true) return
      throw httpError(409, gateMessage(eff, syncState), { code: 'UNSYNCED', unsynced: true, sync: syncState })
    }

    async function runScenarioSwitch(body, eff, authEnv) {
      const target = String(body.scenario || '').trim()
      if (!target) throw new Error('请选择要切换到的场景')
      const targetBranch = scenario.branchForScenario(target)
      if (targetBranch === branchOf(eff)) throw new Error(`「${target}」已经是当前场景`)
      const syncState = await computeSyncState(eff, authEnv)
      assertGate(eff, syncState, body)
      let hasTarget = true
      try { await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: targetBranch, authEnv }) } catch (e) { if (isGitFetchFailure(e)) throw e; hasTarget = false }
      const applied = hasTarget ? await applyRemoteConfig('pre-switch') : null
      await persistSettings({ scenario: target }, [])
      state.lastResult = { kind: 'switch', ok: true, at: new Date().toISOString(), scenario: target, branch: targetBranch, applied: !!applied, safetySnapshot: applied && applied.safetySnapshot || null }
      await persistState()
      return { ok: true, scenario: target, branch: targetBranch, hasTarget, applied }
    }

    async function runScenarioCreate(body, eff, authEnv) {
      const name = String(body.name || '').trim()
      const invalid = scenario.validateScenarioName(name)
      if (invalid) throw new Error(invalid)
      const from = String(body.from || '').trim() || scenario.DEFAULT_SCENARIO
      const newBranch = scenario.branchForScenario(name)
      const fromBranch = scenario.branchForScenario(from)
      const same = fromBranch === branchOf(eff)
      const remote = await gits.remoteBranches({ binary: eff.gitBinary, url: eff.repoUrl, authEnv })
      if (remote.includes(newBranch)) throw new Error(`场景「${name}」已存在（分支 ${newBranch}），请直接切换`)
      if (!same) {
        const syncState = await computeSyncState(eff, authEnv)
        assertGate(eff, syncState, body)
      }
      const created = await gits.createBranchFrom({ binary: eff.gitBinary, dir: repoDir, from: fromBranch, to: newBranch, authEnv })
      const applied = !same && created.fromRemote ? await applyRemoteConfig('pre-switch') : null
      await persistSettings({ scenario: name }, [])
      state.lastResult = { kind: 'create', ok: true, at: new Date().toISOString(), scenario: name, branch: newBranch, pushed: created.pushed, applied: !!applied }
      await persistState()
      return { ok: true, scenario: name, branch: newBranch, from, ...created, applied }
    }

    // ── 仓库（GitHub REST）──

    function parseFullName(raw) {
      const s = String(raw || '').trim()
      if (!/^[\w.-]+\/[\w.-]+$/.test(s)) throw new Error('仓库全名非法（应为 owner/repo）')
      return s
    }

    /** 公开仓库闸门：提醒 + 显式确认；开启「包含凭据库」时硬性拒绝。 */
    function assertRepoPolicy(eff, repo, allowPublic) {
      if (repo.private) return
      if (eff.includeCredentials === true) {
        throw httpError(403, '已开启「包含凭据库」，不允许使用公开仓库（会把所有服务商令牌推送给所有人）', { code: 'PUBLIC_REPO_BLOCKED', repo })
      }
      if (allowPublic !== true) {
        throw httpError(403, '这是一个公开仓库：配置备份含机器配置与插件设置，推送到公开仓库会导致信息泄露。确认要使用请再次确认。', { code: 'PUBLIC_REPO', repo })
      }
    }

    async function selectOAuthRepo(eff, provider, fullName, allowPublic) {
      const repo = await tokensByProvider[provider].request((token) => oauth.getRepo(token.accessToken, fullName, provider))
      if (!repo) throw new Error(`仓库 ${fullName} 不存在或不可见`)
      assertRepoPolicy(eff, repo, allowPublic)
      const same = repo.fullName.toLowerCase() === String(eff.repoFullName || '').toLowerCase()
      await persistSettings({
        mode: provider, repoUrl: gits.providerCloneUrl(provider, repo.fullName), repoFullName: repo.fullName,
        repoPrivate: repo.private, scenario: same ? eff.scenario : scenario.DEFAULT_SCENARIO,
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
        if (key === 'scenarios') { requireOAuthSyncConfig(eff); return runScenarioList(eff, authEnv) }
        const s = await computeSyncState(eff, authEnv)
        if (s.neverPushed && s.reason && !/couldn't find remote ref|Remote branch .* not found/i.test(s.reason)) throw new Error(s.reason)
        return { ...s, scenario: oauth.isProvider(eff.mode) ? eff.scenario : null, branch: branchOf(eff) }
      }))
    }

    /** 该缓存项目前是否适用（没配置同步方式 / GitHub 未选仓库时不算）。 */
    function cacheApplicable(key) {
      const eff = currentSettings()
      if (!eff.mode || !eff.repoUrl) return false
      if (key === 'repos') return oauth.isProvider(eff.mode)
      if (key === 'scenarios') return oauth.isProvider(eff.mode) && !!eff.repoFullName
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

    /** 现算一项并写入缓存；失败时保留旧数据、记录错误与尝试时间。 */
    async function refreshCache(key, provider) {
      const prev = cache.get(cacheKeyOf(key, provider))
      const at = Date.now()
      try {
        const data = await computeCacheData(key, provider)
        cache.set(cacheKeyOf(key, provider), { data, at, error: null })
      } catch (e) {
        cache.set(cacheKeyOf(key, provider), { data: prev && prev.data || null, at, error: e })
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
      if (hit && hit.data) return { ...hit.data, cachedAt: hit.at, refreshError: hit.error ? String(hit.error.message || hit.error) : null }
      const entry = await refreshCache(key, provider)
      if (!entry.data) throw entry.error || new Error('缓存刷新失败')
      return { ...entry.data, cachedAt: entry.at, refreshError: entry.error ? String(entry.error.message || entry.error) : null }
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

    /** 给界面的托管方状态（GitHub / Gitee 同形；Gitee 多出 secretConfigured / callbackUrl）。 */
    async function providerStatus(provider) {
      const app = resolveClientId(currentSettings(), provider)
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
        out.secretConfigured = !!(await giteeSecret())
        out.callbackUrl = oauth.giteeRedirectUri()
      }
      return out
    }

    // ── HTTP API ──
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: '/dsh-mm-config/api',
      handler: async (req, res) => {
        // 与其它 host 路由一致的信任栅栏：Host/Origin 检查 + 浏览器认证
        const rejection = ctx.connection.requestRejection(req)
        if (rejection !== undefined) {
          res.writeHead(rejection)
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
            sendJson(res, 200, {
              instanceId: state.instanceId,
              dshHome: dh,
              gitAvailable: await gits.gitAvailable(eff.gitBinary),
              repoDir,
              repoExists: await gits.isGitRepo(eff.gitBinary, repoDir).catch(() => false),
              settings: eff,
              branch: branchOf(eff),
              scenario: oauth.isProvider(eff.mode) ? { name: eff.scenario, branch: branchOf(eff) } : null,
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
            if (Object.keys(patch).length === 0 && cleared.length === 0) {
              sendJson(res, 200, { ok: false, nothing: true, ignored })
              return
            }
            const result = await persistSettings(patch, cleared)
            sendJson(res, 200, { ok: true, saved: Object.keys(patch), cleared, ignored, ...result })
            return
          }

          if (req.method === 'GET' && path === P + '/files') {
            const eff = currentSettings()
            const { files: list, skipped } = files.enumerateFiles(dh, scopeOptions(eff))
            sendJson(res, 200, {
              total: list.length,
              bytes: list.reduce((s, f) => s + f.size, 0),
              files: list.map((f) => ({ path: f.path, size: f.size })),
              skipped,
            })
            return
          }

          // ── 快照 / 导出 / 导入 ──
          if (req.method === 'POST' && path === P + '/snapshot') {
            const body = await readJsonBody(req)
            try { sendJson(res, 200, { ok: true, ...(await saveSnapshot(body.name)) }) } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/snapshots') {
            sendJson(res, 200, { snapshots: await files.listSnapshots() })
            return
          }

          if (req.method === 'GET' && path === P + '/snapshots/download') {
            try {
              const snap = await files.readSnapshot(q.get('name') || '')
              res.writeHead(200, {
                'content-type': 'application/zip',
                'content-disposition': `attachment; filename="${snap.name}"`,
                'cache-control': 'no-store',
              })
              res.end(snap.buffer)
            } catch (e) { fail(e, 404) }
            return
          }

          if (req.method === 'POST' && path === P + '/snapshots/preview') {
            const body = await readJsonBody(req)
            try {
              const snap = await files.readSnapshot(body.name)
              sendJson(res, 200, { ok: true, manifest: snap.manifest, plan: annotatePlan(files.planApply(dh, snap.files)), total: snap.files.length })
            } catch (e) { fail(e, 404) }
            return
          }

          if (req.method === 'POST' && path === P + '/snapshots/restore') {
            const body = await readJsonBody(req)
            try {
              const snap = await files.readSnapshot(body.name)
              let safety = null
              try { safety = await saveSnapshot('pre-restore') } catch (e) { ctx.logger.warn(`dsh-mm-config: 恢复前快照失败: ${e && e.message}`) }
              const plan = files.planApply(dh, snap.files)
              const { written, hmr } = await applyWithHmr(snap.files, plan)
              sendJson(res, 200, { ok: true, written, total: snap.files.length, safetySnapshot: safety && safety.name || null, hmr })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/snapshots/delete') {
            const body = await readJsonBody(req)
            try { await files.deleteSnapshot(body.name); sendJson(res, 200, { ok: true }) } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/export') {
            try {
              const { buffer, manifest } = await createSnapshotZip(null, 'export')
              const stamp = new Date().toISOString().replace(/[:.]/g, '').replace('T', '-').slice(0, 15)
              res.writeHead(200, {
                'content-type': 'application/zip',
                'content-disposition': `attachment; filename="dsh-mm-config-backup-${stamp}.zip"`,
                'cache-control': 'no-store',
              })
              res.end(buffer)
              ctx.logger.info(`dsh-mm-config: 导出备份 ${manifest.files.length} 个文件（${buffer.length} 字节）`)
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/import/preview') {
            try {
              const buf = await readBody(req, MAX_ZIP_BODY)
              const { manifest, files: list } = files.readBackupZip(buf)
              const plan = annotatePlan(files.planApply(dh, list))
              sendJson(res, 200, { ok: true, manifest, plan })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/import/apply') {
            try {
              const buf = await readBody(req, MAX_ZIP_BODY)
              const { files: list } = files.readBackupZip(buf)
              let safety = null
              try { safety = await saveSnapshot('pre-import') } catch (e) { ctx.logger.warn(`dsh-mm-config: 导入前快照失败: ${e && e.message}`) }
              const plan = files.planApply(dh, list)
              const { written, hmr } = await applyWithHmr(list, plan)
              sendJson(res, 200, { ok: true, written, total: list.length, safetySnapshot: safety && safety.name || null, hmr })
            } catch (e) { fail(e) }
            return
          }

          // ── 托管方登录：GitHub 走 Device Flow，Gitee 走授权码 + 本机回环回调。?provider=gitee，缺省 github ──
          const provider = oauth.isProvider(q.get('provider')) ? q.get('provider') : 'github'
          if (req.method === 'POST' && path === P + '/oauth/begin') {
            try {
              const app = resolveClientId(currentSettings(), provider)
              // resume=1：只取回进行中流程的授权页地址（设置页刷新后「打开授权页」按钮靠它恢复），不发起新流程
              if (q.get('resume') === '1') {
                const flow = flowFor(provider)
                sendJson(res, 200, { ok: true, provider, ...(typeof flow.resume === 'function' ? flow.resume() : flow.status()) })
                return
              }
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
            flowFor(provider).cancel()
            sendJson(res, 200, { ok: true })
            return
          }

          // 手动完成 Gitee 登录：浏览器打不开回环回调地址时（dsh 在另一台机器 / 容器里，经反向代理或端口转发访问，
          // Gitee 回调的 127.0.0.1:53198 指向的是浏览器那台电脑），用户把授权后跳转到的完整回调地址粘贴回设置页，
          // 由界面转交到这里——与回环回调同一条 state 校验 / 换令牌 / 落库路径
          if (req.method === 'POST' && path === P + '/oauth/callback') {
            try {
              const flow = flowFor(provider)
              if (typeof flow.completeManually !== 'function') throw new Error(`只有 Gitee 登录需要回调（${oauth.providerOf(provider).label} 走设备码）`)
              const body = await readJsonBody(req)
              sendJson(res, 200, { ok: true, provider, ...(await flow.completeManually(body)) })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/logout') {
            await deleteCred(TOKEN_KEY[provider]())
            flowFor(provider).cancel()
            await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false, scenario: scenario.DEFAULT_SCENARIO, allowUnverifiedHost: false }, [])
            sendJson(res, 200, { ok: true })
            return
          }

          // Gitee Client Secret：只写不读回（凭据库），状态接口只报「已配置」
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

          // 创建仓库：默认私有；选公开时再次做凭据库硬性拦截
          if (req.method === 'POST' && path === P + '/oauth/repos/create') {
            try {
              const body = await readJsonBody(req)
              const eff = currentSettings()
              const createProvider = oauth.isProvider(body.provider) ? body.provider : provider
              const isPrivate = body.isPrivate !== false
              if (!isPrivate && eff.includeCredentials === true) {
                throw httpError(403, '已开启「包含凭据库」，不能创建公开仓库（会把所有服务商令牌推送给所有人）', { code: 'PUBLIC_REPO_BLOCKED' })
              }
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

          // 选择仓库：公开仓库需 allowPublic 显式确认；换仓库时场景重置为 main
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
            await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false, scenario: scenario.DEFAULT_SCENARIO, allowUnverifiedHost: false }, [])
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
              invalidateCache(['sync', 'scenarios'])
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // 从当前场景分支恢复：先看回写计划
          if (req.method === 'GET' && path === P + '/sync/preview') {
            try {
              const r = await withSyncLock(() => withRepoLock(async (eff, authEnv) => {
                await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: branchOf(eff), authEnv })
                const remoteFiles = await gits.readConfigFiles(repoDir)
                return { scenario: eff.scenario, branch: branchOf(eff), plan: remoteFiles.length ? annotatePlan(files.planApply(dh, remoteFiles)) : null, total: remoteFiles.length }
              }))
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/sync/pull') {
            try {
              const r = await withSyncLock(() => runPull())
              invalidateCache(['sync', 'scenarios'])
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          // ── 场景（仅 GitHub 模式；url 模式保留自由填写的 branch）──
          if (req.method === 'POST' && path === P + '/scenario/list') {
            try {
              sendJson(res, 200, { ok: true, ...(await serveCache('scenarios', q.get('refresh') === '1')) })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/scenario/preview') {
            const body = await readJsonBody(req)
            try {
              const r = await withSyncLock(() => withRepoLock((eff, authEnv) => { requireOAuthSyncConfig(eff); return runScenarioPreview(body, eff, authEnv) }))
              sendJson(res, 200, { ok: true, ...r })
            } catch (e) { fail(e) }
            return
          }

          if ((req.method === 'POST' && path === P + '/scenario/switch') || (req.method === 'POST' && path === P + '/scenario/create')) {
            const body = await readJsonBody(req)
            const create = path.endsWith('/create')
            try {
              const r = await withSyncLock(() => withRepoLock((eff, authEnv) => {
                requireOAuthSyncConfig(eff)
                return create ? runScenarioCreate(body, eff, authEnv) : runScenarioSwitch(body, eff, authEnv)
              }))
              invalidateCache(['sync', 'scenarios'])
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
