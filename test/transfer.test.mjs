/**
 * 跨设备配置导出 / 导入（src/transfer.js）：
 *  - 导出文本只含模块同步配置（白名单字段），不含任何凭据 / Token / Secret 与实际同步文件；
 *  - Base64 转换 + AES-256-GCM 加密（默认密钥 dsh-mm-config，可自定义），带格式前缀与版本号；
 *  - 导入时按前缀版本号解包、按 schemaVersion 分派迁移，校验密钥、篡改、损坏与未来版本。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const T = require('../src/transfer.js')

const sampleSettings = {
  mode: 'gitee',
  repoUrl: 'https://gitee.com/octo/cfg.git',
  repoFullName: 'octo/cfg',
  repoPrivate: true,
  branch: 'main',
  gitBinary: 'C:\\Program Files\\Git\\bin\\git.exe', // 机器相关：不得导出
  gitUsername: '',
  allowUnverifiedHost: false,
  githubClientId: '',
  giteeAuthMode: 'connect',
  giteeConnectUrl: '',
  giteeConnectInsecureTls: false,
  giteeClientId: '',
  autoRefresh: true,
  refreshIntervalMin: 45,
  notifyRemoteUpdate: true,
  // 敏感 / 未知字段：不得导出
  giteeClientSecret: 'should-not-export',
  giteeConnectToken: 'should-not-export',
  githubToken: 'should-not-export',
}

test('transfer：导出默认密钥加密 + Base64 + 版本前缀；导入还原配置；敏感字段与机器相关字段不随配置流转', () => {
  const now = new Date('2026-12-13T06:30:00.000Z')
  const r = T.exportConfig(sampleSettings, { pluginVersion: '0.6.0', now })
  assert.equal(r.schemaVersion, T.SCHEMA_VERSION)
  assert.equal(r.wireVersion, T.WIRE_VERSION)
  assert.equal(r.pluginVersion, '0.6.0')
  assert.equal(r.exportedAt, now.toISOString())
  assert.equal(r.fileName, 'dsh-mm-config-v1-20261213-063000.txt')
  assert.match(r.text, /^DSHMMC1:[A-Za-z0-9+/]+={0,2}$/)
  assert.equal(JSON.stringify(r.config).includes('should-not-export'), false, '导出配置不含任何凭据')
  assert.equal(r.config.gitBinary, undefined, '机器相关的 gitBinary 不导出')

  // 默认密钥导入：完整还原
  const imp = T.importConfig(r.text)
  assert.equal(imp.schemaVersion, 1)
  assert.equal(imp.wireVersion, 1)
  assert.equal(imp.pluginVersion, '0.6.0')
  assert.equal(imp.exportedAt, now.toISOString())
  assert.deepEqual(imp.config, r.config)
  assert.equal(imp.config.mode, 'gitee')
  assert.equal(imp.config.repoFullName, 'octo/cfg')
  assert.equal(imp.config.refreshIntervalMin, 45)
  assert.equal(imp.config.notifyRemoteUpdate, true)
  // 文本夹带换行 / 空白（粘贴自剪切板 / txt）也能导入
  assert.deepEqual(T.importConfig(`\n  ${r.text}\n`).config, imp.config)
})

test('transfer：自定义密钥；密钥错误或内容被篡改时明确报错', () => {
  const r = T.exportConfig(sampleSettings, { passphrase: 'my-secret-key' })
  assert.equal(T.importConfig(r.text, { passphrase: 'my-secret-key' }).config.mode, 'gitee')
  assert.throws(() => T.importConfig(r.text), /解密失败/)
  assert.throws(() => T.importConfig(r.text, { passphrase: 'wrong' }), /解密失败/)
  // 篡改密文（改 Base64 中段一个字符，保持编码合法）→ 认证标签校验失败，内容被改动即拒绝
  const body = r.text.slice('DSHMMC1:'.length)
  const mid = Math.floor(body.length / 2)
  const swapped = body.slice(0, mid) + (body[mid] === 'A' ? 'B' : 'A') + body.slice(mid + 1)
  assert.throws(() => T.importConfig('DSHMMC1:' + swapped), /解密失败|损坏|无法解析/)
  // 任意非 Base64 / 长度不对的内容 → 格式无效
  assert.throws(() => T.importConfig('DSHMMC1:!!!!'), /格式无效|损坏/)
})

test('transfer：非法输入——非本模块格式、缺前缀、未知/更高版本、损坏内容', () => {
  assert.throws(() => T.importConfig(''), /请粘贴或选择导出的配置文本/)
  assert.throws(() => T.importConfig('随便一段话'), /缺少 DSHMMC 版本前缀/)
  assert.throws(() => T.importConfig('DSHMMC9:AAAA'), /不支持的加密格式版本/)
  // 解密成功但不是本模块 payload
  const other = Buffer.from(JSON.stringify({ format: 'other-plugin', schemaVersion: 1 })).toString('base64')
  const fake = require('node:crypto')
  const salt = fake.randomBytes(16)
  const iv = fake.randomBytes(12)
  const key = fake.scryptSync(T.DEFAULT_PASSPHRASE, salt, 32)
  const cipher = fake.createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([cipher.update(other, 'utf8'), cipher.final()])
  const forged = 'DSHMMC1:' + Buffer.concat([Buffer.from([1]), salt, iv, cipher.getAuthTag(), ct]).toString('base64')
  assert.throws(() => T.importConfig(forged), /不是 dsh-mm-config 导出的配置文件/)
  // 未来 schema 版本 → 提示升级插件
  const future = Buffer.from(JSON.stringify({ format: T.FORMAT_ID, schemaVersion: 99, config: {} })).toString('base64')
  const salt2 = fake.randomBytes(16)
  const iv2 = fake.randomBytes(12)
  const key2 = fake.scryptSync(T.DEFAULT_PASSPHRASE, salt2, 32)
  const cipher2 = fake.createCipheriv('aes-256-gcm', key2, iv2)
  const ct2 = Buffer.concat([cipher2.update(future, 'utf8'), cipher2.final()])
  const forgedFuture = 'DSHMMC1:' + Buffer.concat([Buffer.from([1]), salt2, iv2, cipher2.getAuthTag(), ct2]).toString('base64')
  assert.throws(() => T.importConfig(forgedFuture), /高于当前插件支持的版本/)
})

test('transfer：sanitizeConfig 规整——旧版 scenario 迁移、非法 mode 归零、刷新间隔夹取、connectUrl 规范化', () => {
  const c1 = T.sanitizeConfig({ mode: 'github', scenario: 'work' })
  assert.equal(c1.branch, 'release/work')
  const c2 = T.sanitizeConfig({ mode: 'nope', giteeAuthMode: 'bogus', refreshIntervalMin: 99999 })
  assert.equal(c2.mode, '')
  assert.equal(c2.giteeAuthMode, 'connect')
  assert.equal(c2.refreshIntervalMin, 1440)
  const c3 = T.sanitizeConfig({ giteeConnectUrl: 'https://connect.example.com/' })
  assert.equal(c3.giteeConnectUrl, 'https://connect.example.com')
  assert.throws(() => T.sanitizeConfig({ repoUrl: 'ftp://bad' }), /仓库地址非法/)
  // 类型不一致的字段被忽略（回落默认值）
  const c4 = T.sanitizeConfig({ branch: 123, repoPrivate: 'yes' })
  assert.equal(c4.branch, 'main')
  assert.equal(c4.repoPrivate, false)
})
