/**
 * dsh-mm-config — GitHub OAuth（Device Flow）、令牌续期与仓库 REST。
 *
 *  - 基于插件内置的、已申请的 OAuth App（src/github-app.js）做 Device Flow 登录：
 *      1) POST /login/device/code  → 拿到 user_code / device_code / verification_uri
 *      2) 用户在浏览器打开 verification_uri 输入 user_code 并授权
 *      3) 宿主按 interval 轮询 /login/oauth/access_token，直到拿到 access_token
 *    无需 Client Secret、无需回调地址与本地回环服务器。
 *  - 访问令牌会过期（GitHub 默认 8 小时；2027-01-05 起新注册的 OAuth App 只签发会过期的
 *    令牌）。登录响应里的 refresh_token / expires_in 必须一起保存，createTokenManager 负责：
 *    到期前主动续期、遇到 401 续期一次并重试、续不了就作废并要求重新登录。
 *  - token 经调用方 onToken 回调落进宿主 credentials 服务，永不进设置/备份/仓库。
 *  - 仓库 REST：列仓库、检查存在（404 → null）、创建仓库（默认私有，可选公开）。
 */

'use strict'

const APP = require('./github-app.js')
const GITEE = require('./gitee-app.js')
const http = require('node:http')
const https = require('node:https')
const tls = require('node:tls')
const net = require('node:net')
const crypto = require('node:crypto')

/**
 * 托管方差异：GitHub 走 Device Flow（无 secret），Gitee 只有授权码模式（需 secret + 本机回环回调）。
 * 令牌续期 / 仓库 REST / git 同步的逻辑两边完全一样（createTokenManager、分支同步等）。
 */
const PROVIDERS = {
  github: {
    key: 'github', label: 'GitHub', deviceFlow: true,
    authorizeUrl: 'https://github.com/login/oauth/authorize', tokenUrl: APP.TOKEN_URL, apiBase: APP.API_BASE,
    cloneHost: 'github.com', gitUsername: 'x-access-token',
  },
  gitee: {
    key: 'gitee', label: 'Gitee', deviceFlow: false,
    authorizeUrl: GITEE.AUTHORIZE_URL, tokenUrl: GITEE.TOKEN_URL, apiBase: GITEE.API_BASE,
    cloneHost: 'gitee.com', gitUsername: 'oauth2',
  },
}
const PROVIDER_KEYS = Object.keys(PROVIDERS)
function providerOf(name) { return PROVIDERS[name] || PROVIDERS.github }
function isProvider(name) { return !!PROVIDERS[name] }

// ── HTTP 工具 ──────────────────────────────────────────────────────────────

/** 出站请求超时：网络慢/被墙时必须明确失败，否则客户端的 busy 态会一直挂着、后续点击全部被忽略。 */
const TIMEOUT_MS = 20000

function withTimeout() {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(TIMEOUT_MS) } : {}
}

function isTimeout(e) {
  return !!(e && (e.name === 'TimeoutError' || e.name === 'AbortError' || /timeout|aborted/i.test(String(e && e.message || ''))))
}

function timeoutError(provider) {
  return new Error(`连接 ${providerOf(provider).label} 超时（${Math.round(TIMEOUT_MS / 1000)} 秒），请检查网络或代理后重试`)
}

/** form POST，Accept: application/json；不在 !ok 时抛错（Device Flow 的错误也走 JSON body）。 */
async function postForm(url, params, provider = 'github') {
  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
        'user-agent': 'dsh-mm-config',
      },
      body: new URLSearchParams(params).toString(),
      ...withTimeout(),
    })
  } catch (e) { if (isTimeout(e)) throw timeoutError(provider); throw new Error(`无法连接 ${providerOf(provider).label}：${e && e.message || e}`) }
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  return { status: res.status, ok: res.ok, body }
}

function describeError(status, body, text, provider = 'github') {
  const msg = body && (body.message || body.error_description || body.error)
  return `${providerOf(provider).label} HTTP ${status}: ${msg || String(text || '').slice(0, 200)}`
}

async function fetchJson(url, options = {}) {
  let res
  try {
    res = await fetch(url, { redirect: 'follow', ...options, headers: { 'user-agent': 'dsh-mm-config', ...(options.headers || {}) }, ...withTimeout() })
  } catch (e) { if (isTimeout(e)) throw timeoutError(); throw new Error(`无法连接 GitHub：${e && e.message || e}`) }
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  if (!res.ok) throw new Error(describeError(res.status, body, text))
  return body
}

function githubHeaders(token, extra) {
  return {
    accept: 'application/vnd.github+json',
    authorization: `Bearer ${token}`,
    'x-github-api-version': APP.API_VERSION,
    ...(extra || {}),
  }
}

/** 各托管方的 REST 请求头：GitHub 用 Bearer；Gitee 用 `Authorization: token <t>`（令牌不进 URL / 日志）。 */
function apiHeaders(provider, token, extra) {
  if (provider === 'gitee') return { accept: 'application/json', authorization: `token ${token}`, ...(extra || {}) }
  return githubHeaders(token, extra)
}

/** 托管方 REST 调用（默认 GitHub，兼容旧调用）。allow404 时 404 返回 null。 */
async function apiRequest(provider, path, token, { method = 'GET', body, allow404 = false } = {}) {
  const p = providerOf(provider)
  let res
  try {
    res = await fetch(p.apiBase + path, {
      method,
      headers: apiHeaders(p.key, token, body ? { 'content-type': 'application/json' } : undefined),
      body: body ? JSON.stringify(body) : undefined,
      ...withTimeout(),
    })
  } catch (e) { if (isTimeout(e)) throw timeoutError(p.key); throw new Error(`无法连接 ${p.label}：${e && e.message || e}`) }
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  if (allow404 && res.status === 404) return null
  if (!res.ok) {
    const err = new Error(describeError(res.status, json, text, p.key))
    err.status = res.status
    // 401 = 令牌被拒（过期 / 被吊销）：调用方据此续期并重试（见 createTokenManager）
    if (res.status === 401) err.code = unauthorizedCode(p.key)
    throw err
  }
  return json
}
function githubRequest(path, token, opts) { return apiRequest('github', path, token, opts) }

/** 令牌被托管方拒绝的错误码（GITHUB_UNAUTHORIZED / GITEE_UNAUTHORIZED），客户端据此切换到登录界面。 */
function unauthorizedCode(provider) { return `${providerOf(provider).key.toUpperCase()}_UNAUTHORIZED` }

/** 令牌被托管方拒绝的错误（REST 401，或令牌管理器抛出的「需重新登录」）。 */
function isUnauthorized(e) {
  return !!(e && (/^[A-Z]+_UNAUTHORIZED$/.test(String(e.code || '')) || e.status === 401))
}

function unauthorizedMessage(provider) {
  return `${providerOf(provider).label} 登录已失效（令牌已过期或被撤销），请重新登录 ${providerOf(provider).label}`
}

