/**
 * 插件 HTTP 层：POST /config/export 与 POST /config/import。
 * 导出文本只含模块同步配置（白名单字段），凭据库里的 Token / Secret 绝不进入导出内容；
 * 导入按版本号迁移后覆盖本机对应设置，且不会动凭据库。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'

const require = createRequire(import.meta.url)
const T = require('../src/transfer.js')
const plugin = require('../src/index.js')

const P = '/dsh-mm-config/api'
const SECRET = 'sec-ret-token-value'
const SOURCE_SETTINGS = {
  mode: 'gitee', repoUrl: 'https://gitee.com/octo/cfg.git', repoFullName: 'octo/cfg', repoPrivate: true, branch: 'release/work',
  giteeAuthMode: 'connect', refreshIntervalMin: 20, notifyRemoteUpdate: true,
}
const OTHER_SETTINGS = { mode: 'github', repoUrl: '', repoFullName: '', repoPrivate: false, branch: 'main', giteeAuthMode: 'direct', refreshIntervalMin: 60, notifyRemoteUpdate: false }

function fakeCreds() {
  const store = new Map()
  let chain = Promise.resolve()
  return {
    store,
    readRecord: async (k) => store.get(k),
    modifyRecord: (k, fn) => { const run = chain.then(async () => { const next = await fn(store.get(k)); if (next !== undefined) store.set(k, next); return store.get(k) }); chain = run.catch(() => {}); return run },
    deleteRecord: async (k) => { store.delete(k) },
  }
}
function makeCtx(creds) {
  const disposers = []
  let handler = null
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    get: (n) => (n === 'credentials' ? creds : undefined),
    webServer: { register: (opts) => { handler = opts.handler; return () => {} } },
    settings: { describe: () => [], update: async () => {}, mutate: async () => {}, documentPath: null },
    connection: { requestRejection: () => undefined },
  }
  return { ctx, handler: () => handler, dispose: () => { for (const d of disposers) d() } }
}
async function call(handler, method, path, body) {
  const req = new EventEmitter()
  req.method = method
  req.url = path
  req.headers = {}
  const res = { status: 0, chunks: [], writeHead(s) { this.status = s }, end(buf) { if (buf) this.chunks.push(Buffer.from(buf)) } }
  const p = handler(req, res)
  await new Promise((r) => setImmediate(r))
  if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
  req.emit('end')
  await p
  const text = Buffer.concat(res.chunks).toString('utf8')
  let json = null
  try { json = JSON.parse(text) } catch { /* non-json */ }
  return { status: res.status, json, text }
}

test('插件：导出生成加密文本（不含凭据），导入按版本迁移并覆盖本机设置、不触碰凭据库', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-transfer-'))
  process.env.DSH_HOME = home
  const creds = fakeCreds()
  const h = makeCtx(creds)
  plugin.apply(h.ctx, { config: {} })
  t.after(() => { h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })
  const handler = h.handler()
  const put = (path, body) => call(handler, 'PUT', path, body)
  const post = (path, body) => call(handler, 'POST', path, body)
  const status = () => call(handler, 'GET', P + '/status')

  // 预置「导出端设备」：本机配置 + 凭据库里的 Token / Secret（导出绝不能带上它们）
  await put(P + '/settings', SOURCE_SETTINGS)
  await put(P + '/oauth/gitee/connect-token', { token: SECRET })
  await put(P + '/oauth/gitee/secret', { secret: SECRET })

  // 导出（默认密钥）：带版本前缀的加密文本 + 元信息；内容不含任何凭据、不含机器相关字段
  let r = await post(P + '/config/export', {})
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.schemaVersion, T.SCHEMA_VERSION)
  assert.equal(r.json.wireVersion, T.WIRE_VERSION)
  assert.equal(r.json.pluginVersion, require('../package.json').version)
  assert.match(r.json.text, /^DSHMMC1:[A-Za-z0-9+/]+={0,2}$/)
  assert.match(r.json.fileName, /^dsh-mm-config-v1-\d{8}-\d{6}\.txt$/)
  assert.equal(JSON.stringify(r.json).includes(SECRET), false, '导出响应不得包含凭据库里的 Token / Secret')
  assert.equal(r.json.config.gitBinary, undefined, '机器相关的 gitBinary 不导出')
  assert.deepEqual(
    Object.fromEntries(['mode', 'repoUrl', 'repoFullName', 'repoPrivate', 'branch', 'giteeAuthMode', 'refreshIntervalMin', 'notifyRemoteUpdate'].map((k) => [k, r.json.config[k]])),
    SOURCE_SETTINGS)
  const sourceText = r.json.text
  assert.equal(JSON.stringify(T.importConfig(sourceText)).includes(SECRET), false, '解密后的明文里也没有凭据')

  // 自定义密钥：导入需同一密钥；密钥错误 → 400
  r = await post(P + '/config/export', { passphrase: 'custom-key' })
  assert.equal(r.status, 200, r.text)
  const customText = r.json.text
  assert.notEqual(customText, sourceText, '不同密钥得到不同密文')
  r = await post(P + '/config/import', { text: customText })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /解密失败/)
  r = await post(P + '/config/import', { text: customText, passphrase: 'custom-key' })
  assert.equal(r.status, 200, r.text)

  // 切到「新设备」状态：本机是另一套配置
  await put(P + '/settings', OTHER_SETTINGS)
  r = await status()
  assert.equal(r.json.settings.mode, 'github')

  // preview：只解密预览，不落库
  r = await post(P + '/config/import', { text: sourceText, preview: true })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.json.preview, r.json.schemaVersion, r.json.config.mode, r.json.config.repoFullName], [true, 1, 'gitee', 'octo/cfg'])
  r = await status()
  assert.equal(r.json.settings.mode, 'github', 'preview 不改变本机设置')

  // 正式导入：按版本号迁移后覆盖本机设置；响应带回更新后的 settings
  r = await post(P + '/config/import', { text: sourceText })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.schemaVersion, T.SCHEMA_VERSION)
  r = await status()
  assert.deepEqual(
    Object.fromEntries(Object.keys(SOURCE_SETTINGS).map((k) => [k, r.json.settings[k]])),
    SOURCE_SETTINGS,
    '导入后本机设置为导出端配置')
  assert.equal(JSON.stringify(r.json).includes(SECRET), false, '状态接口不回显凭据')
  // 凭据库原样保留（导入不写、不删凭据）
  const rec = creds.store.get(plugin.__internals.credentialKey('gitee-connect-token'))
  assert.equal(rec && rec.payload && rec.payload.token, SECRET, '导入不删除 / 不修改已存凭据')

  // 非法导入：格式错误 / 未知版本 / 损坏 / 密钥错误 → 400，且不改变本机设置
  for (const bad of ['', 'not-a-config', 'DSHMMC9:AAAA']) {
    r = await post(P + '/config/import', { text: bad })
    assert.equal(r.status, 400, JSON.stringify(bad))
    assert.ok(r.json.error, '带明确错误原因')
  }
  r = await post(P + '/config/import', { text: 'DSHMMC1:' + Buffer.alloc(80, 7).toString('base64') })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /解密失败|损坏/)
  r = await post(P + '/config/import', { text: sourceText, passphrase: 'wrong-key' })
  assert.equal(r.status, 400)
  r = await status()
  assert.equal(r.json.settings.mode, 'gitee', '导入失败不改变本机设置')

  // 参数类型校验
  r = await post(P + '/config/export', { passphrase: 123 })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /密钥必须是字符串/)
  r = await post(P + '/config/import', { text: sourceText, passphrase: 123 })
  assert.equal(r.status, 400)
})
