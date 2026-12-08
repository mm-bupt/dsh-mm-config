/**
 * dsh-mm-config — GitHub OAuth（Device Flow）与仓库 REST。
 *
 *  - 基于插件内置的、已申请的 OAuth App（src/github-app.js）做 Device Flow 登录：
 *      1) POST /login/device/code  → 拿到 user_code / device_code / verification_uri
 *      2) 用户在浏览器打开 verification_uri 输入 user_code 并授权
 *      3) 宿主按 interval 轮询 /login/oauth/access_token，直到拿到 access_token
 *    无需 Client Secret、无需回调地址与本地回环服务器。
 *  - token 经调用方 onToken 回调落进宿主 credentials 服务，永不进设置/备份/仓库。
 *  - 仓库 REST：列仓库、检查存在（404 → null）、创建仓库（默认私有，可选公开）。
 */

'use strict'

const APP = require('./github-app.js')

// ── HTTP 工具 ──────────────────────────────────────────────────────────────

/** 出站请求超时：网络慢/被墙时必须明确失败，否则客户端的 busy 态会一直挂着、后续点击全部被忽略。 */
const TIMEOUT_MS = 20000

function withTimeout() {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(TIMEOUT_MS) } : {}
}

function isTimeout(e) {
  return !!(e && (e.name === 'TimeoutError' || e.name === 'AbortError' || /timeout|aborted/i.test(String(e && e.message || ''))))
}

function timeoutError() {
  return new Error(`连接 GitHub 超时（${Math.round(TIMEOUT_MS / 1000)} 秒），请检查网络或代理后重试`)
}

/** form POST，Accept: application/json；不在 !ok 时抛错（Device Flow 的错误也走 JSON body）。 */
async function postForm(url, params) {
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
  } catch (e) { if (isTimeout(e)) throw timeoutError(); throw new Error(`无法连接 GitHub：${e && e.message || e}`) }
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  return { status: res.status, ok: res.ok, body }
}

function describeError(status, body, text) {
  const msg = body && (body.message || body.error_description || body.error)
  return `GitHub HTTP ${status}: ${msg || String(text || '').slice(0, 200)}`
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

/** GitHub REST 调用。allow404 时 404 返回 null。 */
async function githubRequest(path, token, { method = 'GET', body, allow404 = false } = {}) {
  let res
  try {
    res = await fetch(APP.API_BASE + path, {
      method,
      headers: githubHeaders(token, body ? { 'content-type': 'application/json' } : undefined),
      body: body ? JSON.stringify(body) : undefined,
      ...withTimeout(),
    })
  } catch (e) { if (isTimeout(e)) throw timeoutError(); throw new Error(`无法连接 GitHub：${e && e.message || e}`) }
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = null }
  if (allow404 && res.status === 404) return null
  if (!res.ok) throw new Error(describeError(res.status, json, text))
  return json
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
    return { status: 'ok', payload: { accessToken: body.access_token, scope: body.scope || '', tokenType: body.token_type || 'bearer' } }
  }
  const err = body && body.error
  if (err === 'authorization_pending') return { status: 'pending' }
  if (err === 'slow_down') return { status: 'slow_down' }
  if (err === 'expired_token') return { status: 'expired', error: '授权码已过期，请重新发起登录' }
  if (err === 'access_denied') return { status: 'denied', error: '你拒绝了 GitHub 授权' }
  return { status: 'error', error: describeError(status, body, '') }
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
        await onToken({ ...r.payload, user, obtainedAt: Date.now() })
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

// ── 用户 / 仓库 REST ────────────────────────────────────────────────────────

async function getUser(token) {
  const body = await githubRequest('/user', token)
  return { login: body && body.login || '', name: body && (body.name || body.login) || '', avatar: body && body.avatar_url || '' }
}

function normalizeRepo(r) {
  if (!r) return null
  return {
    name: r.name,
    fullName: r.full_name,
    owner: r.owner && r.owner.login || (typeof r.full_name === 'string' ? r.full_name.split('/')[0] : ''),
    private: r.private === true,
    htmlUrl: r.html_url,
    cloneUrl: r.clone_url,
    updatedAt: r.updated_at || null,
    desc: r.description || '',
    permissions: r.permissions || null,
  }
}

async function listRepos(token) {
  const out = []
  for (let page = 1; page <= 5; page++) {
    const batch = await githubRequest(`/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator`, token)
    if (!Array.isArray(batch) || batch.length === 0) break
    for (const r of batch) { const n = normalizeRepo(r); if (n) out.push(n) }
    if (batch.length < 100) break
  }
  return out
}

/** 读取单个仓库；不存在或不可见返回 null。 */
async function getRepo(token, fullName) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(fullName || ''))) throw new Error('仓库全名非法')
  return normalizeRepo(await githubRequest(`/repos/${fullName}`, token, { allow404: true }))
}

/**
 * 创建仓库（默认私有）。
 * @param {string} token
 * @param {{owner?: string, name: string, isPrivate?: boolean, login?: string}} opts owner 与 login 不同时走 org 接口
 */
async function createRepo(token, { owner, name, isPrivate, login }) {
  const safeName = String(name || '').trim()
  if (!/^[\w.-]{1,100}$/.test(safeName)) throw new Error('仓库名只允许字母、数字、- _ .（1-100 字符）')
  if (/^[.-]/.test(safeName)) throw new Error('仓库名不能以 . 或 - 开头')
  const useOrg = !!(owner && login && owner.toLowerCase() !== login.toLowerCase())
  const path = useOrg ? `/orgs/${encodeURIComponent(owner)}/repos` : '/user/repos'
  const body = await githubRequest(path, token, {
    method: 'POST',
    body: { name: safeName, private: isPrivate !== false, auto_init: false },
  })
  return normalizeRepo(body)
}

module.exports = {
  githubHeaders,
  postForm,
  fetchJson,
  githubRequest,
  requestDeviceCode,
  pollDeviceToken,
  createDeviceFlowManager,
  getUser,
  normalizeRepo,
  listRepos,
  getRepo,
  createRepo,
}
