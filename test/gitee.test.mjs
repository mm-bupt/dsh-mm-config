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
const APP = require('../src/github-app.js')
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

test('oauth：手动完成登录——浏览器到不了回环地址（dsh 在另一台机器）时把回调地址粘贴回来；完整地址 / query 串 / 单独的 code 都认；state 不符或换取失败不作废进行中的流程', async (t) => {
  // 解析：完整地址（前后夹着别的文字也行）/ query 串 / 单独的 code / 拒绝授权 / 什么都没有
  const cb = 'http://127.0.0.1:53198/oauth/callback/gitee?code=7fb3ab&state=8ba6'
  assert.deepEqual(O.parseGiteeCallback({ callback: cb }), { code: '7fb3ab', state: '8ba6', error: '', errorDescription: '' })
  assert.deepEqual(O.parseGiteeCallback({ callback: ` 无法访问此网站\n${cb}\n请检查输入` }), { code: '7fb3ab', state: '8ba6', error: '', errorDescription: '' }, '地址夹在报错文字里也能取到')
  assert.deepEqual(O.parseGiteeCallback({ callback: 'code=7fb3ab&state=8ba6' }), { code: '7fb3ab', state: '8ba6', error: '', errorDescription: '' }, '只有 query 串')
  assert.deepEqual(O.parseGiteeCallback({ callback: '?code=7fb3ab&state=8ba6' }), { code: '7fb3ab', state: '8ba6', error: '', errorDescription: '' })
  assert.deepEqual(O.parseGiteeCallback({ callback: 'http://127.0.0.1:53198/oauth/callback/gitee?error=access_denied&error_description=user%20denied' }), { code: '', state: '', error: 'access_denied', errorDescription: 'user denied' })
  assert.deepEqual(O.parseGiteeCallback({ callback: '7fb35df3acf1bdd0bd8c40ae7e605359' }), { code: '7fb35df3acf1bdd0bd8c40ae7e605359', state: '', error: '', errorDescription: '' }, '单独的 code：不校验 state')
  assert.deepEqual(O.parseGiteeCallback({ code: 'c-1', state: 's-1' }), { code: 'c-1', state: 's-1', error: '', errorDescription: '' }, '界面直接给 code / state')
  assert.equal(O.parseGiteeCallback({ callback: '随便一段话' }).code, '')
  assert.equal(O.parseGiteeCallback({}).code, '')
  assert.equal(O.parseGiteeCallback(null).code, '', '请求体不是对象时按空处理')
  assert.equal(O.parseGiteeCallback(['x']).code, '')

  // 换取：第 1 次 Gitee 拒绝（比如授权码已用过），第 2 次成功
  const replies = [
    { status: 400, body: { error: 'invalid_grant', error_description: '授权码已使用' } },
    { status: 200, body: { access_token: 'gt-1', expires_in: 86400, refresh_token: 'gr-1' } },
  ]
  const m = mockFetch(({ url }) => url === GITEE.TOKEN_URL
    ? replies.shift()
    : url === GITEE.API_BASE + '/user' ? { status: 200, body: { login: 'octo', name: 'Octo', avatar_url: '' } } : { status: 500, body: {} })
  t.after(() => m.restore())
  const saved = []
  const flow = O.createLoopbackFlow({
    port: 0, clientId: 'cid', clientSecret: CLIENT_SECRET, scope: GITEE.SCOPE, random: () => crypto.randomBytes(16),
    onToken: async (p) => { saved.push(p) },
  })
  t.after(() => flow.close())

  // 没有进行中的登录 / 没有进行中的流程时 resume 等价于 status
  await assert.rejects(() => flow.completeManually({ callback: cb }), /没有进行中的 Gitee 登录/)
  assert.deepEqual(flow.resume(), { phase: 'idle' })

  const r = await flow.begin()
  const state = new URL(r.authorizeUrl).searchParams.get('state')
  assert.deepEqual(flow.resume(), { phase: 'pending', authorizeUrl: r.authorizeUrl, already: true }, 'resume 取回同一个授权页地址')
  assert.equal((await flow.begin()).authorizeUrl, r.authorizeUrl, 'resume / 再次 begin 都不发起第二次流程')

  // state 不符（上一次登录留下的地址）→ 拒绝，但流程还在进行
  await assert.rejects(() => flow.completeManually({ callback: `http://127.0.0.1:53198/oauth/callback/gitee?code=old&state=stale` }), /不属于当前这次登录/)
  assert.equal(flow.status().phase, 'pending')
  // 用户在 Gitee 上拒绝了授权 → 把原因带回来，流程仍在进行
  await assert.rejects(() => flow.completeManually({ callback: 'http://127.0.0.1:53198/oauth/callback/gitee?error=access_denied&error_description=%E7%94%A8%E6%88%B7%E6%8B%92%E7%BB%9D' }), /Gitee 授权被拒绝：用户拒绝/)
  assert.equal(flow.status().phase, 'pending')
  assert.equal(saved.length, 0)
  // 没找到 code
  await assert.rejects(() => flow.completeManually({ callback: '随便一段话' }), /没有找到 code/)
  // Gitee 拒绝换取（授权码已用过）→ 报出原因，流程不作废：换一个新的 code 重试即可
  await assert.rejects(() => flow.completeManually({ callback: `http://127.0.0.1:53198/oauth/callback/gitee?code=used&state=${state}` }), /Gitee 拒绝了授权码换取.*授权码已使用/)
  assert.equal(flow.status().phase, 'pending', '换取失败不作废进行中的流程')
  assert.equal(saved.length, 0)
  // 用新的 code（只粘贴了 code，不带 state）→ 成功：换令牌时带的仍是发起时的 redirect_uri
  const done = await flow.completeManually({ callback: 'c-fresh-0123456789abcdef' })
  assert.equal(done.phase, 'authorized')
  assert.equal(saved.length, 1)
  assert.equal(saved[0].accessToken, 'gt-1')
  assert.equal(saved[0].provider, 'gitee')
  assert.equal(saved[0].user.login, 'octo')
  const exchange = m.calls.filter((c) => c.url === GITEE.TOKEN_URL)
  assert.deepEqual(exchange.map((c) => [c.form.code, c.form.client_secret, c.form.redirect_uri]),
    [['used', CLIENT_SECRET, `http://127.0.0.1:${r.port}${GITEE.LOOPBACK_PATH}`], ['c-fresh-0123456789abcdef', CLIENT_SECRET, `http://127.0.0.1:${r.port}${GITEE.LOOPBACK_PATH}`]])
  assert.ok(!JSON.stringify(saved).includes(CLIENT_SECRET), 'secret 不进 payload')
  // 完成后回环服务已关闭；再交一次回调没有流程可用了
  await assert.rejects(() => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: r.port, path: '/', agent: false }, (res) => resolve(res)).on('error', reject)), /ECONNREFUSED/)
  await assert.rejects(() => flow.completeManually({ callback: cb }), /没有进行中的 Gitee 登录/)
  assert.equal(flow.resume().phase, 'authorized')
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
  plugin.apply(h.ctx, { config: { giteeAuthMode: 'direct' } })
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

