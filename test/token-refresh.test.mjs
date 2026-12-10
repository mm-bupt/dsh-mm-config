/**
 * GitHub 访问令牌续期：Device Flow 保存刷新令牌 → 到期前主动续期 / 401 续期重试 / 续不了作废。
 * 重点验证续期经 modifyRecord（进程内串行、返回 undefined = 不改）完成时的并发正确性，
 * 以及 git 托管令牌时清空 credential.helper。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import net from 'node:net'
import http from 'node:http'

const require = createRequire(import.meta.url)
const G = require('../src/git.js')
const O = require('../src/oauth.js')
const APP = require('../src/github-app.js')
const plugin = require('../src/index.js')

// ── 工具 ─────────────────────────────────────────────────────────────────────

/** fetch mock：记录 form / headers（headers 的键小写），handler 返回 { status, body | text }。 */
function mockFetch(handler) {
  const orig = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, opts = {}) => {
    const headers = Object.fromEntries(Object.entries(opts.headers || {}).map(([k, v]) => [k.toLowerCase(), v]))
    const form = typeof opts.body === 'string' && /urlencoded/.test(headers['content-type'] || '') ? Object.fromEntries(new URLSearchParams(opts.body)) : null
    const call = { url: String(url), method: opts.method || 'GET', form, headers }
    calls.push(call)
    const r = await handler(call)
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => (r.text !== undefined ? r.text : JSON.stringify(r.body ?? null)) }
  }
  return { calls, restore: () => { globalThis.fetch = orig } }
}

/** 与 dsh-credentials-local 的 modifyRecord 契约一致：进程内串行；mutate 返回 undefined = 不改并返回当前记录。 */
function fakeStore(initialPayload) {
  let rec = initialPayload ? { kind: 'grant', payload: initialPayload } : undefined
  let chain = Promise.resolve()
  const writes = []
  return {
    writes,
    get: () => rec,
    read: async () => { const p = O.grantPayload(rec); return p && p.accessToken && !p.invalid ? p : null },
    modify: (mutate) => {
      const run = chain.then(async () => { const next = await mutate(rec); if (next !== undefined) { rec = next; writes.push(next) } return rec })
      chain = run.catch(() => {})
      return run
    },
  }
}

const USER = { login: 'octo', name: 'Octo', avatar: '' }
const HOUR = 3600e3
/** 签发了 7 小时、还没到续期窗口的令牌。 */
const LIVE = { accessToken: 'tok-live', scope: 'repo', tokenType: 'bearer', refreshToken: 'rt-live', expiresAt: Date.now() + 7 * HOUR, refreshTokenExpiresAt: Date.now() + 150 * 24 * HOUR, user: USER, clientId: APP.CLIENT_ID, obtainedAt: Date.now() }

/** 可切场景的 GitHub 假环境：refreshReply 决定续期响应；goodTokens 之外的令牌一律 401。 */
function fakeGithub() {
  const state = { refreshReply: null, refreshCalls: 0, goodTokens: new Set(['tok-live', 'tok-new']) }
  const handler = ({ url, form, headers }) => {
    if (url === APP.TOKEN_URL) {
      state.refreshCalls += 1
      if (state.refreshReply) return state.refreshReply
      return { status: 200, body: { access_token: 'tok-new', expires_in: 28800, refresh_token: 'rt-new', refresh_token_expires_in: 15897600, scope: 'repo', token_type: 'bearer' } }
    }
    if (url.startsWith(APP.API_BASE)) {
      const bearer = headers.authorization || ''
      return state.goodTokens.has(bearer.replace(/^Bearer /, '')) ? { status: 200, body: { login: 'octo', name: 'Octo', avatar_url: '' } } : { status: 401, body: { message: 'Bad credentials' } }
    }
    return { status: 404, body: {} }
  }
  return { state, handler, refreshCalls: () => state.refreshCalls }
}

function manager(store) {
  return O.createTokenManager({ clientId: () => APP.CLIENT_ID, read: store.read, modify: store.modify, log: () => {} })
}

const isUnauthorized = (e) => e && e.code === 'GITHUB_UNAUTHORIZED' && e.status === 401

// ── oauth 原语 ───────────────────────────────────────────────────────────────

