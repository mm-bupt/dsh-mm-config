/**
 * Gitee：授权码 + 本机回环回调登录（需 client_secret）、令牌续期（refresh_token）、API v5 请求头、
 * 以及插件的 provider 参数路由（登录 / 状态 / 仓库列表 / 退出）。与 GitHub 共用令牌管理与同步逻辑。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import crypto from 'node:crypto'

const require = createRequire(import.meta.url)
const O = require('../src/oauth.js')
const G = require('../src/git.js')
const GITEE = require('../src/gitee-app.js')
const plugin = require('../src/index.js')

// ── fetch mock ──────────────────────────────────────────────────────────────

function mockFetch(handler) {
  const orig = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, opts = {}) => {
    const headers = Object.fromEntries(Object.entries(opts.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
    const form = typeof opts.body === 'string' && /urlencoded/.test(headers['content-type'] || '') ? Object.fromEntries(new URLSearchParams(opts.body)) : null
    const call = { url: String(url), method: opts.method || 'GET', form, headers, json: typeof opts.body === 'string' && /json/.test(headers['content-type'] || '') ? JSON.parse(opts.body) : null }
    calls.push(call)
    const r = await handler(call)
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => (r.text !== undefined ? r.text : JSON.stringify(r.body ?? null)) }
  }
  return { calls, restore: () => { globalThis.fetch = orig } }
}

const P = '/dsh-mm-config/api'
const CLIENT_SECRET = 'sec-ret'

test('oauth：Gitee 授权码换取与续期都带 client_secret；续期响应没有 refresh_token 时沿用旧的', async () => {
  const replies = [
    { status: 200, body: { access_token: 'gt-1', token_type: 'bearer', expires_in: 86400, refresh_token: 'gr-1', scope: 'user_info projects', created_at: 1 } },
    { status: 200, body: { access_token: 'gt-2', token_type: 'bearer', expires_in: 86400 } },
    { status: 400, body: { error: 'invalid_grant', error_description: 'refresh_token 无效' } },
  ]
  const m = mockFetch(({ url }) => url === GITEE.TOKEN_URL ? replies.shift() : { status: 500, body: {} })
  try {
    const t1 = await O.exchangeGiteeCode({ code: 'c-1', clientId: 'cid', clientSecret: CLIENT_SECRET, redirectUri: O.giteeRedirectUri() })
    assert.equal(t1.accessToken, 'gt-1')
    assert.equal(t1.refreshToken, 'gr-1')
    assert.ok(t1.expiresAt > Date.now() + 86000e3 && t1.expiresAt <= Date.now() + 86400e3, 'expires_in 1 天换算为绝对时间')
    assert.deepEqual([m.calls[0].url, m.calls[0].form.grant_type, m.calls[0].form.code, m.calls[0].form.client_id, m.calls[0].form.client_secret, m.calls[0].form.redirect_uri],
      [GITEE.TOKEN_URL, 'authorization_code', 'c-1', 'cid', CLIENT_SECRET, 'http://127.0.0.1:53198/oauth/callback/gitee'])
    const t2 = await O.refreshGiteeToken({ clientId: 'cid', clientSecret: CLIENT_SECRET, refreshToken: 'gr-1' })
    assert.equal(t2.status, 'ok')
    assert.equal(t2.payload.accessToken, 'gt-2')
    assert.equal(t2.payload.refreshToken, 'gr-1', 'Gitee 不轮换刷新令牌时沿用旧的')
    assert.equal(m.calls[1].form.grant_type, 'refresh_token')
    assert.equal(m.calls[1].form.refresh_token, 'gr-1')
    assert.equal(m.calls[1].form.client_secret, CLIENT_SECRET, '续期也要 client_secret')
    const bad = await O.refreshGiteeToken({ clientId: 'cid', clientSecret: CLIENT_SECRET, refreshToken: 'gr-dead' })
    assert.equal(bad.status, 'invalid')
    assert.match(bad.error, /invalid_grant/)
    const noSecret = await O.refreshGiteeToken({ clientId: 'cid', clientSecret: '', refreshToken: 'gr-1' })
    assert.equal(noSecret.status, 'invalid')
    assert.match(noSecret.error, /Client Secret/)
  } finally { m.restore() }
})

test('oauth：Gitee REST 用 Authorization: token，401 → GITEE_UNAUTHORIZED；仓库 / 用户字段归一化', async () => {
  const m = mockFetch(({ url, headers }) => {
    if (headers.authorization !== 'token gt-1') return { status: 401, body: { message: '401 Unauthorized' } }
    if (url === GITEE.API_BASE + '/user') return { status: 200, body: { login: 'octo', name: '小章鱼', avatar_url: 'https://gitee.com/a.png' } }
    if (url.startsWith(GITEE.API_BASE + '/user/repos')) return { status: 200, body: [
      { name: 'cfg', full_name: 'octo/cfg', private: true, html_url: 'https://gitee.com/octo/cfg', description: 'd' },
      { name: 'pub', full_name: 'octo/pub', private: false, public: true, html_url: 'https://gitee.com/octo/pub' },
      { name: 'legacy', full_name: 'octo/legacy', public: 0, html_url: 'x' },
    ] }
    if (url === GITEE.API_BASE + '/repos/octo/cfg') return { status: 200, body: { name: 'cfg', full_name: 'octo/cfg', private: true } }
    if (url === GITEE.API_BASE + '/repos/octo/missing') return { status: 404, body: { message: '404 Not Found' } }
    return { status: 404, body: {} }
  })
  try {
    const u = await O.getUser('gt-1', 'gitee')
    assert.equal(u.login, 'octo')
    assert.equal(u.name, '小章鱼')
    const repos = await O.listRepos('gt-1', 'gitee')
    assert.deepEqual(repos.map((r) => [r.fullName, r.private]), [['octo/cfg', true], ['octo/pub', false], ['octo/legacy', true]])
    assert.ok(!m.calls[1].url.includes('affiliation'), 'Gitee 的 /user/repos 不带 GitHub 专属的 affiliation 参数')
    assert.equal((await O.getRepo('gt-1', 'octo/cfg', 'gitee')).fullName, 'octo/cfg')
    assert.equal(await O.getRepo('gt-1', 'octo/missing', 'gitee'), null)
    await assert.rejects(() => O.getUser('bad', 'gitee'), (e) => e.code === 'GITEE_UNAUTHORIZED' && e.status === 401 && /Gitee HTTP 401/.test(e.message))
    assert.equal(O.isUnauthorized(O.unauthorizedError(undefined, 'gitee')), true)
    assert.match(O.unauthorizedMessage('gitee'), /重新登录 Gitee/)
    assert.equal(G.parseRepoUrl('https://gitee.com/octo/cfg.git').kind, 'gitee')
    assert.equal(G.providerCloneUrl('gitee', 'octo/cfg'), 'https://gitee.com/octo/cfg.git')
    assert.equal(G.gitUsernameForUrl('https://gitee.com/octo/cfg.git'), 'oauth2')
  } finally { m.restore() }
})

test('oauth：回环回调登录——begin 起本机服务并给出授权页地址；回调 code+state 正确 → 换令牌落库并回「成功」页；state 不符 → 报错', async (t) => {
  const m = mockFetch(({ url }) => url === GITEE.TOKEN_URL
    ? { status: 200, body: { access_token: 'gt-1', expires_in: 86400, refresh_token: 'gr-1' } }
    : url === GITEE.API_BASE + '/user' ? { status: 200, body: { login: 'octo', name: 'Octo', avatar_url: '' } } : { status: 500, body: {} })
  t.after(() => m.restore())
  const saved = []
  const flow = O.createLoopbackFlow({
    port: 0, clientId: 'cid', clientSecret: CLIENT_SECRET, scope: GITEE.SCOPE, random: () => crypto.randomBytes(16),
    onToken: async (p) => { saved.push(p) },
  })
  t.after(() => flow.close())
  assert.equal(flow.status().phase, 'idle')
  const r = await flow.begin()
  assert.equal(r.phase, 'pending')
  const port = r.port
  const au = new URL(r.authorizeUrl)
  assert.equal(au.origin + au.pathname, GITEE.AUTHORIZE_URL)
  assert.equal(au.searchParams.get('client_id'), 'cid')
  assert.equal(au.searchParams.get('redirect_uri'), `http://127.0.0.1:${port}${GITEE.LOOPBACK_PATH}`, 'redirect_uri 与实际监听端口一致（生产为固定 53198）')
  assert.equal(au.searchParams.get('response_type'), 'code')
  const state = au.searchParams.get('state')
  assert.ok(state && state.length >= 8)
  assert.equal(JSON.stringify(flow.status()).includes(state), false, 'status 不暴露 state')
  // 幂等：进行中再次 begin 返回同一授权页
  assert.equal((await flow.begin()).already, true)

  // state 不符 → 400 + 流程报错
  const badRes = await new Promise((resolve) => http.get(`http://127.0.0.1:${port}${GITEE.LOOPBACK_PATH}?code=x&state=wrong`, (res) => { let b = ''; res.on('data', (c) => { b += c }); res.on('end', () => resolve({ status: res.statusCode, body: b })) }))
  // 流程已失败并关闭服务；重新发起一次正确的
  assert.ok([200, 400, 500].includes(badRes.status))
  assert.equal(flow.status().phase, 'error')
  flow.cancel()
  const r2 = await flow.begin()
  const port2 = r2.port
  const okRes = await new Promise((resolve) => http.get(`http://127.0.0.1:${port2}${GITEE.LOOPBACK_PATH}?code=c-1&state=${new URL(r2.authorizeUrl).searchParams.get('state')}`, (res) => { let b = ''; res.on('data', (c) => { b += c }); res.on('end', () => resolve({ status: res.statusCode, body: b })) }))
  assert.equal(okRes.status, 200)
  assert.match(okRes.body, /授权成功/)
  assert.equal(flow.status().phase, 'authorized')
  assert.equal(saved.length, 1)
  assert.equal(saved[0].accessToken, 'gt-1')
  assert.equal(saved[0].provider, 'gitee')
  assert.equal(saved[0].clientId, 'cid')
  assert.equal(saved[0].user.login, 'octo')
  assert.ok(!JSON.stringify(saved).includes(CLIENT_SECRET), 'secret 不进 payload')
  // 回调完成后服务已关闭
  await assert.rejects(() => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: port2, path: '/', agent: false }, (res) => resolve(res)).on('error', reject)), /ECONNREFUSED/)
})

// ── 插件 HTTP 层 ─────────────────────────────────────────────────────────────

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

test('插件：Gitee 登录走回环回调（未填 Secret 时拒绝；填后 begin 返回授权页；回调后状态为已登录）；仓库列表走 Gitee API；退出只清 Gitee', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-gitee-'))
  delete process.env.DSH_HOME
  const creds = fakeCreds()
  const h = makeCtx(creds)
  process.env.DSH_HOME = home
  plugin.apply(h.ctx, { config: {} })
  t.after(() => { h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })

  // 内置 Client ID（插件作者的 Gitee 应用），Secret 未配置
  let r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.gitee.appConfigured, true)
  assert.equal(r.json.gitee.appSource, 'builtin')
  assert.equal(r.json.gitee.appConfigured && true, true)
  assert.equal(r.json.gitee.secretConfigured, false)
  assert.equal(r.json.gitee.callbackUrl, 'http://127.0.0.1:53198/oauth/callback/gitee')
  assert.equal(r.json.github.appConfigured, true, 'GitHub 状态不受影响')
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee')
  assert.equal(r.status, 400)
  assert.match(r.json.error, /Client Secret/)
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.deepEqual([r.json.provider, r.json.authorized], ['gitee', false])

  // 保存 Secret（只写不读回）
  r = await call(h.handler(), 'PUT', P + '/oauth/gitee/secret', { secret: CLIENT_SECRET })
  assert.equal(r.status, 200, r.text)
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.gitee.secretConfigured, true)
  assert.equal(JSON.stringify(r.json).includes(CLIENT_SECRET), false, '状态接口不回显 secret')
  r = await call(h.handler(), 'PUT', P + '/oauth/gitee/secret', { secret: '' })
  assert.equal(r.status, 400)

  // begin：起回环服务（固定端口 53198）并给出授权页
  const m = mockFetch(({ url }) => url === GITEE.TOKEN_URL
    ? { status: 200, body: { access_token: 'gt-1', expires_in: 86400, refresh_token: 'gr-1' } }
    : url.startsWith(GITEE.API_BASE) ? { status: 200, body: url.endsWith('/user') ? { login: 'octo', name: 'Octo', avatar_url: '' } : [{ name: 'cfg', full_name: 'octo/cfg', private: true, html_url: 'h' }] }
      : { status: 500, body: {} })
  t.after(() => m.restore())
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.provider, 'gitee')
  assert.equal(r.json.phase, 'pending')
  const state = new URL(r.json.authorizeUrl).searchParams.get('state')
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.equal(r.json.flow.phase, 'pending')
  // 模拟 Gitee 回调
  const cb = await new Promise((resolve) => http.get(`http://127.0.0.1:53198${GITEE.LOOPBACK_PATH}?code=c-1&state=${state}`, (res) => { let b = ''; res.on('data', (c) => { b += c }); res.on('end', () => resolve({ status: res.statusCode, body: b })) }))
  assert.equal(cb.status, 200)
  await new Promise((r2) => setTimeout(r2, 50))
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.equal(r.json.authorized, true)
  assert.equal(r.json.user.login, 'octo')
  assert.equal(r.json.refreshable, true)
  assert.ok(r.json.tokenExpiresAt > Date.now() + 86000e3)
  const stored = creds.store.get(plugin.__internals.credentialKey('gitee-token')).payload
  assert.equal(stored.provider, 'gitee')
  assert.ok(!JSON.stringify(stored).includes(CLIENT_SECRET))

  // 仓库列表走 Gitee API（Authorization: token）
  r = await call(h.handler(), 'GET', P + '/oauth/repos?provider=gitee')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json.repos.map((x) => x.fullName), ['octo/cfg'])
  const apiCall = m.calls.find((c) => c.url.startsWith(GITEE.API_BASE + '/user/repos'))
  assert.ok(apiCall && apiCall.headers.authorization === 'token gt-1')
  // GitHub 的仓库列表不受影响（GitHub 未登录 → 401）
  r = await call(h.handler(), 'GET', P + '/oauth/repos')
  assert.equal(r.status, 401)

  // 退出只清 Gitee 令牌
  r = await call(h.handler(), 'POST', P + '/oauth/logout?provider=gitee')
  assert.equal(r.status, 200)
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.equal(r.json.authorized, false)
})