function unauthorizedError(message, provider = 'github') {
  const err = new Error(message || unauthorizedMessage(provider))
  err.status = 401
  err.code = unauthorizedCode(provider)
  return err
}

/** credentials 记录里的 grant payload（非 grant / 形状不对 → null）。 */
function grantPayload(record) {
  return record && record.kind === 'grant' && record.payload && typeof record.payload === 'object' ? record.payload : null
}

// ── Device Flow ────────────────────────────────────────────────────────────

/** 第一步：申请设备码。 */
async function requestDeviceCode(clientId) {
  if (!clientId) throw new Error('未配置 GitHub OAuth App 的 Client ID')
  const { status, body } = await postForm(APP.DEVICE_CODE_URL, { client_id: clientId, scope: APP.SCOPE })
  if (!body || !body.device_code || !body.user_code) {
    const raw = describeError(status, body, '')
    if (/Device Flow must be explicitly enabled/i.test(raw)) {
      throw new Error('该 GitHub OAuth App 尚未启用 Device Flow：请到 GitHub → Settings → Developer settings → OAuth Apps → 打开本应用 → 勾选「Enable Device Flow」→ Update application')
    }
    if (/incorrect_client_credentials/i.test(raw)) throw new Error('GitHub 不认识这个 Client ID（incorrect_client_credentials），请检查 OAuth App 设置')
    throw new Error(raw.replace('GitHub HTTP ', 'GitHub 拒绝了设备码申请（HTTP ') + ')')
  }
  return {
    deviceCode: body.device_code,
    userCode: body.user_code,
    verificationUri: body.verification_uri || APP.VERIFY_URL,
    expiresIn: Number(body.expires_in) || 900,
    interval: Math.max(1, Number(body.interval) || 5),
  }
}

/**
 * 把 token 端点（设备码换取 / 刷新）的响应规整成要保存的 payload。
 * expires_in / refresh_token_expires_in 是相对秒数，换成绝对时间；GitHub Enterprise Server
 * 可能不签发刷新令牌，此时没有 expiresAt / refreshToken（= 不过期的令牌）。
 */
function tokenPayload(body, now = Date.now()) {
  const out = { accessToken: body.access_token, scope: body.scope || '', tokenType: body.token_type || 'bearer' }
  const expiresIn = Number(body.expires_in)
  if (Number.isFinite(expiresIn) && expiresIn > 0) out.expiresAt = now + expiresIn * 1000
  if (body.refresh_token) {
    out.refreshToken = body.refresh_token
    const refreshExpiresIn = Number(body.refresh_token_expires_in)
    if (Number.isFinite(refreshExpiresIn) && refreshExpiresIn > 0) out.refreshTokenExpiresAt = now + refreshExpiresIn * 1000
  }
  return out
}

/**
 * 第三步：用设备码换 token。
 * @returns {{status:'ok'|'pending'|'slow_down'|'expired'|'denied'|'error', payload?:object, error?:string}}
 */
async function pollDeviceToken(clientId, deviceCode) {
  const { status, body } = await postForm(APP.TOKEN_URL, {
    client_id: clientId,
    device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  })
  if (body && body.access_token) {
    return { status: 'ok', payload: tokenPayload(body) }
  }
  const err = body && body.error
  if (err === 'authorization_pending') return { status: 'pending' }
  if (err === 'slow_down') return { status: 'slow_down' }
  if (err === 'expired_token') return { status: 'expired', error: '授权码已过期，请重新发起登录' }
  if (err === 'access_denied') return { status: 'denied', error: '你拒绝了 GitHub 授权' }
  return { status: 'error', error: describeError(status, body, '') }
}

/**
 * 用刷新令牌换新的访问令牌（Device Flow 签发的令牌续期时不需要 client_secret）。
 *
 * GitHub 每次续期都会轮换刷新令牌：旧刷新令牌与旧访问令牌立即作废，所以结果必须立刻落库
 * （见 createTokenManager.renew——在宿主 modifyRecord 的锁内完成）。
 * @returns {Promise<{status:'ok', payload:object}|{status:'invalid', error:string}>}
 *   invalid = 刷新令牌已失效 / 被撤销 / Client ID 不匹配，只能重新登录；
 *   网络错误原样抛出（暂时性：保留旧记录，稍后重试）。
 */
async function refreshAccessToken(clientId, refreshToken) {
  if (!clientId) return { status: 'invalid', error: '未配置 GitHub OAuth App 的 Client ID，无法续期' }
  if (!refreshToken) return { status: 'invalid', error: '没有刷新令牌' }
  const { status, body } = await postForm(APP.TOKEN_URL, {
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  if (body && body.access_token) return { status: 'ok', payload: tokenPayload(body) }
  // OAuth 错误响应（如 400 bad_refresh_token）是确定性的：再试也不会成功
  if (body && body.error) return { status: 'invalid', error: `${body.error}（${describeError(status, body, '')}）` }
  throw new Error(describeError(status, body, '').replace('GitHub HTTP ', 'GitHub 续期失败（HTTP ') + ')')
}

// ── Gitee：中转服务单点登录（Connect Server，Bearer Token 鉴权）────────────

/** 规范化中转服务地址（须为 http(s)://，去掉末尾斜杠）。 */
function normalizeConnectUrl(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  let u
  try { u = new URL(s) } catch { throw new Error('中转服务地址格式非法（须为 http:// 或 https:// 开头）') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('中转服务地址只支持 http:// 或 https://')
  u.search = ''
  u.hash = ''
  return u.toString().replace(/\/+$/, '')
}

function isTlsCertError(e) {
  const code = String((e && (e.code || (e.cause && e.cause.code))) || '')
  const msg = String((e && e.message) || '') + ' ' + String((e && e.cause && e.cause.message) || '')
  return /DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED|CERT_PIN_MISMATCH|self[- ]signed certificate|unable to verify the first certificate/i.test(code + ' ' + msg)
}

function normalizeFingerprint(fp) {
  return String(fp || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '')
}

/**
 * 使用自定义 https.Agent 发起 HTTPS 请求：在发送任何 HTTP 请求头（含 Bearer Token）之前，
 * 必须先通过标准 CA 校验或匹配固定的 certSha256 指纹（或显式 insecureTls）。
 */
function httpsConnectRequest(url, { method, headers, payload, timeoutMs, insecureTls = false, certSha256 = '' }) {
  const u = new URL(url)
  const expectedFp = normalizeFingerprint(certSha256)
  const reqHeaders = { ...headers, ...(payload !== undefined ? { 'content-length': String(Buffer.byteLength(payload)) } : {}) }
  return new Promise((resolve, reject) => {
    const agent = new https.Agent({ keepAlive: false })
    agent.createConnection = (opts, oncreate) => {
      const port = Number(u.port) || 443
      const isIp = net.isIP(u.hostname) !== 0
      const sock = tls.connect({
        host: u.hostname,
        port,
        ...(isIp ? {} : { servername: u.hostname }),
        rejectUnauthorized: false,
      })
      let done = false
      const finish = (err, s) => { if (!done) { done = true; oncreate(err, s) } }
      sock.setTimeout(timeoutMs, () => {
        const err = new Error('timeout')
        err.name = 'TimeoutError'
        sock.destroy(err)
        finish(err)
      })
      sock.once('error', (e) => finish(e))
      sock.once('secureConnect', () => {
        sock.setTimeout(0)
        if (insecureTls || sock.authorized) { finish(null, sock); return }
        const peer = typeof sock.getPeerCertificate === 'function' ? sock.getPeerCertificate() : null
        const actual = normalizeFingerprint(peer && peer.fingerprint256)
        if (expectedFp && actual && actual === expectedFp) { finish(null, sock); return }
        const err = new Error('TLS certificate mismatch')
        err.code = 'CERT_PIN_MISMATCH'
        sock.destroy(err)
        finish(err)
      })
    }
    const req = https.request({
      protocol: u.protocol,
      hostname: u.hostname,
      port: Number(u.port) || 443,
      path: u.pathname + u.search,
      method,
      headers: reqHeaders,
      agent,
      timeout: timeoutMs,
    }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => { agent.destroy(); resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }) })
    })
    req.on('timeout', () => { const err = new Error('timeout'); err.name = 'TimeoutError'; req.destroy(err) })
    req.on('error', (e) => { agent.destroy(); reject(e) })
    if (payload !== undefined) req.write(payload)
    req.end()
  })
}