test('oauth：设备码换 token 时保存刷新令牌与到期时间；不过期的令牌没有这两个字段', async () => {
  const before = Date.now()
  const m = mockFetch(({ form }) => form.grant_type === 'urn:ietf:params:oauth:grant-type:device_code'
    ? { status: 200, body: { access_token: 'tok', expires_in: 28800, refresh_token: 'ghr_1', refresh_token_expires_in: 15897600, scope: 'repo', token_type: 'bearer' } }
    : { status: 500, body: {} })
  try {
    const r = await O.pollDeviceToken(APP.CLIENT_ID, 'dc')
    assert.equal(r.status, 'ok')
    assert.equal(r.payload.accessToken, 'tok')
    assert.equal(r.payload.refreshToken, 'ghr_1')
    assert.ok(r.payload.expiresAt >= before + 28800e3 && r.payload.expiresAt <= Date.now() + 28800e3, 'expires_in 换算为绝对时间')
    assert.ok(r.payload.refreshTokenExpiresAt >= before + 15897600e3)
  } finally { m.restore() }

  const m2 = mockFetch(() => ({ status: 200, body: { access_token: 'tok', scope: 'repo' } }))
  try {
    const r = await O.pollDeviceToken(APP.CLIENT_ID, 'dc')
    assert.equal(r.payload.expiresAt, undefined)
    assert.equal(r.payload.refreshToken, undefined)
  } finally { m2.restore() }
})

test('oauth：续期请求不带 client_secret；bad_refresh_token 判定为只能重新登录；服务端故障抛出', async () => {
  const replies = [
    { status: 400, body: { error: 'bad_refresh_token', error_description: 'The refresh token is incorrect or expired' } },
    { status: 200, body: { access_token: 'tok2', expires_in: 28800, refresh_token: 'ghr_2', refresh_token_expires_in: 15897600 } },
  ]
  const m = mockFetch(({ url }) => url === APP.TOKEN_URL ? replies.shift() : { status: 500, body: {} })
  try {
    const bad = await O.refreshAccessToken(APP.CLIENT_ID, 'ghr_dead')
    assert.equal(bad.status, 'invalid')
    assert.match(bad.error, /bad_refresh_token/)
    const ok = await O.refreshAccessToken(APP.CLIENT_ID, 'ghr_1')
    assert.equal(ok.status, 'ok')
    assert.equal(ok.payload.accessToken, 'tok2')
    assert.equal(ok.payload.refreshToken, 'ghr_2')
    for (const call of m.calls) {
      assert.equal(call.url, APP.TOKEN_URL)
      assert.equal(call.form.client_id, APP.CLIENT_ID)
      assert.equal(call.form.grant_type, 'refresh_token')
      assert.ok(call.form.refresh_token)
      assert.equal(call.form.client_secret, undefined, 'Device Flow 签发的令牌续期不需要 client_secret')
      assert.equal(call.headers.accept, 'application/json')
    }
  } finally { m.restore() }

  const m2 = mockFetch(() => ({ status: 503, text: '<html>oops</html>' }))
  try {
    await assert.rejects(() => O.refreshAccessToken(APP.CLIENT_ID, 'ghr_1'), /续期失败（HTTP 503/)
    const noClient = await O.refreshAccessToken('', 'ghr_1')
    assert.equal(noClient.status, 'invalid')
    assert.match(noClient.error, /Client ID/)
  } finally { m2.restore() }
})

test('oauth：REST 401 的错误带 status 与 GITHUB_UNAUTHORIZED 标记', async () => {
  const m = mockFetch(() => ({ status: 401, body: { message: 'Bad credentials' } }))
  try {
    await assert.rejects(() => O.getUser('tok'), (e) => isUnauthorized(e) && /HTTP 401: Bad credentials/.test(e.message))
    assert.equal(O.isUnauthorized(O.unauthorizedError()), true)
  } finally { m.restore() }
})

// ── 令牌管理器 ───────────────────────────────────────────────────────────────

