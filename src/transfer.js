/**
 * dsh-mm-config — 跨设备配置导出与导入（仅包含本模块同步配置，不含实际同步文件与任何登录令牌/密钥）。
 *
 * 编码与加密格式（WIRE_VERSION = 1）：
 *   1) 组装带版本号的配置对象：{ format, schemaVersion, pluginVersion, exportedAt, config }
 *   2) 将 JSON UTF-8 转为 Base64 字符串
 *   3) 用密钥（默认 'dsh-mm-config'）经 scrypt(salt, 32B) 派生 AES-256-GCM 密钥，加密该 Base64 字符串
 *   4) 打包为二进制信封 [wireVersion(1B) | salt(16B) | iv(12B) | authTag(16B) | ciphertext]
 *      再转为 Base64 并加上版本前缀 `DSHMMC1:<base64>`
 *
 * 导入时先按前缀版本号解包解密，再按配置内的 schemaVersion 分派到对应版本的迁移处理器。
 */

'use strict'

const crypto = require('node:crypto')
const branches = require('./branch.js')
const oauth = require('./oauth.js')

const FORMAT_ID = 'dsh-mm-config-transfer'
const WIRE_VERSION = 1
const SCHEMA_VERSION = 1
const DEFAULT_PASSPHRASE = 'dsh-mm-config'

const SALT_LEN = 16
const IV_LEN = 12
const TAG_LEN = 16
const HEADER_LEN = 1 + SALT_LEN + IV_LEN + TAG_LEN

/**
 * 允许跨设备导出的配置字段白名单：
 *  - 严禁包含任何凭据 / Token / Client Secret；
 *  - 排除机器相关的 gitBinary（避免 Windows 路径导入 macOS/Linux 后失效）。
 */
const EXPORTABLE_DEFAULTS = {
  mode: '',
  repoUrl: '',
  repoFullName: '',
  repoPrivate: false,
  branch: branches.DEFAULT_BRANCH,
  gitUsername: '',
  allowUnverifiedHost: false,
  githubClientId: '',
  giteeAuthMode: 'connect',
  giteeConnectUrl: '',
  giteeConnectInsecureTls: false,
  giteeClientId: '',
  autoRefresh: true,
  refreshIntervalMin: 30,
  notifyRemoteUpdate: false,
}
const EXPORTABLE_KEYS = Object.keys(EXPORTABLE_DEFAULTS)

function effectivePassphrase(passphrase) {
  const s = typeof passphrase === 'string' ? passphrase.trim() : ''
  return s || DEFAULT_PASSPHRASE
}

/** 抽取并规整可导出的模块配置（剥离未知字段与敏感字段）。 */
function sanitizeConfig(src) {
  const raw = src && typeof src === 'object' && !Array.isArray(src) ? src : {}
  const out = { ...EXPORTABLE_DEFAULTS }
  for (const key of EXPORTABLE_KEYS) {
    const v = raw[key]
    if (v === undefined || v === null) continue
    if (typeof EXPORTABLE_DEFAULTS[key] === typeof v) out[key] = v
  }
  // 兼容旧版 scenario 字段（未提供 branch 时迁移为 release/<scenario>）
  if ((!raw.branch || !String(raw.branch).trim()) && typeof raw.scenario === 'string') {
    const sc = raw.scenario.trim()
    if (sc && sc !== branches.DEFAULT_BRANCH) out.branch = 'release/' + sc
  }
  if (out.mode !== 'url' && !oauth.PROVIDER_KEYS.includes(out.mode)) out.mode = ''
  if (out.giteeAuthMode !== 'direct') out.giteeAuthMode = 'connect'
  out.repoUrl = out.repoUrl.trim()
  out.repoFullName = out.repoFullName.trim()
  out.branch = out.branch.trim() || branches.DEFAULT_BRANCH
  out.gitUsername = out.gitUsername.trim()
  out.githubClientId = out.githubClientId.trim()
  out.giteeClientId = out.giteeClientId.trim()
  out.giteeConnectUrl = out.giteeConnectUrl.trim() ? oauth.normalizeConnectUrl(out.giteeConnectUrl) : ''
  out.refreshIntervalMin = Math.min(1440, Math.max(5, Math.round(Number(out.refreshIntervalMin) || 30)))
  if (out.repoUrl && !/^(?:https?|file):\/\//i.test(out.repoUrl)) {
    throw new Error('配置中的仓库地址非法（只支持 http(s):// 或 file://）')
  }
  return out
}

/** 生成导出 txt 文件名（例：dsh-mm-config-v1-20261213-143025.txt）。 */
function exportFileName(schemaVersion = SCHEMA_VERSION, now = new Date()) {
  const d = now instanceof Date ? now : new Date(now)
  const p = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
  return `dsh-mm-config-v${schemaVersion}-${stamp}.txt`
}

function encryptWireV1(base64Plaintext, passphrase) {
  const salt = crypto.randomBytes(SALT_LEN)
  const iv = crypto.randomBytes(IV_LEN)
  const key = crypto.scryptSync(passphrase, salt, 32)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(base64Plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  const envelope = Buffer.concat([Buffer.from([WIRE_VERSION]), salt, iv, tag, ciphertext])
  return `DSHMMC${WIRE_VERSION}:${envelope.toString('base64')}`
}

function decryptWireV1(b64Body, passphrase) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64Body) || b64Body.length % 4 !== 0) {
    throw new Error('配置文本格式无效：不是合法的 Base64 编码')
  }
  const buf = Buffer.from(b64Body, 'base64')
  if (buf.length <= HEADER_LEN || buf[0] !== 1) {
    throw new Error('配置文本已损坏或格式不受支持')
  }
  const salt = buf.subarray(1, 1 + SALT_LEN)
  const iv = buf.subarray(1 + SALT_LEN, 1 + SALT_LEN + IV_LEN)
  const tag = buf.subarray(1 + SALT_LEN + IV_LEN, HEADER_LEN)
  const ciphertext = buf.subarray(HEADER_LEN)
  const key = crypto.scryptSync(passphrase, salt, 32)
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    throw new Error('解密失败：密钥不正确或配置内容已被修改/截断')
  }
}