test('插件：浏览器到不了回环地址时手动完成 Gitee 登录——POST /oauth/callback 收下粘贴的回调地址后即为已登录；resume=1 只取回授权页地址；GitHub 不走回调', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-gitee-manual-'))
  process.env.DSH_HOME = home
  const creds = fakeCreds()
  const h = makeCtx(creds)
  plugin.apply(h.ctx, { config: { giteeAuthMode: 'direct' } })
  t.after(() => { h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })

  // 没有进行中的登录
  let r = await call(h.handler(), 'POST', P + '/oauth/callback?provider=gitee', { callback: 'http://127.0.0.1:53198/oauth/callback/gitee?code=c-1&state=s-1' })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /没有进行中的 Gitee 登录/)
  // GitHub 走设备码，不需要回调
  r = await call(h.handler(), 'POST', P + '/oauth/callback?provider=github', { callback: 'x' })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /只有 Gitee 登录需要回调/)

  await call(h.handler(), 'PUT', P + '/oauth/gitee/secret', { secret: CLIENT_SECRET })
  const m = mockFetch(({ url }) => url === GITEE.TOKEN_URL
    ? { status: 200, body: { access_token: 'gt-1', expires_in: 86400, refresh_token: 'gr-1' } }
    : url.startsWith(GITEE.API_BASE) ? { status: 200, body: url.endsWith('/user') ? { login: 'octo', name: 'Octo', avatar_url: '' } : [] } : { status: 500, body: {} })
  t.after(() => m.restore())
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee')
  assert.equal(r.status, 200, r.text)
  const authorizeUrl = r.json.authorizeUrl
  const state = new URL(authorizeUrl).searchParams.get('state')

  // 页面刷新后：resume 只取回同一个授权页地址，不发起第二次流程
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee&resume=1')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.json.already, r.json.phase, r.json.authorizeUrl], [true, 'pending', authorizeUrl])
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=github&resume=1')
  assert.deepEqual([r.json.provider, r.json.phase], ['github', 'idle'], 'GitHub 没有 resume：等价于 status，不去申请设备码')
  assert.ok(!m.calls.some((c) => c.url === APP.DEVICE_CODE_URL))

  // state 不符（多半是上一次登录留下的地址）→ 拒绝，流程仍在进行
  r = await call(h.handler(), 'POST', P + '/oauth/callback?provider=gitee', { callback: 'http://127.0.0.1:53198/oauth/callback/gitee?code=old&state=stale' })
  assert.equal(r.status, 400)
  assert.match(r.json.error, /不属于当前这次登录/)
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.equal(r.json.flow.phase, 'pending')

  // 用户从「无法访问」的那个页面复制来的完整地址 → 已登录
  r = await call(h.handler(), 'POST', P + '/oauth/callback?provider=gitee', { callback: `http://127.0.0.1:53198/oauth/callback/gitee?code=c-1&state=${state}` })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.json.ok, r.json.provider, r.json.phase], [true, 'gitee', 'authorized'])
  r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
  assert.equal(r.json.authorized, true)
  assert.equal(r.json.user.login, 'octo')
  assert.equal(r.json.flow.phase, 'authorized')
  const exchange = m.calls.find((c) => c.url === GITEE.TOKEN_URL)
  assert.deepEqual([exchange.form.code, exchange.form.client_secret, exchange.form.redirect_uri], ['c-1', CLIENT_SECRET, 'http://127.0.0.1:53198/oauth/callback/gitee'])
  // 手动完成同样会关掉回环服务（端口释放）
  await assert.rejects(() => new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port: 53198, path: '/', agent: false }, (res) => resolve(res)).on('error', reject)), /ECONNREFUSED/)
})