test('令牌管理器：临近到期 → 先续期再调用；刷新令牌被轮换成新的；user / clientId 保留', async () => {
  const gh = fakeGithub()
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-old', refreshToken: 'rt-old', expiresAt: Date.now() + 60e3 })
    const mgr = manager(store)
    const seen = []
    const r = await mgr.request(async (t) => { seen.push(t.accessToken); return O.getUser(t.accessToken).then((u) => u.login) })
    assert.equal(r, 'octo')
    assert.deepEqual(seen, ['tok-new'], '调用方只见到续期后的令牌')
    assert.equal(gh.refreshCalls(), 1)
    const saved = O.grantPayload(store.get())
    assert.equal(saved.accessToken, 'tok-new')
    assert.equal(saved.refreshToken, 'rt-new', '旧的刷新令牌已随本次续期作废，必须换成新的')
    assert.equal(saved.user.login, 'octo')
    assert.equal(saved.clientId, APP.CLIENT_ID)
    assert.ok(saved.expiresAt > Date.now() + 7 * HOUR && saved.refreshTokenExpiresAt > Date.now() + 180 * 24 * HOUR)
    const refreshCall = m.calls.find((c) => c.url === APP.TOKEN_URL)
    assert.equal(refreshCall.form.refresh_token, 'rt-old')
    assert.equal(refreshCall.form.client_id, APP.CLIENT_ID)
  } finally { m.restore() }
})

test('令牌管理器：REST 401 → 续期一次 → 用新令牌重试成功', async () => {
  const gh = fakeGithub()
  gh.state.goodTokens = new Set(['tok-new'])
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-revoked', refreshToken: 'rt-1' })
    const { payload, result } = await manager(store).withRetry((t) => O.getUser(t.accessToken))
    assert.equal(result.login, 'octo')
    assert.equal(payload.accessToken, 'tok-new')
    assert.equal(gh.refreshCalls(), 1)
    assert.equal(m.calls.filter((c) => c.url === APP.API_BASE + '/user').length, 2, '失败一次 + 重试一次')
  } finally { m.restore() }
})

test('令牌管理器：并发 401 只续期一次（刷新令牌一次性，其余用续好的新令牌）', async () => {
  const gh = fakeGithub()
  gh.state.goodTokens = new Set(['tok-new'])
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-revoked', refreshToken: 'rt-1' })
    const mgr = manager(store)
    const results = await Promise.all([mgr.request((t) => O.getUser(t.accessToken)), mgr.request((t) => O.getUser(t.accessToken))])
    assert.deepEqual(results.map((r) => r.login), ['octo', 'octo'])
    assert.equal(gh.refreshCalls(), 1, '第二个请求发现令牌已被换过，不再消耗刷新令牌')
    assert.equal(O.grantPayload(store.get()).refreshToken, 'rt-new')
  } finally { m.restore() }
})

test('令牌管理器：刷新令牌失效（bad_refresh_token）→ 记录作废（不再含令牌）→ 401 要求重新登录', async () => {
  const gh = fakeGithub()
  gh.state.refreshReply = { status: 400, body: { error: 'bad_refresh_token', error_description: 'The refresh token is incorrect or expired' } }
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-revoked', refreshToken: 'rt-dead' })
    const mgr = manager(store)
    await assert.rejects(() => mgr.request((t) => O.getUser(t.accessToken)), (e) => isUnauthorized(e) && /重新登录/.test(e.message))
    const p = O.grantPayload(store.get())
    assert.equal(p.invalid, true)
    assert.match(p.reason, /bad_refresh_token/)
    assert.equal(p.accessToken, undefined, '作废记录不保留死令牌')
    assert.equal(p.refreshToken, undefined)
    assert.equal(p.user.login, 'octo')
    assert.equal(await store.read(), null)
    // 再次调用：直接要求登录，不再打 GitHub；续期入口同样返回 null，而不是把作废记录当成可用令牌
    const before = m.calls.length
    await assert.rejects(() => mgr.request((t) => O.getUser(t.accessToken)), /尚未登录/)
    assert.equal(m.calls.length, before)
    assert.equal(await mgr.renew({ staleAccessToken: 'tok-revoked' }), null)
    assert.equal(m.calls.length, before)
  } finally { m.restore() }
})