/** 传输层格式解码表：按前缀 DSHMMC<N>: 分派，便于后续演进加密格式。 */
const WIRE_DECODERS = {
  1: decryptWireV1,
}

/**
 * 配置 Schema 版本处理器表：按 payload.schemaVersion 分派迁移与校验。
 * 未来新增 schemaVersion: 2 时，可在此按版本号逐级迁移到当前结构，确保旧设备导出的配置始终可导入。
 */
const SCHEMA_MIGRATORS = {
  1: (payload) => {
    if (!payload.config || typeof payload.config !== 'object' || Array.isArray(payload.config)) {
      throw new Error('配置内容缺少 config 字段')
    }
    return sanitizeConfig(payload.config)
  },
}

/**
 * 导出本模块配置文件为加密文本字符串。
 * @param {object} settings 当前模块配置（currentSettings()）
 * @param {{passphrase?: string, pluginVersion?: string, now?: Date}} [opts]
 * @returns {{text: string, schemaVersion: number, wireVersion: number, pluginVersion: string, exportedAt: string, fileName: string, config: object}}
 */
function exportConfig(settings, { passphrase, pluginVersion = '0.0.0', now = new Date() } = {}) {
  const config = sanitizeConfig(settings)
  const exportedAt = (now instanceof Date ? now : new Date(now)).toISOString()
  const payload = {
    format: FORMAT_ID,
    schemaVersion: SCHEMA_VERSION,
    pluginVersion: String(pluginVersion || '0.0.0'),
    exportedAt,
    config,
  }
  // 先转为 Base64 字符串再加密，便于统一文本编码与跨平台传输
  const base64Plaintext = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64')
  const text = encryptWireV1(base64Plaintext, effectivePassphrase(passphrase))
  return {
    text,
    schemaVersion: SCHEMA_VERSION,
    wireVersion: WIRE_VERSION,
    pluginVersion: payload.pluginVersion,
    exportedAt,
    fileName: exportFileName(SCHEMA_VERSION, now),
    config,
  }
}

/**
 * 解密并按版本号迁移导入的配置文本。
 * @param {string} rawText 导出的配置文本（允许包含换行与首尾空白）
 * @param {{passphrase?: string}} [opts]
 * @returns {{schemaVersion: number, wireVersion: number, pluginVersion: string, exportedAt: string|null, config: object}}
 */
function importConfig(rawText, { passphrase } = {}) {
  const compact = String(rawText || '').replace(/\s+/g, '')
  if (!compact) throw new Error('请粘贴或选择导出的配置文本')
  const m = compact.match(/^DSHMMC(\d+):(.+)$/)
  if (!m) throw new Error('配置文本格式无效：缺少 DSHMMC 版本前缀（请确认粘贴的是完整的导出内容）')
  const wireVersion = Number(m[1])
  const decodeWire = WIRE_DECODERS[wireVersion]
  if (typeof decodeWire !== 'function') {
    throw new Error(`不支持的加密格式版本（DSHMMC${wireVersion}），请升级 dsh-mm-config 后再导入`)
  }
  const base64Plaintext = decodeWire(m[2], effectivePassphrase(passphrase))
  let payload
  try {
    const jsonText = Buffer.from(base64Plaintext, 'base64').toString('utf8')
    payload = JSON.parse(jsonText)
  } catch {
    throw new Error('配置内容损坏：解密后的 Base64 / JSON 无法解析')
  }
  if (!payload || typeof payload !== 'object' || payload.format !== FORMAT_ID) {
    throw new Error('这不是 dsh-mm-config 导出的配置文件')
  }
  const schemaVersion = Number(payload.schemaVersion)
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    throw new Error('配置缺少合法的版本号（schemaVersion）')
  }
  if (schemaVersion > SCHEMA_VERSION) {
    throw new Error(`配置版本号（v${schemaVersion}）高于当前插件支持的版本（v${SCHEMA_VERSION}），请先升级 dsh-mm-config 后再导入`)
  }
  const migrate = SCHEMA_MIGRATORS[schemaVersion]
  if (typeof migrate !== 'function') {
    throw new Error(`不支持的配置版本号（v${schemaVersion}）`)
  }
  const config = migrate(payload)
  return {
    schemaVersion,
    wireVersion,
    pluginVersion: typeof payload.pluginVersion === 'string' ? payload.pluginVersion : '',
    exportedAt: typeof payload.exportedAt === 'string' ? payload.exportedAt : null,
    config,
  }
}

module.exports = {
  FORMAT_ID,
  WIRE_VERSION,
  SCHEMA_VERSION,
  DEFAULT_PASSPHRASE,
  EXPORTABLE_KEYS,
  EXPORTABLE_DEFAULTS,
  SCHEMA_MIGRATORS,
  WIRE_DECODERS,
  sanitizeConfig,
  exportFileName,
  exportConfig,
  importConfig,
}