/**
 * 请求 Gitee 中转服务（带 Bearer Token）。
 * 优先走全局 fetch（严格校验 HTTPS 证书）；若为内置自签证书且配置了 certSha256 指纹固定，
 * 仅在 TLS 证书校验失败时回退到指纹固定校验（发送任何请求头前先验指纹），绝不修改全局 TLS 设置。
 */
async function connectRequest(url, { method = 'GET', token, body, insecureTls = false, certSha256 = '', timeoutMs = TIMEOUT_MS } = {}) {
  const headers = {
    accept: 'application/json',
    'user-agent': 'dsh-mm-config',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
  }
  const payload = body !== undefined ? JSON.stringify(body) : undefined

  const wrapNetErr = (e) => {
    const err = new Error(isTimeout(e)
      ? `应用服务器不可连（连接超时 ${Math.round(timeoutMs / 1000)} 秒）`
      : '应用服务器不可连')
    err.code = 'CONNECT_UNREACHABLE'
    err.cause = e
    return err
  }

  let status = 0
  let text = ''
  if (insecureTls && /^https:/i.test(url)) {
    try {
      const r = await httpsConnectRequest(url, { method, headers, payload, timeoutMs, insecureTls: true })
      status = r.status; text = r.text
    } catch (e) { throw wrapNetErr(e) }
  } else {
    const signalOpt = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(timeoutMs) } : {}
    try {
      const res = await fetch(url, { method, redirect: 'follow', headers, body: payload, ...signalOpt })
      status = res.status
      text = await res.text()
    } catch (e) {
      if (certSha256 && /^https:/i.test(url) && isTlsCertError(e)) {
        try {
          const r = await httpsConnectRequest(url, { method, headers, payload, timeoutMs, certSha256 })
          status = r.status; text = r.text
        } catch (e2) { throw wrapNetErr(e2) }
      } else {
        throw wrapNetErr(e)
      }
    }
  }

  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  return { status, ok: status >= 200 && status < 300, body: json, text }
}

function describeConnectError(status, body, text) {
  const msg = body && (body.error_description || body.error || body.message)
  if (status === 401) return msg || '中转服务鉴权失败（Token 无效或已过期），请检查 Token 配置'
  return `应用服务器响应异常（HTTP ${status}）：${msg || String(text || '').slice(0, 200)}`
}

/**
 * 自动探测应用服务器是否可达（GET /healthz，无需 Token）。永不抛出。
 * 首次连不上时不立即判不可连，而在 timeoutMs（默认 6 秒）窗口内自动重试：
 * 期间连上立刻返回 reachable:true；满 6 秒超时仍不可连时，才返回 reachable:false 与「应用服务器不可连」。
 */
async function probeGiteeConnect({ connectUrl, insecureTls = false, certSha256 = '', timeoutMs = GITEE.CONNECT_PROBE_TIMEOUT_MS || 6000, retryDelayMs = 1000 }) {
  let base = ''
  try { base = normalizeConnectUrl(connectUrl) } catch { return { reachable: false, version: '', checkedAt: Date.now(), error: '应用服务器不可连' } }
  if (!base) return { reachable: false, version: '', checkedAt: Date.now(), error: '应用服务器不可连' }

  const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0)
  const retryGap = Math.max(20, Number(retryDelayMs) || 1000)
  while (true) {
    const remaining = deadline - Date.now()
    const attemptTimeout = Math.max(500, remaining)
    try {
      const { ok, body } = await connectRequest(`${base}/healthz`, { method: 'GET', insecureTls, certSha256, timeoutMs: attemptTimeout })
      if (ok && body && body.ok === true) {
        return { reachable: true, version: String(body.version || ''), checkedAt: Date.now(), error: null }
      }
    } catch { /* 重试直至满超时窗口 */ }
    const left = deadline - Date.now()
    if (left <= 0) break
    await new Promise((r) => setTimeout(r, Math.min(retryGap, left)))
  }
  return { reachable: false, version: '', checkedAt: Date.now(), error: '应用服务器不可连' }
}

/** 校验中转服务连通性、Bearer Token 有效性及服务端 Gitee 应用是否已就绪。 */
async function verifyGiteeConnect({ connectUrl, connectToken, insecureTls = false, certSha256 = '' }) {
  const base = normalizeConnectUrl(connectUrl)
  if (!base) throw new Error('应用服务器不可连')
  if (!connectToken) throw new Error('尚未填写鉴权 Token')
  const { status, ok, body, text } = await connectRequest(`${base}/api/client/verify`, { method: 'GET', token: connectToken, insecureTls, certSha256 })
  if (!ok || !body || body.ok !== true) throw new Error(describeConnectError(status, body, text))
  return {
    ok: true,
    tokenId: body.tokenId || '',
    tokenName: body.tokenName || '',
    giteeConfigured: body.giteeConfigured === true,
    callbackUrl: body.callbackUrl || '',
    version: body.version || '',
  }
}

/** 第一步：向中转服务申请一次单点登录会话（插件不接触 client_id / client_secret）。 */
async function startGiteeConnect({ connectUrl, connectToken, insecureTls = false, certSha256 = '' }) {
  const base = normalizeConnectUrl(connectUrl)
  if (!base) throw new Error('应用服务器不可连')
  if (!connectToken) throw new Error('尚未填写鉴权 Token，请先在下方填写')
  const { status, ok, body, text } = await connectRequest(`${base}/oauth/gitee/start`, { method: 'POST', token: connectToken, body: {}, insecureTls, certSha256 })
  if (!ok || !body || !body.authorizeUrl || !body.pollToken) throw new Error(describeConnectError(status, body, text))
  return {
    authorizeUrl: String(body.authorizeUrl),
    pollToken: String(body.pollToken),
    expiresIn: Number(body.expiresIn) || 600,
    interval: Math.max(1, Number(body.interval) || 2),
  }
}