test('oauth：Gitee 中转单点登录（Connect Server）——Bearer Token 鉴权、start→poll 读后即焚、status 不泄露 pollToken、中转续期', async (t) => {
  const BASE = 'https://connect.example.com'
  const TOK = 'dmmc_secret_bearer_token'
  const pollReplies = [
    { status: 200, body: { status: 'pending' } },
    { status: 200, body: { status: 'ok', access_token: 'gt-c1', refresh_token: 'gr-c1', expires_in: 86400, token_type: 'bearer', scope: 'user_info projects' } },
  ]
  const m = mockFetch(({ url, method, headers, json }) => {
    if (url === BASE + '/api/client/verify') {
      if (headers.authorization !== 'Bearer ' + TOK) return { status: 401, body: { ok: false, error: '鉴权 Token 无效或已被删除' } }
      return { status: 200, body: { ok: true, tokenId: 'tok_1', tokenName: 'My Laptop', giteeConfigured: true, callbackUrl: BASE + '/oauth/gitee/callback', version: '0.1.0' } }
    }
    if (url === BASE + '/oauth/gitee/start' && method === 'POST') {
      if (headers.authorization !== 'Bearer ' + TOK) return { status: 401, body: { error: 'unauthorized' } }
      return { status: 200, body: { ok: true, authorizeUrl: BASE + '/oauth/gitee/login?id=lid-1', pollToken: 'pt-secret-999', expiresIn: 600, interval: 1 } }
    }
    if (url === BASE + '/oauth/gitee/poll' && method === 'POST') {
      assert.equal(headers.authorization, 'Bearer ' + TOK)
      assert.equal(json && json.pollToken, 'pt-secret-999')
      return pollReplies.shift() || { status: 200, body: { status: 'expired' } }
    }
    if (url === BASE + '/oauth/gitee/refresh' && method === 'POST') {
      if (headers.authorization !== 'Bearer ' + TOK) return { status: 401, body: { error: '鉴权 Token 无效或已被删除' } }
      if (json && json.refresh_token === 'gr-c1') return { status: 200, body: { access_token: 'gt-c2', expires_in: 86400 } }
      return { status: 400, body: { error: 'invalid_grant', error_description: 'refresh_token expired' } }
    }
    if (url === GITEE.API_BASE + '/user') {
      assert.equal(headers.authorization, 'token gt-c1')
      return { status: 200, body: { login: 'mm-gitee', name: 'MM Gitee', avatar_url: '' } }
    }
    return { status: 404, body: {} }
  })
  t.after(() => m.restore())

  // 校验接口：有效 Token 通过；无效 Token 拒绝
  const v = await O.verifyGiteeConnect({ connectUrl: BASE + '/', connectToken: TOK })
  assert.deepEqual([v.ok, v.tokenName, v.giteeConfigured], [true, 'My Laptop', true])
  await assert.rejects(() => O.verifyGiteeConnect({ connectUrl: BASE, connectToken: 'wrong' }), /鉴权 Token 无效/)

  // 完整 start -> poll -> onToken
  const saved = []
  const flow = O.createGiteeConnectFlow({
    connectUrl: () => BASE,
    connectToken: async () => TOK,
    onToken: async (p) => { saved.push(p) },
  })
  t.after(() => flow.close())
  const started = await flow.begin()
  assert.equal(started.phase, 'pending')
  assert.equal(started.mode, 'connect')
  assert.equal(started.authorizeUrl, BASE + '/oauth/gitee/login?id=lid-1')
  assert.equal(JSON.stringify(flow.status()).includes('pt-secret-999'), false, 'status 不得暴露 pollToken')
  assert.equal(JSON.stringify(flow.status()).includes(TOK), false, 'status 不得暴露 Bearer Token')
  assert.equal(flow.resume().authorizeUrl, started.authorizeUrl)
  assert.equal((await flow.begin()).already, true)

  // 等待两轮轮询（1s + 1s）完成登录
  const deadline = Date.now() + 5000
  while (flow.status().phase === 'pending' && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100))
  }
  assert.equal(flow.status().phase, 'authorized')
  assert.equal(saved.length, 1)
  assert.deepEqual([saved[0].accessToken, saved[0].refreshToken, saved[0].provider, saved[0].authMode, saved[0].connectUrl, saved[0].user.login],
    ['gt-c1', 'gr-c1', 'gitee', 'connect', BASE, 'mm-gitee'])
  assert.equal(JSON.stringify(saved).includes(TOK), false, 'Bearer Token 不进 gitee-token payload')

  // 中转续期：沿用旧 refreshToken；401 / invalid_grant 判定为 invalid
  const r1 = await O.refreshGiteeViaConnect({ connectUrl: BASE, connectToken: TOK, refreshToken: 'gr-c1' })
  assert.equal(r1.status, 'ok')
  assert.deepEqual([r1.payload.accessToken, r1.payload.refreshToken], ['gt-c2', 'gr-c1'])
  const rBadGrant = await O.refreshGiteeViaConnect({ connectUrl: BASE, connectToken: TOK, refreshToken: 'gr-dead' })
  assert.equal(rBadGrant.status, 'invalid')
  const rBadTok = await O.refreshGiteeViaConnect({ connectUrl: BASE, connectToken: 'revoked', refreshToken: 'gr-c1' })
  assert.equal(rBadTok.status, 'invalid')
})