test('令牌管理器：旧版登录（无到期时间、无刷新令牌）被 401 → 不尝试续期，直接作废', async () => {
  const gh = fakeGithub()
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ accessToken: 'tok-legacy', scope: 'repo', tokenType: 'bearer', user: USER, obtainedAt: Date.now() })
    const mgr = manager(store)
    assert.deepEqual(await mgr.status(), { authorized: true, user: USER, refreshable: false, expiresAt: null })
    await assert.rejects(() => mgr.request((t) => O.getUser(t.accessToken)), isUnauthorized)
    assert.equal(gh.refreshCalls(), 0, '没有刷新令牌就不该去续期')
    assert.equal(O.grantPayload(store.get()).invalid, true)
  } finally { m.restore() }
})

test('令牌管理器：续期遇到网络故障 → 记录原样保留，错误说明续期失败可重试', async () => {
  const gh = fakeGithub()
  gh.state.refreshReply = { status: 503, text: '<html>oops</html>' }
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-revoked' })
    await assert.rejects(() => manager(store).request((t) => O.getUser(t.accessToken)),
      (e) => isUnauthorized(e) && /续期没有成功/.test(e.message) && /HTTP 503/.test(e.message))
    assert.equal(O.grantPayload(store.get()).accessToken, 'tok-revoked', '暂时性故障不作废记录')
    assert.equal(O.grantPayload(store.get()).refreshToken, 'rt-live')
    assert.equal(store.writes.length, 0)
  } finally { m.restore() }
})

test('令牌管理器：主动续期遇到网络故障 → 先用还没过期的旧令牌', async () => {
  const gh = fakeGithub()
  gh.state.refreshReply = { status: 503, text: '<html>oops</html>' }
  gh.state.goodTokens = new Set(['tok-old'])
  const m = mockFetch(gh.handler)
  try {
    const store = fakeStore({ ...LIVE, accessToken: 'tok-old', expiresAt: Date.now() + 60e3 })
    const seen = []
    const r = await manager(store).request(async (t) => { seen.push(t.accessToken); return 'ok' })
    assert.equal(r, 'ok')
    assert.deepEqual(seen, ['tok-old'])
    assert.equal(gh.refreshCalls(), 1)
    assert.equal(store.writes.length, 0)
  } finally { m.restore() }
})

test('令牌管理器：status 不联网；已过期且续不了的令牌顺手作废', async () => {
  const gh = fakeGithub()
  const m = mockFetch(gh.handler)
  try {
    const expiredAt = Date.now() - 1000
    const dead = fakeStore({ accessToken: 'tok-dead', refreshToken: 'rt-dead', expiresAt: expiredAt, refreshTokenExpiresAt: Date.now() - 2000, user: USER })
    const s = await manager(dead).status()
    assert.equal(s.authorized, false)
    assert.equal(s.expiresAt, expiredAt)
    assert.equal(O.grantPayload(dead.get()).invalid, true)

    const live = fakeStore(LIVE)
    assert.deepEqual(await manager(live).status(), { authorized: true, user: USER, refreshable: true, expiresAt: LIVE.expiresAt })
    assert.equal(live.writes.length, 0)

    assert.deepEqual(await manager(fakeStore(null)).status(), { authorized: false, user: null, refreshable: false, expiresAt: null })
    assert.equal(m.calls.length, 0, 'status 不应联网')
  } finally { m.restore() }
})

test('令牌管理器：validToken 供 git 使用——没有令牌 401；临近到期先续期', async () => {
  const gh = fakeGithub()
  const m = mockFetch(gh.handler)
  try {
    await assert.rejects(() => manager(fakeStore(null)).validToken(), isUnauthorized)
    const t = await manager(fakeStore({ ...LIVE, expiresAt: Date.now() + 60e3 })).validToken()
    assert.equal(t.accessToken, 'tok-new')
  } finally { m.restore() }
})

// ── git ──────────────────────────────────────────────────────────────────────

test('git：托管令牌时清空 credential.helper（否则 git 优先用凭据库里的旧令牌，续期形同虚设）；网络命令带停滞判定', { skip: process.platform === 'win32' }, async (t) => {
  const git = fakeGit(t)
  const out = await git(['fetch', 'origin'], G.authEnvFor('tok', 'oauth2'))
  assert.ok(out.endsWith(' fetch origin'), out)
  assert.ok(out.includes('-c credential.helper='), '托管令牌时必须清空 helper')
  assert.ok(out.includes('-c http.lowSpeedLimit=1000') && out.includes('-c http.lowSpeedTime=20'), 'HTTP 传输停滞 20 秒即中止')
  const plain = await git(['status'])
  assert.ok(!plain.includes('credential.helper'), '不托管令牌时不干预用户的 credential helper')
  assert.ok(plain.endsWith(' status'), plain)
})