/** 第二步：轮询中转服务取回授权令牌（读后即焚）。 */
async function pollGiteeConnect({ connectUrl, connectToken, pollToken, insecureTls = false, certSha256 = '' }) {
  const base = normalizeConnectUrl(connectUrl)
  const { status, ok, body, text } = await connectRequest(`${base}/oauth/gitee/poll`, {
    method: 'POST', token: connectToken, body: { pollToken }, insecureTls, certSha256,
  })
  if (status === 401) return { status: 'error', error: describeConnectError(status, body, text) }
  if (ok && body && body.status === 'ok' && body.access_token) {
    return { status: 'ok', payload: tokenPayload(body) }
  }
  const st = body && body.status
  if (st === 'pending') return { status: 'pending' }
  if (st === 'expired') return { status: 'expired', error: body.error || '登录会话已过期，请重新发起登录' }
  if (st === 'denied') return { status: 'denied', error: body.error || '你拒绝了 Gitee 授权' }
  return { status: 'error', error: (body && body.error) || describeConnectError(status, body, text) }
}

/**
 * 通过中转服务续期 Gitee 令牌：服务端在内部补上 client_id 与 client_secret 转发给 Gitee。
 * @returns {Promise<{status:'ok', payload:object}|{status:'invalid', error:string}>} 网络/5xx 错误抛出。
 */
async function refreshGiteeViaConnect({ connectUrl, connectToken, refreshToken, insecureTls = false, certSha256 = '' }) {
  const base = normalizeConnectUrl(connectUrl)
  if (!base || !connectToken) return { status: 'invalid', error: '未配置应用服务器或鉴权 Token，无法续期' }
  if (!refreshToken) return { status: 'invalid', error: '没有刷新令牌' }
  const { status, body, text } = await connectRequest(`${base}/oauth/gitee/refresh`, {
    method: 'POST', token: connectToken, body: { refresh_token: refreshToken }, insecureTls, certSha256,
  })
  if (body && body.access_token) {
    const payload = tokenPayload(body)
    if (!payload.refreshToken) payload.refreshToken = refreshToken
    return { status: 'ok', payload }
  }
  if (status === 401) return { status: 'invalid', error: describeConnectError(status, body, text) }
  if (status >= 400 && status < 500 && body && body.error) {
    return { status: 'invalid', error: `${body.error}（${describeConnectError(status, body, text)}）` }
  }
  throw new Error(describeConnectError(status, body, text))
}

/**
 * 管理一次一进行的 Gitee 中转单点登录：
 * begin() 调中转服务 /start → 返回中转域名入口地址（302 重定向到 Gitee）→ 后台轮询 /poll →
 * 授权完成后读后即焚取回令牌并落库。status() 永不暴露 pollToken。
 */
function createGiteeConnectFlow({ connectUrl, connectToken, insecureTls = () => false, certSha256 = () => '', log = () => {}, onToken }) {
  const urlOf = () => (typeof connectUrl === 'function' ? connectUrl() : connectUrl)
  const tokenOf = async () => (typeof connectToken === 'function' ? connectToken() : connectToken)
  const insecureOf = () => !!(typeof insecureTls === 'function' ? insecureTls() : insecureTls)
  const certOf = () => String((typeof certSha256 === 'function' ? certSha256() : certSha256) || '')
  let attempt = null // { connectUrl, connectToken, insecureTls, certSha256, authorizeUrl, pollToken, expiresAt, interval, phase, error, timer, inFlight }

  function status() {
    if (!attempt) return { phase: 'idle', mode: 'connect' }
    return { phase: attempt.phase, mode: 'connect', expiresAt: attempt.expiresAt || null, error: attempt.error || null }
  }

  function clearTimer(a) {
    if (a && a.timer) { clearTimeout(a.timer); a.timer = null }
  }

  function schedule(a, seconds) {
    if (attempt !== a || a.phase !== 'pending') return
    clearTimer(a)
    a.timer = setTimeout(() => { a.timer = null; void poll(a) }, Math.max(1, seconds) * 1000)
    if (typeof a.timer.unref === 'function') a.timer.unref()
  }

  async function poll(a) {
    if (attempt !== a || a.phase !== 'pending' || a.inFlight) return
    if (Date.now() > a.expiresAt) { a.phase = 'error'; a.error = 'Gitee 授权等待超时，请重新发起登录'; return }
    a.inFlight = true
    let r
    try {
      r = await pollGiteeConnect({ connectUrl: a.connectUrl, connectToken: a.connectToken, pollToken: a.pollToken, insecureTls: a.insecureTls, certSha256: a.certSha256 })
    } catch (e) {
      log(`gitee connect poll 网络错误，稍后重试: ${e && e.message}`)
      a.inFlight = false
      schedule(a, a.interval)
      return
    }
    a.inFlight = false
    if (attempt !== a || a.phase !== 'pending') return
    if (r.status === 'ok') {
      try {
        const user = await getUser(r.payload.accessToken, 'gitee').catch(() => null)
        await onToken({ ...r.payload, user, provider: 'gitee', authMode: 'connect', connectUrl: a.connectUrl, obtainedAt: Date.now() })
        a.phase = 'authorized'
        a.error = null
        clearTimer(a)
      } catch (e) {
        a.phase = 'error'
        a.error = `保存登录凭据失败: ${e && e.message || e}`
      }
      return
    }
    if (r.status === 'pending') { schedule(a, a.interval); return }
    a.phase = 'error'
    a.error = r.error || 'Gitee 授权失败'
    clearTimer(a)
  }

  async function begin() {
    if (attempt && attempt.phase === 'pending') return { ...status(), authorizeUrl: attempt.authorizeUrl, already: true }
    clearTimer(attempt)
    const base = normalizeConnectUrl(urlOf())
    const tok = await tokenOf()
    const insecure = insecureOf()
    const pin = certOf()
    const d = await startGiteeConnect({ connectUrl: base, connectToken: tok, insecureTls: insecure, certSha256: pin })
    attempt = {
      connectUrl: base,
      connectToken: tok,
      insecureTls: insecure,
      certSha256: pin,
      authorizeUrl: d.authorizeUrl,
      pollToken: d.pollToken,
      expiresAt: Date.now() + d.expiresIn * 1000,
      interval: d.interval,
      phase: 'pending',
      error: null,
      timer: null,
      inFlight: false,
    }
    schedule(attempt, attempt.interval)
    return { ...status(), authorizeUrl: attempt.authorizeUrl }
  }

  function resume() {
    if (attempt && attempt.phase === 'pending' && attempt.authorizeUrl) {
      return { ...status(), authorizeUrl: attempt.authorizeUrl, already: true }
    }
    return status()
  }

  function cancel() { clearTimer(attempt); attempt = null }
  function close() { cancel() }

  return { begin, resume, cancel, status, close }
}