test('oauth：probeGiteeConnect 首次失败不立即判不可连，在超时窗口内重试，满超时后才返回「应用服务器不可连」', async (t) => {
  let attempts = 0
  const m = mockFetch(({ url }) => {
    if (url === 'https://retry.test/healthz') {
      attempts += 1
      if (attempts === 1) throw new Error('ECONNREFUSED')
      return { status: 200, body: { ok: true, version: '0.1.0' } }
    }
    if (url === 'https://down.test/healthz') {
      attempts += 1
      throw new Error('ECONNREFUSED')
    }
    return { status: 404, body: {} }
  })
  t.after(() => m.restore())

  // 第 1 次失败、第 2 次连上 → 不报不可连，返回 reachable:true
  const okRes = await O.probeGiteeConnect({ connectUrl: 'https://retry.test', timeoutMs: 300, retryDelayMs: 30 })
  assert.equal(okRes.reachable, true)
  assert.equal(okRes.error, null)
  assert.equal(attempts, 2, '第 1 次失败后应重试并在第 2 次成功')

  // 持续失败 → 重试至满超时窗口后才返回 reachable:false
  attempts = 0
  const t0 = Date.now()
  const failRes = await O.probeGiteeConnect({ connectUrl: 'https://down.test', timeoutMs: 120, retryDelayMs: 30 })
  const elapsed = Date.now() - t0
  assert.deepEqual([failRes.reachable, failRes.error], [false, '应用服务器不可连'])
  assert.ok(attempts >= 2, '超时窗口内应多次重试')
  assert.ok(elapsed >= 100, `应等满超时窗口后再返回不可连，实际 ${elapsed}ms`)
})

