/**
 * dsh-mm-config — Host 插件主入口。
 *
 * 能力：
 *  - 配置备份导出（zip 下载）/ 备份导入（预览 → 确认回写，写前自动安全快照）
 *  - 本地快照（滚动保留 N 份）
 *  - 云同步：普通 Git 仓库（URL + token），或 GitHub / Gitee OAuth 登录后选择仓库
 *
 * 形态（与 dsh-mm-sync 同源、经真机验证的约定）：
 *  - CJS 插件：module.exports = { name, inject, Config, apply }
 *  - 设置：模块顶层导出 volatile Config（宿主自动生成设置文档），写走
 *    ctx.settings.update()（持久化进 profile patch）；自持 settings.json 兜底
 *    （宿主写回失败时保存仍跨重启生效），墓碑机制处理显式清除。
 *  - HTTP API：ctx.webServer.register({ kind:'prefix', path:'/dsh-mm-config/api' })，
 *    统一过 ctx.connection.requestRejection 信任栅栏。
 *  - 机密（OAuth token / 应用 secret / git token）只进 ctx.credentials 记录，
 *    永不进 settings、永不进备份包（.credentials.yaml 默认排除）。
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

const DEFAULT_SETTINGS = {
  // 备份范围
  includeCredentials: false,  // 备份/同步是否包含 .credentials.yaml（默认不含）
  extraIncludes: '',          // 额外 include glob，一行一个
  extraExcludes: '',          // 额外 exclude glob，一行一个
  snapshotKeep: 30,           // 本地快照滚动保留份数
  // 云同步
  mode: '',                   // '' | 'url' | 'github' | 'gitee'
  repoUrl: '',                // url 模式直接填；oauth 模式选仓库后自动写入
  branch: 'main',
  gitBinary: 'git',
  gitUsername: '',            // url 模式可选；空 = 按托管方默认（github→x-access-token，其它 oauth2）
  repoFullName: '',           // oauth 模式选中的 owner/repo
  repoPrivate: false,         // 选中时校验到的私有性（仅回显）
  allowUnverifiedHost: false, // 自建/未知托管方的风险显式确认
  oauthPort: 53198,           // OAuth 回环端口（Gitee 需与应用注册回调一致）
}

function settingsSchema(S) {
  return S.object({
    includeCredentials: S.boolean(),
    extraIncludes: S.string(),
    extraExcludes: S.string(),
    snapshotKeep: S.number(),
    mode: S.string(),
    repoUrl: S.string(),
    branch: S.string(),
    gitBinary: S.string(),
    gitUsername: S.string(),
    repoFullName: S.string(),
    repoPrivate: S.boolean(),
    allowUnverifiedHost: S.boolean(),
    oauthPort: S.number(),
  })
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
    DEFAULT_SETTINGS, parseSettingsFile, parseClearedKeys, pickFileSettingsLayer,
    buildFallbackConfig, settingsSchema, acquireLock,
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
    let liveSeen = false
    function refreshLive(attempt = 0) {
      const d = readDescriptor()
      if (d) {
        liveSeen = true
        if (d.value && typeof d.value === 'object') liveSettings = d.value
        return
      }
      if (attempt < 15) setTimeout(() => { refreshLive(attempt + 1) }, 2000).unref?.()
    }
    refreshLive()
    // 优先级：默认值 < config.config < 宿主文档 < 自持文件（宿主通道失效时兜底）< 内存覆写
    const currentSettings = () => {
      const doc = (liveSettings && typeof liveSettings === 'object') ? liveSettings : {}
      const docCfg = (doc.config && typeof doc.config === 'object') ? doc.config : {}
      const hostWriteAt = Math.max(docUpdatedAt || 0, hostDocumentMtime())
      const merged = { ...baseSettings(), ...docCfg, ...pickFileSettingsLayer(fileSettings, fileSettingsMtime, hostWriteAt), ...settingsOverrides }
      for (const key of clearedKeys) merged[key] = DEFAULT_SETTINGS[key]
      return merged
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
      return { fileOk, hostOk, hostError }
    }

    // ── 凭据（credentials 记录；缺席时相关端点报明确错误）──
    const CRED = {
      app: (provider) => `dsh-mm-config:app:${provider}`,
      token: (provider) => `dsh-mm-config:token:${provider}`,
      git: 'dsh-mm-config:git',
    }
    function requireCredentials() {
      if (!credentials || typeof credentials.modifyRecord !== 'function') {
        const err = new Error('宿主凭据服务不可用，无法保存机密（token / OAuth 凭据）')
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

    /** 取有效 OAuth token（Gitee 过期自动刷新并回写）。 */
    async function oauthToken(provider) {
      const rec = await readCred(CRED.token(provider))
      const payload = rec && rec.kind === 'grant' ? rec.payload : null
      if (!payload || !payload.accessToken) return null
      if (provider === 'gitee' && payload.expiresAt && payload.expiresAt - Date.now() < 60 * 1000 && payload.refreshToken) {
        const app = await readCred(CRED.app(provider))
        const appPayload = app && app.kind === 'grant' ? app.payload : null
        if (appPayload && appPayload.clientId && appPayload.clientSecret) {
          try {
            const refreshed = await oauth.refreshGitee({
              refreshToken: payload.refreshToken,
              clientId: appPayload.clientId,
              clientSecret: appPayload.clientSecret,
            })
            const next = { ...payload, ...refreshed, obtainedAt: Date.now() }
            await writeCred(CRED.token(provider), next)
            return next
          } catch (e) {
            ctx.logger.warn(`dsh-mm-config: Gitee token 刷新失败: ${e && e.message}`)
            return null
          }
        }
        return null
      }
      return payload
    }

    const oauthManager = oauth.createOAuthManager({
      log: (m) => ctx.logger.info(`dsh-mm-config: ${m}`),
      onToken: async (provider, payload) => { await writeCred(CRED.token(provider), payload) },
    })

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
        pluginVersion: '0.1.0',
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
    let syncRunning = null

    async function syncAuthEnv(eff) {
      if (eff.mode === 'github' || eff.mode === 'gitee') {
        const token = await oauthToken(eff.mode)
        if (!token) throw new Error(`尚未登录 ${oauth.PROVIDERS[eff.mode].label}（或登录已过期），请先完成 OAuth 登录`)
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

    async function runPush() {
      const eff = requireSyncConfig(currentSettings())
      if (!(await gits.gitAvailable(eff.gitBinary))) throw new Error('找不到 git 可执行文件（可在设置里配置路径）')
      const authEnv = await syncAuthEnv(eff)
      await gits.writeAskpass()
      const release = await acquireLock(lockFile)
      if (!release) throw new Error('另一个 dsh 进程正在同步，请稍后再试')
      try {
        await gits.ensureRepo({ binary: eff.gitBinary, dir: repoDir, url: eff.repoUrl, branch: eff.branch, authEnv })
        // 暂存：本机实例目录做增量同步（其它实例目录不动）。
        // manifest.json 语义不变时保留旧内容——createdAt 不刷新，无变化时整轮 noChanges。
        const instRoot = join(repoDir, 'backup', state.instanceId)
        const { files: list, skipped } = files.enumerateFiles(dh, scopeOptions(eff))
        if (list.length === 0) throw new Error('备份范围内没有文件')
        const { manifest } = files.buildBackupZip(list, {
          kind: 'repo', instanceId: state.instanceId, host: hostname(),
          includeCredentials: eff.includeCredentials === true, pluginVersion: '0.1.0',
        })
        const filesRoot = join(instRoot, 'files')
        const wanted = new Set(list.map((f) => f.path))
        // 1) 删除不在新集合里的旧文件
        const oldFiles = await gits.readInstanceFiles(repoDir, state.instanceId).catch(() => [])
        for (const old of oldFiles) {
          if (!wanted.has(old.path)) await fsP.rm(old.abs, { force: true }).catch(() => {})
        }
        // 2) 写入/更新文件
        for (const f of list) {
          const target = join(filesRoot, ...f.path.split('/'))
          const resolvedTarget = resolve(target)
          if (!resolvedTarget.startsWith(resolve(filesRoot) + sep)) throw new Error(`路径越界：${f.path}`)
          await fsP.mkdir(join(resolvedTarget, '..'), { recursive: true })
          await fsP.copyFile(f.abs, resolvedTarget)
        }
        // 3) manifest：语义对比（忽略 createdAt），变了才写
        const manifestPath = join(instRoot, 'manifest.json')
        const semantic = (m) => JSON.stringify({ ...m, createdAt: null })
        let oldManifest = null
        try { oldManifest = JSON.parse(await fsP.readFile(manifestPath, 'utf8')) } catch { /* 首次 */ }
        if (!oldManifest || semantic(oldManifest) !== semantic(manifest)) {
          await fsP.mkdir(instRoot, { recursive: true })
          await fsP.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
        }
        const result = await gits.commitAndPush({
          binary: eff.gitBinary, dir: repoDir, branch: eff.branch, authEnv,
          message: `backup(${state.instanceId}): ${manifest.files.length} files @ ${new Date().toISOString()}`,
        })
        state.lastPushAt = new Date().toISOString()
        state.lastResult = { kind: 'push', ok: true, at: state.lastPushAt, commit: result.commit || null, noChanges: result.noChanges === true, fileCount: manifest.files.length, skipped: skipped.length }
        await persistState()
        return { ...result, fileCount: manifest.files.length, skipped }
      } catch (e) {
        state.lastResult = { kind: 'push', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
        await persistState()
        throw e
      } finally {
        release()
      }
    }

    async function runPull(instanceId) {
      const eff = requireSyncConfig(currentSettings())
      if (!(await gits.gitAvailable(eff.gitBinary))) throw new Error('找不到 git 可执行文件（可在设置里配置路径）')
      const authEnv = await syncAuthEnv(eff)
      const target = String(instanceId || state.instanceId)
      const release = await acquireLock(lockFile)
      if (!release) throw new Error('另一个 dsh 进程正在同步，请稍后再试')
      try {
        await gits.ensureRepo({ binary: eff.gitBinary, dir: repoDir, url: eff.repoUrl, branch: eff.branch, authEnv })
        await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: eff.branch, authEnv })
        const remoteFiles = await gits.readInstanceFiles(repoDir, target)
        if (remoteFiles.length === 0) throw new Error(`云端没有实例 ${target} 的备份`)
        // 恢复前对当前状态拍安全快照（可逆）
        let safety = null
        try { safety = await saveSnapshot('pre-restore') } catch (e) { ctx.logger.warn(`dsh-mm-config: 恢复前快照失败: ${e && e.message}`) }
        const plan = files.planApply(dh, remoteFiles)
        const written = await files.applyFiles(dh, remoteFiles, plan)
        state.lastPullAt = new Date().toISOString()
        state.lastResult = { kind: 'pull', ok: true, at: state.lastPullAt, instance: target, written: written.length, total: remoteFiles.length, safetySnapshot: safety && safety.name || null }
        await persistState()
        return { instance: target, written, planned: plan, safetySnapshot: safety && safety.name || null }
      } catch (e) {
        state.lastResult = { kind: 'pull', ok: false, at: new Date().toISOString(), error: String(e && e.message || e) }
        await persistState()
        throw e
      } finally {
        release()
      }
    }

    function withSyncLock(job) {
      if (syncRunning) return Promise.reject(new Error('同步操作正在进行中'))
      syncRunning = job
      return job.finally(() => { syncRunning = null })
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
        const fail = (e, status) => sendJson(res, status || 400, { error: String(e && e.message || e) })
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
            const oauthStatus = {}
            for (const provider of ['github', 'gitee']) {
              const app = await readCred(CRED.app(provider))
              const token = await readCred(CRED.token(provider))
              const tp = token && token.kind === 'grant' ? token.payload : null
              const attempt = oauthManager.status(provider)
              oauthStatus[provider] = {
                appConfigured: !!(app && app.kind === 'grant' && app.payload && app.payload.clientId),
                authorized: !!(tp && tp.accessToken),
                user: tp && tp.user ? { login: tp.user.login, name: tp.user.name, avatar: tp.user.avatar } : null,
                expiresAt: tp && tp.expiresAt || null,
                flow: attempt,
              }
            }
            sendJson(res, 200, {
              instanceId: state.instanceId,
              dshHome: dh,
              gitAvailable: await gits.gitAvailable(eff.gitBinary),
              repoDir,
              repoExists: await gits.isGitRepo(eff.gitBinary, repoDir).catch(() => false),
              settings: eff,
              hasGitToken: !!(gitRec && gitRec.kind === 'grant' && gitRec.payload && gitRec.payload.token),
              oauth: oauthStatus,
              credentialsAvailable: !!credentials,
              lastPushAt: state.lastPushAt,
              lastPullAt: state.lastPullAt,
              lastResult: state.lastResult,
              syncRunning: syncRunning !== null,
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
              sendJson(res, 200, { ok: true, manifest: snap.manifest, plan: files.planApply(dh, snap.files), total: snap.files.length })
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
              const written = await files.applyFiles(dh, snap.files, plan)
              sendJson(res, 200, { ok: true, written, total: snap.files.length, safetySnapshot: safety && safety.name || null })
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
              const plan = files.planApply(dh, list)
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
              const written = await files.applyFiles(dh, list, plan)
              sendJson(res, 200, { ok: true, written, total: list.length, safetySnapshot: safety && safety.name || null })
            } catch (e) { fail(e) }
            return
          }

          // ── OAuth 应用凭据 / 登录 / 仓库 ──
          if (req.method === 'PUT' && path === P + '/oauth/app') {
            const body = await readJsonBody(req)
            const provider = String(body.provider || '')
            oauth.providerOf(provider)
            const current = await readCred(CRED.app(provider))
            const cur = current && current.kind === 'grant' && current.payload ? current.payload : {}
            const clientId = typeof body.clientId === 'string' && body.clientId !== '' ? body.clientId : cur.clientId
            const clientSecret = typeof body.clientSecret === 'string' && body.clientSecret !== '' ? body.clientSecret : cur.clientSecret
            if (!clientId || !clientSecret) { fail(new Error('Client ID 与 Client Secret 都不能为空')); return }
            await writeCred(CRED.app(provider), { clientId, clientSecret, savedAt: Date.now() })
            sendJson(res, 200, { ok: true })
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/begin') {
            const body = await readJsonBody(req)
            const provider = String(body.provider || '')
            oauth.providerOf(provider)
            const app = await readCred(CRED.app(provider))
            const ap = app && app.kind === 'grant' ? app.payload : null
            if (!ap || !ap.clientId || !ap.clientSecret) { fail(new Error('请先保存 OAuth 应用的 Client ID 与 Client Secret')); return }
            const eff = currentSettings()
            try {
              const result = await oauthManager.begin(provider, {
                clientId: ap.clientId, clientSecret: ap.clientSecret, port: eff.oauthPort || 53198,
              })
              sendJson(res, 200, { ok: true, ...result })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/oauth/status') {
            const provider = String(q.get('provider') || '')
            oauth.providerOf(provider)
            const token = await readCred(CRED.token(provider))
            const tp = token && token.kind === 'grant' ? token.payload : null
            sendJson(res, 200, {
              authorized: !!(tp && tp.accessToken),
              user: tp && tp.user ? { login: tp.user.login, name: tp.user.name, avatar: tp.user.avatar } : null,
              flow: oauthManager.status(provider),
            })
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/cancel') {
            const body = await readJsonBody(req)
            oauthManager.cancel(String(body.provider || ''))
            sendJson(res, 200, { ok: true })
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/logout') {
            const body = await readJsonBody(req)
            const provider = String(body.provider || '')
            oauth.providerOf(provider)
            await deleteCred(CRED.token(provider))
            oauthManager.cancel(provider)
            const eff = currentSettings()
            if (eff.mode === provider) await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false }, [])
            sendJson(res, 200, { ok: true })
            return
          }

          if (req.method === 'GET' && path === P + '/oauth/repos') {
            const provider = String(q.get('provider') || '')
            oauth.providerOf(provider)
            const token = await oauthToken(provider)
            if (!token) { fail(new Error('尚未登录或登录已过期'), 401); return }
            try {
              const repos = await oauth.listRepos(provider, token.accessToken)
              sendJson(res, 200, { ok: true, repos })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/oauth/repos/create') {
            const body = await readJsonBody(req)
            const provider = String(body.provider || '')
            oauth.providerOf(provider)
            const token = await oauthToken(provider)
            if (!token) { fail(new Error('尚未登录或登录已过期'), 401); return }
            try {
              const repo = await oauth.createRepo(provider, token.accessToken, body.name)
              sendJson(res, 200, { ok: true, repo })
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/repo/select') {
            const body = await readJsonBody(req)
            const provider = String(body.provider || '')
            oauth.providerOf(provider)
            const fullName = String(body.fullName || '')
            if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) { fail(new Error('仓库全名非法')); return }
            const token = await oauthToken(provider)
            if (!token) { fail(new Error('尚未登录或登录已过期'), 401); return }
            try {
              const repo = await oauth.getRepo(provider, token.accessToken, fullName)
              if (!repo) { fail(new Error('仓库不存在或不可见')); return }
              // 私有性闸门：备份含机器配置，公共仓库一律拒绝
              if (!repo.private) { fail(new Error('只允许选择私有仓库（配置备份泄露风险）')); return }
              const repoUrl = gits.httpsCloneUrl(provider, fullName)
              await persistSettings({ mode: provider, repoUrl, repoFullName: fullName, repoPrivate: true, allowUnverifiedHost: false }, [])
              sendJson(res, 200, { ok: true, repo, repoUrl })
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
            const knownHost = isFile || (parsed && (parsed.kind === 'github' || parsed.kind === 'gitee'))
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
            await persistSettings({ mode: '', repoUrl: '', repoFullName: '', repoPrivate: false, allowUnverifiedHost: false }, [])
            sendJson(res, 200, { ok: true })
            return
          }

          // 清除 URL 模式保存的令牌（凭据只能覆盖不能删会带来困惑，补上显式清除）
          if (req.method === 'POST' && path === P + '/repo/token/clear') {
            await deleteCred(CRED.git)
            sendJson(res, 200, { ok: true })
            return
          }

          // ── 同步 ──
          if (req.method === 'POST' && path === P + '/sync/push') {
            try { sendJson(res, 200, { ok: true, ...(await withSyncLock(runPush())) }) } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/sync/instances') {
            try {
              const eff = requireSyncConfig(currentSettings())
              const authEnv = await syncAuthEnv(eff)
              const release = await acquireLock(lockFile)
              if (!release) throw new Error('另一个 dsh 进程正在同步，请稍后再试')
              try {
                await gits.ensureRepo({ binary: eff.gitBinary, dir: repoDir, url: eff.repoUrl, branch: eff.branch, authEnv })
                await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: eff.branch, authEnv })
                sendJson(res, 200, { ok: true, self: state.instanceId, instances: await gits.listInstances(repoDir) })
              } finally { release() }
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'GET' && path === P + '/sync/preview') {
            try {
              const eff = requireSyncConfig(currentSettings())
              const authEnv = await syncAuthEnv(eff)
              const release = await acquireLock(lockFile)
              if (!release) throw new Error('另一个 dsh 进程正在同步，请稍后再试')
              try {
                await gits.ensureRepo({ binary: eff.gitBinary, dir: repoDir, url: eff.repoUrl, branch: eff.branch, authEnv })
                await gits.fetchAndReset({ binary: eff.gitBinary, dir: repoDir, branch: eff.branch, authEnv })
                const target = String(q.get('instance') || state.instanceId)
                const remoteFiles = await gits.readInstanceFiles(repoDir, target)
                const plan = files.planApply(dh, remoteFiles)
                sendJson(res, 200, { ok: true, instance: target, plan, total: remoteFiles.length })
              } finally { release() }
            } catch (e) { fail(e) }
            return
          }

          if (req.method === 'POST' && path === P + '/sync/pull') {
            const body = await readJsonBody(req)
            try { sendJson(res, 200, { ok: true, ...(await withSyncLock(runPull(body.instance))) }) } catch (e) { fail(e) }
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
          sendJson(res, 500, { error: String(e && e.message || e) })
        }
      },
    }), 'dsh-mm-config: http api')

    // OAuth 回环服务器随插件卸载关闭
    ctx.effect(() => () => oauthManager.close(), 'dsh-mm-config: oauth server')
  },
}