// ── Gitee：授权码 + 本机回环回调 ─────────────────────────────────────────────

/**
 * 用授权码换令牌（Gitee 必须带 client_secret）。授权码只能用一次。
 * @returns {object} tokenPayload 形状
 */
async function exchangeGiteeCode({ code, clientId, clientSecret, redirectUri }) {
  if (!clientId) throw new Error('未配置 Gitee 应用的 Client ID')
  if (!clientSecret) throw new Error('未配置 Gitee 应用的 Client Secret')
  const { status, body } = await postForm(GITEE.TOKEN_URL, {
    grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri,
  }, 'gitee')
  if (!body || !body.access_token) throw new Error(describeError(status, body, '', 'gitee').replace('Gitee HTTP ', 'Gitee 拒绝了授权码换取（HTTP ') + ')')
  return tokenPayload(body)
}

/**
 * Gitee 刷新令牌（也要 client_secret）。Gitee 不一定轮换 refresh_token：响应没有就沿用旧的。
 * @returns {Promise<{status:'ok', payload:object}|{status:'invalid', error:string}>} 网络错误抛出。
 */
async function refreshGiteeToken({ clientId, clientSecret, refreshToken }) {
  if (!clientId || !clientSecret) return { status: 'invalid', error: '未配置 Gitee 应用的 Client ID / Client Secret，无法续期' }
  if (!refreshToken) return { status: 'invalid', error: '没有刷新令牌' }
  const { status, body } = await postForm(GITEE.TOKEN_URL, {
    grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret,
  }, 'gitee')
  if (body && body.access_token) {
    const payload = tokenPayload(body)
    if (!payload.refreshToken) payload.refreshToken = refreshToken
    return { status: 'ok', payload }
  }
  if (body && body.error) return { status: 'invalid', error: `${body.error}（${describeError(status, body, '', 'gitee')}）` }
  throw new Error(describeError(status, body, '', 'gitee').replace('Gitee HTTP ', 'Gitee 续期失败（HTTP ') + ')')
}

/** 回环回调地址：Gitee 应用里登记的回调地址必须与它完全一致。 */
function giteeRedirectUri(port = GITEE.LOOPBACK_PORT) {
  return `http://127.0.0.1:${port}${GITEE.LOOPBACK_PATH}`
}

/**
 * 管理一次一进行的授权码登录：begin() 在本机回环端口起一个临时 HTTP 服务等 Gitee 回调，
 * 返回授权页地址由浏览器打开；回调带着 code+state 回来 → 校验 state → 换令牌 → onToken 落库 → 回一个「可以关掉」的页面。
 * 浏览器到不了回环地址时（dsh 在另一台机器 / 容器里），用 completeManually() 以用户粘贴回来的回调地址走同一条路径。
 * status() 不暴露 state / code。
 */
function createLoopbackFlow({ port = GITEE.LOOPBACK_PORT, path = GITEE.LOOPBACK_PATH, clientId, clientSecret, scope, log = () => {}, onToken, timeoutMs = 10 * 60 * 1000, random = crypto.randomBytes }) {
  // clientId / clientSecret 可以是函数（登录时按当前设置 / 凭据库取值）
  const cidOf = () => (typeof clientId === 'function' ? clientId() : clientId)
  const secretOf = async () => (typeof clientSecret === 'function' ? clientSecret() : clientSecret)
  let attempt = null // { state, phase, error, authorizeUrl, server, timer }

  function status() {
    if (!attempt) return { phase: 'idle' }
    return { phase: attempt.phase, error: attempt.error || null }
  }

  function close(a) {
    if (!a) return
    if (a.timer) { clearTimeout(a.timer); a.timer = null }
    if (a.server) { try { a.server.close() } catch { /* ignore */ } a.server = null }
  }

  function fail(a, message) {
    if (attempt !== a) return
    a.phase = 'error'
    a.error = message
    log(`gitee loopback flow error: ${message}`)
    close(a)
  }

  function handle(a, req, res) {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const send = (html, code = 200) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(html) }
    if (url.pathname !== path) { send('<title>dsh-mm-config</title><p>not found</p>', 404); return }
    const page = (title, body) => `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>${title}</title></head><body style="font-family:system-ui,sans-serif;padding:40px;color:#222"><h2>${title}</h2><p>${body}</p></body></html>`
    if (url.searchParams.get('error')) { fail(a, `Gitee 授权被拒绝：${url.searchParams.get('error_description') || url.searchParams.get('error')}`); send(page('授权未完成', '可以关闭此页面，回到 dsh 重新发起登录。')); return }
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (!code || !state) { send(page('参数缺失', 'Gitee 回调没有带 code / state，可以关闭此页面重试。'), 400); return }
    if (!a.state || state !== a.state) { fail(a, 'Gitee 回调的 state 与发起时不一致（可能是过期的回调页），请重新登录'); send(page('安全校验失败', '请回到 dsh 重新发起登录。'), 400); return }
    void (async () => {
      try {
        const user = await exchangeAndSave(a, code)
        send(page('Gitee 授权成功', `已登录为 <b>${(user && (user.name || user.login)) || ''}</b>，可以关闭此页面回到 dsh。`))
      } catch (e) {
        fail(a, `Gitee 授权码换取失败: ${e && e.message || e}`)
        send(page('授权失败', `${String(e && e.message || e).replace(/</g, '&lt;')}<br>可以关闭此页面，回到 dsh 重新发起登录。`), 500)
      }
    })()
  }

  /** 换令牌并落库（回环回调与手动完成共用；调用方先校验 state）。成功即结束流程并关掉回环服务。 @returns 保存下来的用户信息（取不到为 null） */
  async function exchangeAndSave(a, code) {
    const payload = await exchangeGiteeCode({ code, clientId: cidOf(), clientSecret: await secretOf(), redirectUri: a.redirectUri })
    const user = await getUser(payload.accessToken, 'gitee').catch(() => null)
    await onToken({ ...payload, user, provider: 'gitee', authMode: 'direct', clientId: cidOf(), obtainedAt: Date.now() })
    a.phase = 'authorized'
    a.error = null
    close(a) // 授权完成：关掉回环服务与超时计时器
    return user
  }

  /**
   * 手动完成登录（浏览器到不了回环地址时的兜底）：dsh 在另一台机器 / 容器里、经反向代理或端口转发访问时，
   * 浏览器里的 127.0.0.1 指的是浏览器那台电脑，Gitee 回调落不到本机。用户把授权后跳转到的完整回调地址
   * （或其中的 code）粘贴回设置页，由界面转交到这里——与回环回调走同一条换令牌路径。
   *
   * 与回环回调不同，失败不作废进行中的流程：用户就在设置页上，重新打开授权页拿一个新的 code 即可重试。
   * 粘贴的内容不带 state（只贴了 code）时不校验 state——手动粘贴本身就是用户本人的操作。
   * @returns {Promise<object>} 完成后的 status()
   */
  async function completeManually(input) {
    const a = attempt
    if (!a || a.phase !== 'pending' || !a.state) throw new Error('没有进行中的 Gitee 登录，请先点「登录 Gitee」')
    const parsed = parseGiteeCallback(input)
    if (parsed.error) throw new Error(`Gitee 授权被拒绝：${parsed.errorDescription || parsed.error}`)
    if (!parsed.code) throw new Error('粘贴的内容里没有找到 code：请复制 Gitee 授权后跳转到的那个页面地址栏里的完整地址')
    if (parsed.state && parsed.state !== a.state) throw new Error('这个回调不属于当前这次登录（state 不一致，多半是上一次登录留下的地址）：请回到 Gitee 授权页重新授权，再粘贴最新的回调地址')
    if (a.completing) throw new Error('正在处理上一个回调，请稍候再试')
    a.completing = true
    try { await exchangeAndSave(a, parsed.code) } finally { a.completing = false }
    return status()
  }

  /** 发起登录；已有进行中的流程则原样返回（幂等）。 */
  async function begin() {
    if (attempt && attempt.phase === 'pending') return { ...status(), authorizeUrl: attempt.authorizeUrl, already: true }
    close(attempt)
    const state = random(16).toString('hex')
    const cid = cidOf()
    if (!cid) { attempt = { state, phase: 'error', error: '未配置 Gitee 应用的 Client ID', authorizeUrl: null, server: null, timer: null }; return status() }
    const a = { state, phase: 'pending', error: null, authorizeUrl: null, redirectUri: null, server: http.createServer((req, res) => handle(a, req, res)), timer: null }
    attempt = a
    await new Promise((resolve) => {
      a.server.once('error', (e) => { fail(a, `无法在本机监听回调端口 ${port}（${e && e.code || e.message}）：请确认没有被其它进程占用`); resolve() })
      a.server.listen(port, '127.0.0.1', () => resolve())
    })
    if (a.phase !== 'pending') return status()
    // 实际监听端口：配置端口为 0 时（测试）由系统分配；授权请求与换令牌用同一个 redirect_uri
    const actualPort = a.server.address().port
    a.redirectUri = giteeRedirectUri(actualPort)
    a.authorizeUrl = `${GITEE.AUTHORIZE_URL}?${new URLSearchParams({ client_id: cid, redirect_uri: a.redirectUri, response_type: 'code', state, ...(scope ? { scope } : {}) }).toString()}`
    a.timer = setTimeout(() => fail(a, 'Gitee 授权等待超时（10 分钟），请重新发起登录'), timeoutMs)
    if (typeof a.timer.unref === 'function') a.timer.unref()
    // 实际监听端口：配置端口为 0 时（测试）由系统分配
    return { ...status(), authorizeUrl: a.authorizeUrl, port: actualPort }
  }

  /**
   * 取回进行中流程的授权页地址（不发起新流程）：设置页刷新后，界面上「打开 Gitee 授权页」按钮靠它恢复。
   * 没有进行中的流程时等价于 status()。
   */
  function resume() {
    if (attempt && attempt.phase === 'pending' && attempt.authorizeUrl) return { phase: 'pending', authorizeUrl: attempt.authorizeUrl, already: true }
    return status()
  }

  function cancel() { close(attempt); attempt = null }
  function closeFlow() { cancel() }

  return { begin, cancel, status, resume, completeManually, close: closeFlow, redirectUri: giteeRedirectUri(port) }
}