test('插件：Gitee 默认走中转单点登录（connect）——保存 Token 存凭据库不回显、测试连接、单点登录与续期全程不接触 Client Secret', async (t) => {
  const prevHome = process.env.DSH_HOME
  const prevProbeTimeout = GITEE.CONNECT_PROBE_TIMEOUT_MS
  GITEE.CONNECT_PROBE_TIMEOUT_MS = 100
  const home = mkdtempSync(join(tmpdir(), 'dmmc-gitee-connect-'))
  process.env.DSH_HOME = home
  const creds = fakeCreds()
  const h = makeCtx(creds)
  plugin.apply(h.ctx, { config: {} })
  t.after(() => { GITEE.CONNECT_PROBE_TIMEOUT_MS = prevProbeTimeout; h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })

  // 默认模式就是 connect，状态接口不暴露内置固定 IP，未填鉴权 Token 时拒绝 begin
  let r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.gitee.authMode, 'connect')
  assert.equal(r.json.gitee.connectConfigured, true)
  assert.equal(r.json.gitee.connectUrlSource, 'builtin')
  assert.equal(r.json.gitee.connectTokenConfigured, false)
  assert.equal(JSON.stringify(r.json).includes('39.96.114.109'), false, '状态接口不暴露内置固定 IP')
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee')
  assert.equal(r.status, 400)
  assert.match(r.json.error, /鉴权 Token/)

  // 自定义中转地址并保存 Token（Token 绝不回显在 /status）
  const BASE = 'https://connect.test.local'
  const TOK = 'dmmc_tok_live_123'
  r = await call(h.handler(), 'PUT', P + '/settings', { giteeConnectUrl: BASE + '/' })
  assert.equal(r.status, 200, r.text)
  r = await call(h.handler(), 'PUT', P + '/oauth/gitee/connect-token', { token: TOK })
  assert.equal(r.status, 200, r.text)
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.gitee.connectConfigured, true)
  assert.equal(r.json.gitee.connectUrlSource, 'settings')
  assert.equal(r.json.gitee.connectTokenConfigured, true)
  assert.equal(JSON.stringify(r.json).includes(TOK), false, '状态接口不回显鉴权 Token')

  let healthUp = false
  let pollDone = false
  let refreshed = false
  const m = mockFetch(({ url, headers, json }) => {
    if (url === BASE + '/healthz') {
      if (!healthUp) throw new Error('ECONNREFUSED')
      return { status: 200, body: { ok: true, version: '0.1.0' } }
    }
    if (url === BASE + '/api/client/verify') {
      assert.equal(headers.authorization, 'Bearer ' + TOK)
      return { status: 200, body: { ok: true, tokenId: 'tok_9', tokenName: 'Office PC', giteeConfigured: true, callbackUrl: BASE + '/oauth/gitee/callback', version: '0.1.0' } }
    }
    if (url === BASE + '/oauth/gitee/start') {
      assert.equal(headers.authorization, 'Bearer ' + TOK)
      return { status: 200, body: { ok: true, authorizeUrl: BASE + '/oauth/gitee/login?id=abc', pollToken: 'pt-1', expiresIn: 600, interval: 1 } }
    }
    if (url === BASE + '/oauth/gitee/poll') {
      assert.equal(headers.authorization, 'Bearer ' + TOK)
      if (!pollDone) { pollDone = true; return { status: 200, body: { status: 'ok', access_token: 'gt-old', refresh_token: 'gr-1', expires_in: 1 } } }
      return { status: 200, body: { status: 'expired' } }
    }
    if (url === BASE + '/oauth/gitee/refresh') {
      assert.equal(headers.authorization, 'Bearer ' + TOK)
      assert.equal(json.refresh_token, 'gr-1')
      refreshed = true
      return { status: 200, body: { access_token: 'gt-renewed', refresh_token: 'gr-2', expires_in: 86400 } }
    }
    if (url === GITEE.API_BASE + '/user') {
      return { status: 200, body: { login: 'sso-user', name: 'SSO User', avatar_url: '' } }
    }
    if (url.startsWith(GITEE.API_BASE + '/user/repos')) {
      assert.equal(headers.authorization, 'token gt-renewed', '临近到期应先经中转服务续期再调 Gitee API')
      return { status: 200, body: [{ name: 'cfg', full_name: 'sso-user/cfg', private: true, html_url: 'h' }] }
    }
    return { status: 404, body: {} }
  })
  t.after(() => m.restore())

  // 自动探测：目标不可达 → 返回 reachable:false 与「应用服务器不可连」并写入 status；恢复可达后强制探测变为 true
  r = await call(h.handler(), 'GET', P + '/oauth/gitee/connect/probe')
  assert.equal(r.status, 200)
  assert.deepEqual([r.json.reachable, r.json.error], [false, '应用服务器不可连'])
  r = await call(h.handler(), 'GET', P + '/status')
  assert.deepEqual([r.json.gitee.connectReachable, r.json.gitee.connectProbeError], [false, '应用服务器不可连'])
  healthUp = true
  r = await call(h.handler(), 'GET', P + '/oauth/gitee/connect/probe?refresh=1')
  assert.equal(r.status, 200)
  assert.deepEqual([r.json.reachable, r.json.version, r.json.error], [true, '0.1.0', null])

  // 测试连接
  r = await call(h.handler(), 'POST', P + '/oauth/gitee/connect/test', {})
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.json.ok, r.json.tokenName, r.json.giteeConfigured], [true, 'Office PC', true])

  // 发起登录 → 返回中转域名入口地址，不暴露 Gitee client_id / secret
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.authorizeUrl, BASE + '/oauth/gitee/login?id=abc')
  assert.equal(r.json.phase, 'pending')

  // resume=1 取回同一个单点登录地址
  r = await call(h.handler(), 'POST', P + '/oauth/begin?provider=gitee&resume=1')
  assert.deepEqual([r.json.already, r.json.authorizeUrl], [true, BASE + '/oauth/gitee/login?id=abc'])

  // 等待轮询完成登录
  const deadline = Date.now() + 4000
  while (Date.now() < deadline) {
    r = await call(h.handler(), 'GET', P + '/oauth/status?provider=gitee')
    if (r.json.authorized) break
    await new Promise((res) => setTimeout(res, 100))
  }
  assert.equal(r.json.authorized, true)
  assert.equal(r.json.user.login, 'sso-user')

  // 令牌 expires_in=1 秒（已落入提前续期窗口）→ 调仓库列表自动走中转服务 /oauth/gitee/refresh 续期！
  r = await call(h.handler(), 'GET', P + '/oauth/repos?provider=gitee')
  assert.equal(r.status, 200, r.text)
  assert.equal(refreshed, true)
  assert.deepEqual(r.json.repos.map((x) => x.fullName), ['sso-user/cfg'])
  const renewedRec = creds.store.get(plugin.__internals.credentialKey('gitee-token')).payload
  assert.deepEqual([renewedRec.accessToken, renewedRec.refreshToken, renewedRec.authMode, renewedRec.connectUrl],
    ['gt-renewed', 'gr-2', 'connect', BASE], '续期后保留 authMode 与 connectUrl 供下一次续期')

  // 清除鉴权 Token
  r = await call(h.handler(), 'POST', P + '/oauth/gitee/connect-token/clear')
  assert.equal(r.status, 200)
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.gitee.connectTokenConfigured, false)
})