/** 一个名为 git 的假可执行文件：把自己的参数逐行打印出来（-c 选项只对名为 git 的可执行文件追加，不能用 echo 代替）。 */
function fakeGit(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dmmc-fakegit-'))
  const bin = join(dir, 'git')
  writeFileSync(bin, '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 })
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return (args, authEnv) => G.gitExec(bin, args, undefined, authEnv).then((out) => out.trim().split(/\r?\n/).join(' '))
}

// ── 远端可达性预检 ───────────────────────────────────────────────────────────

test('git：远端可达性预检——解析 host:port；连不上快速报可操作的错；file:// 不预检；能连上则放行', async (t) => {
  assert.deepEqual(G.netTargetOf('https://github.com/a/b.git'), { host: 'github.com', port: 443, secure: true })
  assert.deepEqual(G.netTargetOf('http://127.0.0.1:3000/a.git'), { host: '127.0.0.1', port: 3000, secure: false })
  assert.deepEqual(G.netTargetOf('http://[::1]:8080/a.git'), { host: '::1', port: 8080, secure: false })
  assert.equal(G.netTargetOf('file:///tmp/x.git'), null)
  assert.equal(G.netTargetOf('not a url'), null)
  await G.assertRemoteReachable('file:///tmp/x.git') // 不抛

  // 127.0.0.1:1 没人监听 → 连接被拒 → 立刻失败，而不是等 git 挂两分钟
  const started = Date.now()
  await assert.rejects(() => G.assertRemoteReachable('http://127.0.0.1:1/x.git'), (e) =>
    e.code === 'REMOTE_UNREACHABLE' && e.status === 502 && /127\.0\.0\.1:1/.test(e.message) && /代理/.test(e.message))
  assert.ok(Date.now() - started < 8000, '预检应在超时窗口内结束')

  // 能真正收到 HTTP 响应才算通（TCP 通但数据被丢的地址要排除），并把探通的地址固定给随后的 git 命令（http.curloptResolve）
  const server = http.createServer((req, res) => { res.statusCode = 204; res.end() })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => new Promise((r) => server.close(r)))
  const { port } = server.address()
  await G.assertRemoteReachable(`http://127.0.0.1:${port}/a.git`)
  const git = fakeGit(t)
  const argv = await git(['fetch', 'origin'])
  assert.ok(argv.includes(`-c http.curloptResolve=127.0.0.1:${port}:127.0.0.1`), '应把探通地址固定给 git：' + argv)
  // 非网络远端：不带固定地址
  await G.assertRemoteReachable('file:///tmp/x.git')
  assert.ok(!(await git(['fetch', 'origin'])).includes('curloptResolve'))
  // git 走代理（环境变量）时：不直连预检也不固定地址——否则直连被拦的用户配了代理也会被预检拦下
  const prevProxy = process.env.https_proxy
  process.env.https_proxy = 'http://127.0.0.1:7890'
  t.after(() => { if (prevProxy === undefined) delete process.env.https_proxy; else process.env.https_proxy = prevProxy })
  await G.assertRemoteReachable('http://127.0.0.1:1/x.git')
  assert.ok(!(await git(['fetch', 'origin'])).includes('curloptResolve'), '走代理时不固定地址')
})