/**
 * 从用户粘贴的内容里取 Gitee 回调参数：完整回调地址、只有 query 串（code=…&state=…）或单独的 code 都可以，
 * 地址前后夹着别的文字也行。
 * @param {{callback?: string, code?: string, state?: string}} input（不是对象时按空处理）
 * @returns {{code: string, state: string, error: string, errorDescription: string}}
 */
function parseGiteeCallback(input) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const out = { code: String(src.code || '').trim(), state: String(src.state || '').trim(), error: '', errorDescription: '' }
  const raw = String(src.callback || '').trim()
  if (!raw) return out
  const target = (raw.match(/https?:\/\/[^\s"'<>]+/i) || [raw])[0]
  let params = null
  try {
    // 完整地址 / 相对路径按 URL 解析；只有 query 串时补一个基底
    params = new URL(/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('/') ? target : 'http://callback/' + (target.startsWith('?') ? target : '?' + target)).searchParams
  } catch { /* 不是 URL：下面按「单独的 code」处理 */ }
  const pcode = params && params.get('code')
  // 用户在 Gitee 上拒绝授权时回调只有 error / error_description、没有 code
  if (params) { out.error = params.get('error') || ''; out.errorDescription = params.get('error_description') || '' }
  if (pcode) {
    out.code = pcode
    out.state = params.get('state') || ''
  } else if (!out.code && !out.error && /^[\w.-]{16,256}$/.test(target)) {
    // 不带 code= 的单行文本：整串当作 code（Gitee 的授权码是 64 位十六进制）
    out.code = target
  }
  return out
}

/**
 * 管理一次一进行的 Device Flow 登录。
 * onToken(tokenPayload) 由调用方提供（写 credentials）。
 * status() 永不暴露 device_code。
 */
function createDeviceFlowManager({ log = () => {}, onToken }) {
  let attempt = null // { clientId, deviceCode, userCode, verificationUri, expiresAt, interval, phase, error, timer, inFlight }

  function status() {
    if (!attempt) return { phase: 'idle' }
    return {
      phase: attempt.phase,
      userCode: attempt.userCode,
      verificationUri: attempt.verificationUri,
      expiresAt: attempt.expiresAt,
      error: attempt.error || null,
    }
  }

  function clearTimer(a) {
    if (a && a.timer) { clearTimeout(a.timer); a.timer = null }
  }

  function schedule(a, seconds) {
    if (attempt !== a || a.phase !== 'pending') return
    clearTimer(a)
    a.timer = setTimeout(() => { a.timer = null; void poll(a) }, Math.max(1, seconds) * 1000)
    if (typeof a.timer.unref === 'function') a.timer.unref()
  }

  async function poll(a) {
    if (attempt !== a || a.phase !== 'pending' || a.inFlight) return
    if (Date.now() > a.expiresAt) { a.phase = 'error'; a.error = '授权码已过期，请重新发起登录'; return }
    a.inFlight = true
    let r
    try {
      r = await pollDeviceToken(a.clientId, a.deviceCode)
    } catch (e) {
      log(`device poll 网络错误，稍后重试: ${e && e.message}`)
      a.inFlight = false
      schedule(a, a.interval)
      return
    }
    a.inFlight = false
    if (attempt !== a || a.phase !== 'pending') return
    if (r.status === 'ok') {
      try {
        const user = await getUser(r.payload.accessToken).catch(() => null)
        await onToken({ ...r.payload, user, clientId: a.clientId, obtainedAt: Date.now() })
        a.phase = 'authorized'
        a.error = null
      } catch (e) {
        a.phase = 'error'
        a.error = `保存登录凭据失败: ${e && e.message || e}`
      }
      return
    }
    if (r.status === 'pending') { schedule(a, a.interval); return }
    if (r.status === 'slow_down') { a.interval += 5; schedule(a, a.interval); return }
    if (r.status === 'expired' || r.status === 'denied' || r.status === 'error') {
      a.phase = 'error'
      a.error = r.error || '授权失败'
    }
  }

  /** 发起登录；已有进行中的流程则原样返回（幂等）。 */
  async function begin(clientId) {
    if (attempt && attempt.phase === 'pending') return { ...status(), already: true }
    clearTimer(attempt)
    const d = await requestDeviceCode(clientId)
    attempt = {
      clientId,
      deviceCode: d.deviceCode,
      userCode: d.userCode,
      verificationUri: d.verificationUri,
      expiresAt: Date.now() + d.expiresIn * 1000,
      interval: d.interval,
      phase: 'pending',
      error: null,
      timer: null,
      inFlight: false,
    }
    schedule(attempt, attempt.interval)
    return status()
  }

  function cancel() {
    if (attempt) clearTimer(attempt)
    attempt = null
  }

  function close() { cancel() }

  return { begin, cancel, status, close }
}

// ── 访问令牌管理（续期 / 重试 / 作废）──────────────────────────────────────

/**
 * GitHub 访问令牌管理：到期前主动续期；使用中遇到 401 则续期一次并重试；续不了就作废并要求重新登录。
 *
 * 续期是「读-判断-替换」且刷新令牌一次性（用过即失效）：必须经 modify() 完成——即宿主
 * credentials.modifyRecord(key, mutate)：进程内串行 + 跨进程文件锁 + 锁内重读磁盘，mutate 里
 * 可以做网络调用；mutate 返回 undefined 表示「不改」，拿到的是此刻的当前记录。于是多个进程 /
 * 多个请求同时发现过期时，只有一个真正去续期，其余直接用续好的新令牌。
 *
 * @param {object} deps
 * @param {() => string} deps.clientId 当前 Client ID（续期优先用签发时记录在 payload 里的那个）
 * @param {() => Promise<object|null>} deps.read 读出可用的 token payload（没有 / 已作废 → null）
 * @param {(mutate: (current: *) => Promise<object|undefined>) => Promise<object|undefined>} deps.modify
 *   即 credentials.modifyRecord(key, mutate)
 * @param {(m: string) => void} [deps.log]
 */
function createTokenManager({ provider = 'github', clientId, clientSecret = async () => '', connectOptions = null, read, modify, log = () => {} }) {
  const P = providerOf(provider)
  const tag = P.key // 日志前缀
  /** 提前续期的窗口：容忍本机时钟偏差与一次请求的耗时。 */
  const SKEW_MS = 5 * 60 * 1000
  /** 各托管方的续期：GitHub 不需要 secret；Gitee 按令牌/当前模式走中转续期或直连续期。 */
  async function refresh(p) {
    if (P.key === 'gitee') {
      const conn = typeof connectOptions === 'function' ? await connectOptions() : null
      const useConnect = p.authMode === 'connect' || (!p.authMode && conn && conn.mode === 'connect')
      if (useConnect && conn) {
        return refreshGiteeViaConnect({
          connectUrl: p.connectUrl || conn.connectUrl,
          connectToken: conn.connectToken,
          refreshToken: p.refreshToken,
          insecureTls: conn.insecureTls,
          certSha256: conn.certSha256,
        })
      }
      return refreshGiteeToken({ clientId: p.clientId || clientId(), clientSecret: await clientSecret(), refreshToken: p.refreshToken })
    }
    return refreshAccessToken(p.clientId || clientId(), p.refreshToken)
  }

  function needsRenewal(p) {
    return !!p.expiresAt && Date.now() >= p.expiresAt - SKEW_MS
  }
  /** 已确定不可用：访问令牌已过期，而没有刷新令牌或刷新令牌本身也过期了。 */
  function isDead(p) {
    if (!p.expiresAt || Date.now() < p.expiresAt) return false
    return !p.refreshToken || (!!p.refreshTokenExpiresAt && Date.now() >= p.refreshTokenExpiresAt)
  }
  /** 作废后的记录：不再含任何令牌，只留原因与账号，界面据此直接给出「重新登录」。 */
  function invalidRecord(p, reason) {
    return { kind: 'grant', payload: { invalid: true, reason: reason || '', invalidAt: Date.now(), user: p.user || null } }
  }

  /**
   * 作废记录。仅当存储里仍是 staleAccessToken 这个令牌时才动手——判断与替换在同一个 mutate 里，
   * 并发中的重新登录写入的新令牌不会被误删。
   */
  async function invalidate(staleAccessToken, reason) {
    await modify(async (current) => {
      const p = grantPayload(current)
      if (!p || p.invalid || (staleAccessToken && p.accessToken !== staleAccessToken)) return undefined
      log(`${tag} token invalidated: ${reason}`)
      return invalidRecord(p, reason)
    })
  }

  /**
   * 续期。
   * @param {string} [staleAccessToken] 因 401 而续期时传入发请求用的那个令牌：锁内若发现存储里的已不是它
   *   （别的进程/请求刚续过），就不动、直接用新的。主动续期（不传）则看是否临近到期。
   * @returns {Promise<object|null>} 续期后可用的 payload；null = 已作废，需重新登录。
   *   网络错误原样抛出，记录保持原样。
   */
  async function renew({ staleAccessToken = '' } = {}) {
    let outcome = { kind: 'untouched' }
    const rec = await modify(async (current) => {
      const p = grantPayload(current)
      if (!p || !p.accessToken || p.invalid) return undefined
      const stale = staleAccessToken ? p.accessToken === staleAccessToken : needsRenewal(p)
      if (!stale) return undefined
      if (!p.refreshToken || (p.refreshTokenExpiresAt && Date.now() >= p.refreshTokenExpiresAt)) {
        outcome = { kind: 'invalid', reason: p.refreshToken ? 'refresh token expired' : 'no refresh token' }
        return invalidRecord(p, outcome.reason)
      }
      const r = await refresh(p)
      if (r.status !== 'ok') {
        outcome = { kind: 'invalid', reason: r.error }
        return invalidRecord(p, r.error)
      }
      outcome = { kind: 'renewed' }
      // 显式重组：刷新令牌只认本次响应的（旧的已随本次续期作废）；user / clientId / Gitee 中转元信息沿用
      return {
        kind: 'grant',
        payload: {
          user: p.user || null,
          ...(p.provider ? { provider: p.provider } : {}),
          ...(p.authMode ? { authMode: p.authMode } : {}),
          ...(p.connectUrl ? { connectUrl: p.connectUrl } : {}),
          clientId: p.clientId || clientId(),
          obtainedAt: Date.now(),
          ...r.payload,
        },
      }
    })
    if (outcome.kind === 'invalid') { log(`${tag} token invalid: ${outcome.reason}`); return null }
    // untouched：拿到的是此刻的当前记录（已被别处续过）；若它已作废 / 不存在，同样视为不可用
    const p = grantPayload(rec) || (outcome.kind === 'untouched' ? await read() : null)
    if (!p || !p.accessToken || p.invalid) return null
    log(outcome.kind === 'renewed' ? `${tag} token renewed` : `${tag} token already renewed elsewhere`)
    return p
  }

  /**
   * 读出（必要时先续期成）一个可用的 payload；没有 → null。
   * 主动续期遇到网络错误时保留旧令牌先试（它可能还没真正过期）；用不了会在 401 路径上再续一次。
   */
  async function ensureFresh() {
    const p = await read()
    if (!p) return null
    if (!needsRenewal(p)) return p
    try { return (await renew({})) || null } catch (e) {
      log(`proactive renew failed, trying the current token: ${e && e.message}`)
      return p
    }
  }

  /**
   * 用有效令牌执行 fn(payload)：401 → 续期一次 → 重试一次；续不了 → 抛 401「请重新登录」。
   * @returns {Promise<{payload: object, result: any}>} payload = 最终成功时使用的令牌
   */
  async function withRetry(fn) {
    let p = await ensureFresh()
    if (!p) throw unauthorizedError(`尚未登录 ${P.label}（或已退出登录），请先完成登录授权`, P.key)
    let result
    try {
      result = await fn(p)
    } catch (e) {
      if (!isUnauthorized(e)) throw e
      log(`${tag} rejected the token, renewing: ${e && e.message}`)
      let renewed
      try {
        renewed = await renew({ staleAccessToken: p.accessToken })
      } catch (e2) {
        throw unauthorizedError(`令牌已失效，自动续期没有成功（${e2 && e2.message || e2}）。请稍后重试；仍然失败就重新登录 ${P.label}`, P.key)
      }
      if (!renewed) throw unauthorizedError(undefined, P.key)
      p = renewed
      result = await fn(renewed)
    }
    return { payload: p, result }
  }

  /** GitHub REST 调用：自动带上有效令牌，401 时续期并重试一次。 */
  async function request(fn) { return (await withRetry(fn)).result }

  /** 供 git 使用：确保现在就有一个可用的访问令牌（到期前已续期）；没有 / 已作废 → 抛 401。 */
  async function validToken() {
    const p = await ensureFresh()
    if (!p) throw unauthorizedError(undefined, P.key)
    return p
  }

  /**
   * 给界面的状态（不联网）。已过期且续不了的令牌顺手作废，让界面直接给出「重新登录」，
   * 而不是等某次操作失败之后；作废写入失败不影响状态返回。
   */
  async function status() {
    const p = await read()
    if (!p) return { authorized: false, user: null, refreshable: false, expiresAt: null }
    if (isDead(p)) {
      await invalidate(p.accessToken, 'access token expired and no usable refresh token').catch((e) => log(`invalidate failed: ${e && e.message}`))
      return { authorized: false, user: null, refreshable: false, expiresAt: p.expiresAt || null }
    }
    return { authorized: true, user: p.user || null, refreshable: !!p.refreshToken, expiresAt: p.expiresAt || null }
  }

  return { request, validToken, status, renew, invalidate, withRetry }
}

// ── 用户 / 仓库 REST ────────────────────────────────────────────────────────

async function getUser(token, provider = 'github') {
  const body = await apiRequest(provider, '/user', token)
  return { login: body && body.login || '', name: body && (body.name || body.login) || '', avatar: body && body.avatar_url || '' }
}

function normalizeRepo(r) {
  if (!r) return null
  return {
    name: r.name,
    fullName: r.full_name,
    owner: r.owner && r.owner.login || (typeof r.full_name === 'string' ? r.full_name.split('/')[0] : ''),
    // GitHub/Gitee 用 private 布尔；个别接口形态用 public 整数（0=私有）
    private: r.private === true || r.public === 0 || r.public === false,
    htmlUrl: r.html_url,
    cloneUrl: r.clone_url,
    updatedAt: r.updated_at || null,
    desc: r.description || '',
    permissions: r.permissions || null,
  }
}

async function listRepos(token, provider = 'github') {
  const out = []
  const extra = provider === 'gitee' ? '' : '&affiliation=owner,collaborator'
  for (let page = 1; page <= 5; page++) {
    const batch = await apiRequest(provider, `/user/repos?per_page=100&page=${page}&sort=updated${extra}`, token)
    if (!Array.isArray(batch) || batch.length === 0) break
    for (const r of batch) { const n = normalizeRepo(r); if (n) out.push(n) }
    if (batch.length < 100) break
  }
  return out
}

/** 读取单个仓库；不存在或不可见返回 null。 */
async function getRepo(token, fullName, provider = 'github') {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(fullName || ''))) throw new Error('仓库全名非法')
  return normalizeRepo(await apiRequest(provider, `/repos/${fullName}`, token, { allow404: true }))
}

/**
 * 创建仓库（默认私有）。
 * @param {string} token
 * @param {{owner?: string, name: string, isPrivate?: boolean, login?: string}} opts owner 与 login 不同时走 org 接口
 */
async function createRepo(token, { owner, name, isPrivate, login }, provider = 'github') {
  const safeName = String(name || '').trim()
  if (!/^[\w.-]{1,100}$/.test(safeName)) throw new Error('仓库名只允许字母、数字、- _ .（1-100 字符）')
  if (/^[.-]/.test(safeName)) throw new Error('仓库名不能以 . 或 - 开头')
  const useOrg = !!(owner && login && owner.toLowerCase() !== login.toLowerCase())
  const path = useOrg ? `/orgs/${encodeURIComponent(owner)}/repos` : '/user/repos'
  const body = await apiRequest(provider, path, token, {
    method: 'POST',
    body: { name: safeName, private: isPrivate !== false, auto_init: false },
  })
  return normalizeRepo(body)
}

module.exports = {
  PROVIDERS,
  PROVIDER_KEYS,
  providerOf,
  isProvider,
  normalizeConnectUrl,
  connectRequest,
  probeGiteeConnect,
  verifyGiteeConnect,
  startGiteeConnect,
  pollGiteeConnect,
  refreshGiteeViaConnect,
  createGiteeConnectFlow,
  giteeRedirectUri,
  exchangeGiteeCode,
  refreshGiteeToken,
  parseGiteeCallback,
  createLoopbackFlow,
  apiHeaders,
  apiRequest,
  githubHeaders,
  postForm,
  fetchJson,
  githubRequest,
  requestDeviceCode,
  pollDeviceToken,
  tokenPayload,
  refreshAccessToken,
  createDeviceFlowManager,
  createTokenManager,
  grantPayload,
  isUnauthorized,
  unauthorizedError,
  unauthorizedMessage,
  unauthorizedCode,
  getUser,
  normalizeRepo,
  listRepos,
  getRepo,
  createRepo,
}