test('git：ensureRepo 对连接失败直接抛出（只有「远端分支不存在」才降级继续）', { skip: process.platform === 'win32' }, async (t) => {
  const base = mkdtempSync(join(tmpdir(), 'dmmc-unreach-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  await assert.rejects(
    () => G.ensureRepo({ binary: 'git', dir: join(base, 'repo'), url: 'http://127.0.0.1:1/x.git', branch: 'main' }),
    /Connection refused|Failed to connect| unable to access /i,
  )
})

// ── 插件 HTTP 层 ─────────────────────────────────────────────────────────────

function fakeCreds(payload) {
  const store = new Map()
  const key = plugin.__internals.credentialKey('github-token')
  if (payload) store.set(key, { kind: 'grant', payload })
  let chain = Promise.resolve()
  return {
    store, key,
    readRecord: async (k) => store.get(k),
    modifyRecord: (k, fn) => {
      const run = chain.then(async () => { const next = await fn(store.get(k)); if (next !== undefined) store.set(k, next); return store.get(k) })
      chain = run.catch(() => {})
      return run
    },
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

test('插件：旧令牌失效 → 仓库列表 401 + GITHUB_UNAUTHORIZED、记录作废、状态变为未登录；重新登录后状态显示自动续期', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-token-'))
  delete process.env.DSH_HOME
  const creds = fakeCreds({ accessToken: 'tok-legacy', scope: 'repo', tokenType: 'bearer', user: USER, obtainedAt: Date.now() })
  const h = makeCtx(creds)
  process.env.DSH_HOME = home
  plugin.apply(h.ctx, { config: {} })
  const gh = fakeGithub()
  const m = mockFetch(gh.handler)
  t.after(() => { m.restore(); h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })

  let r = await call(h.handler(), 'GET', '/dsh-mm-config/api/oauth/repos')
  assert.equal(r.status, 401, r.text)
  assert.equal(r.json.code, 'GITHUB_UNAUTHORIZED')
  assert.match(r.json.error, /重新登录/)
  assert.equal(gh.refreshCalls(), 0, '旧令牌没有刷新令牌，不去续期')
  assert.equal(creds.store.get(creds.key).payload.invalid, true)
  r = await call(h.handler(), 'GET', '/dsh-mm-config/api/status')
  assert.equal(r.json.github.authorized, false, '状态立即反映「需要重新登录」')
  assert.equal(r.json.github.user, null)
  r = await call(h.handler(), 'GET', '/dsh-mm-config/api/oauth/status')
  assert.equal(r.json.authorized, false)

  // 重新登录（Device Flow 写入带刷新令牌的新 payload）→ 状态显示可自动续期
  creds.store.set(creds.key, { kind: 'grant', payload: { ...LIVE } })
  r = await call(h.handler(), 'GET', '/dsh-mm-config/api/status')
  assert.equal(r.json.github.authorized, true)
  assert.equal(r.json.github.refreshable, true)
  assert.equal(r.json.github.tokenExpiresAt, LIVE.expiresAt)
  assert.equal(r.json.github.user.login, 'octo')

  // 新令牌可用：仓库列表正常
  r = await call(h.handler(), 'GET', '/dsh-mm-config/api/oauth/repos')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.login, 'octo')
  assert.equal(gh.refreshCalls(), 0)
})

test('插件：远端不可达 → 同步检查几秒内返回 502 REMOTE_UNREACHABLE 并给出代理提示，而不是挂到 git 超时', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-unreach-api-'))
  delete process.env.DSH_HOME
  const creds = fakeCreds({ ...LIVE })
  const h = makeCtx(creds)
  process.env.DSH_HOME = home
  plugin.apply(h.ctx, { config: {} })
  t.after(() => { h.dispose(); if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }) })
  let r = await call(h.handler(), 'PUT', '/dsh-mm-config/api/settings', { mode: 'github', repoUrl: 'http://127.0.0.1:1/x.git', repoFullName: 'octo/x' })
  assert.equal(r.status, 200, r.text)
  const started = Date.now()
  r = await call(h.handler(), 'POST', '/dsh-mm-config/api/sync/check')
  assert.equal(r.status, 502, r.text)
  assert.equal(r.json.code, 'REMOTE_UNREACHABLE')
  assert.match(r.json.error, /127\.0\.0\.1:1/)
  assert.match(r.json.error, /http\.proxy/)
  assert.ok(Date.now() - started < 8000, '应在预检超时窗口内失败')
})

test('git：execFile 超时中止归类为 GIT_TIMEOUT（上层按网络故障换地址重试），而不是一句含糊的 Command failed', { skip: process.platform === 'win32' }, async () => {
  await assert.rejects(() => G.gitExec('sleep', ['5'], undefined, undefined, 300), (e) => e.code === 'GIT_TIMEOUT' && /超时中止（0 秒内未完成）/.test(e.message))
})
