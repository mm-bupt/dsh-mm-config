/**
 * dsh-mm-config — GitHub / Gitee OAuth（授权码流程 + 本地回环回调）与仓库 REST。
 *
 *  - 用户在插件设置页填自己注册的 OAuth 应用凭据（client_id / client_secret），
 *    存进宿主 credentials 服务，插件不内置任何官方应用凭据。
 *  - 回调地址固定为 http://127.0.0.1:<oauthPort>/oauth/callback/<provider>
 *    （Gitee 要求与应用注册的回调地址完全一致；GitHub 对 localhost 放行任意端口，
 *    但固定端口让两端行为一致、文档可写死）。
 *  - 浏览器由 Client 侧 window.open 打开授权页；回环服务器接住 code 后换 token，
 *    token 经 credentials.modifyRecord 落库，UI 轮询状态。
 *  - Gitee 的 access_token 有效期 1 天：存 refresh_token，用前按需刷新。
 */

'use strict'

const http = require('node:http')
const crypto = require('node:crypto')

const PROVIDERS = {
  github: {
    label: 'GitHub',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    apiBase: 'https://api.github.com',
    scope: 'repo',
    // GitHub: Bearer 头
    authHeader: (token) => ({ authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' }),
  },
  gitee: {
    label: 'Gitee',
    authorizeUrl: 'https://gitee.com/oauth/authorize',
    tokenUrl: 'https://gitee.com/oauth/token',
    apiBase: 'https://gitee.com/api/v5',
    scope: 'user_info projects',
    // Gitee OpenAPI v5：凭证走 query 参数 access_token（PRIVATE-TOKEN 头不属于其公开行为）
    authHeader: () => ({}),
    authQuery: (token) => `access_token=${encodeURIComponent(token)}`,
  },
}

function providerOf(name) {
  const p = PROVIDERS[name]
  if (!p) throw new Error(`未知的托管方：${name}`)
  return p
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

// ── HTTP 工具 ──────────────────────────────────────────────────────────────

async function fetchJson(url, options = {}) {
  const res = await fetch(url, {
    redirect: 'follow',
    ...options,
    headers: { 'user-agent': 'dsh-mm-config', ...(options.headers || {}) },
  })
  const text = await res.text()
  let body = null
  try { body = text ? JSON.parse(text) : null } catch { body = null }
  if (!res.ok) {
    const msg = body && (body.message || body.error_description || body.error) || text.slice(0, 200)
    throw new Error(`HTTP ${res.status}: ${msg}`)
  }
  return body
}

function apiUrl(provider, path, token) {
  const p = providerOf(provider)
  const base = p.apiBase + path
  return p.authQuery ? base + (path.includes('?') ? '&' : '?') + p.authQuery(token) : base
}

// ── 授权码交换 / 刷新 ──────────────────────────────────────────────────────

async function exchangeCode(provider, { code, clientId, clientSecret, redirectUri }) {
  const p = providerOf(provider)
  if (provider === 'github') {
    const body = await fetchJson(p.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
    })
    if (!body || !body.access_token) throw new Error(body && body.error_description || 'GitHub 未返回 access_token')
    return { accessToken: body.access_token, refreshToken: null, expiresAt: null, scope: body.scope || '' }
  }
  // gitee：form 表单
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    redirect_uri: redirectUri,
    client_secret: clientSecret,
  })
  const body = await fetchJson(p.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  if (!body || !body.access_token) throw new Error('Gitee 未返回 access_token')
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token || null,
    expiresAt: body.expires_in ? Date.now() + body.expires_in * 1000 : null,
    scope: body.scope || '',
  }
}

async function refreshGitee({ refreshToken, clientId, clientSecret }) {
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  })
  const body = await fetchJson(PROVIDERS.gitee.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  if (!body || !body.access_token) throw new Error('Gitee token 刷新失败')
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token || refreshToken,
    expiresAt: body.expires_in ? Date.now() + body.expires_in * 1000 : null,
    scope: body.scope || '',
  }
}

// ── 仓库 / 用户 REST ───────────────────────────────────────────────────────

async function getUser(provider, token) {
  const p = providerOf(provider)
  const body = await fetchJson(apiUrl(provider, '/user', token), { headers: p.authHeader(token) })
  return { login: body && body.login || '', name: body && (body.name || body.login) || '', avatar: body && body.avatar_url || '' }
}

function normalizeRepo(provider, r) {
  if (!r) return null
  if (provider === 'github') {
    return {
      name: r.name, fullName: r.full_name,
      private: r.private === true,
      htmlUrl: r.html_url, cloneUrl: r.clone_url,
      updatedAt: r.updated_at || null,
      desc: r.description || '',
    }
  }
  return {
    name: r.name, fullName: r.full_name || (r.namespace && r.namespace.path ? r.namespace.path + '/' + r.path : r.name),
    // Gitee：private 布尔 + public 整数（0=私有）两种字段形态都兜
    private: r.private === true || r.public === 0,
    htmlUrl: r.html_url, cloneUrl: (r.html_url || '') + '.git',
    updatedAt: r.updated_at || null,
    desc: r.description || '',
  }
}

async function listRepos(provider, token) {
  const p = providerOf(provider)
  const out = []
  for (let page = 1; page <= 5; page++) {
    const path = provider === 'github'
      ? `/user/repos?per_page=100&page=${page}&sort=updated&affiliation=owner,collaborator`
      : `/user/repos?per_page=100&page=${page}&sort=updated&type=all`
    const batch = await fetchJson(apiUrl(provider, path, token), { headers: p.authHeader(token) })
    if (!Array.isArray(batch) || batch.length === 0) break
    for (const r of batch) { const n = normalizeRepo(provider, r); if (n) out.push(n) }
    if (batch.length < 100) break
  }
  return out
}

async function createRepo(provider, token, name) {
  const p = providerOf(provider)
  const safeName = String(name || '').trim()
  if (!/^[\w.-]{1,100}$/.test(safeName)) throw new Error('仓库名只允许字母、数字、- _ .（1-100 字符）')
  if (provider === 'github') {
    const body = await fetchJson(p.apiBase + '/user/repos', {
      method: 'POST',
      headers: { ...p.authHeader(token), 'content-type': 'application/json' },
      body: JSON.stringify({ name: safeName, private: true, auto_init: false }),
    })
    return normalizeRepo(provider, body)
  }
  const form = new URLSearchParams({ name: safeName, private: 'true' })
  const body = await fetchJson(apiUrl(provider, '/user/repos', token), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  return normalizeRepo(provider, body)
}

/** 读取单个仓库的私有性（选择仓库时校验）。 */
async function getRepo(provider, token, fullName) {
  const p = providerOf(provider)
  const body = await fetchJson(apiUrl(provider, `/repos/${fullName}`, token), { headers: p.authHeader(token) })
  return normalizeRepo(provider, body)
}

// ── 回环回调服务器 ─────────────────────────────────────────────────────────

const CALLBACK_PAGE = (ok, message) => `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>dsh-mm-config</title>
<style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:80vh;margin:0;background:#f6f7f9;color:#24292f}
.card{background:#fff;border:1px solid #d0d7de;border-radius:12px;padding:32px 40px;max-width:420px;text-align:center;box-shadow:0 4px 16px rgba(0,0,0,.06)}
h1{font-size:18px;margin:0 0 8px}p{font-size:14px;color:#57606a;margin:0}</style></head>
<body><div class="card"><h1>${ok ? '✅ 授权成功' : '❌ 授权失败'}</h1><p>${escapeHtml(message)}${ok ? ' 你可以关闭此页面，回到 DeepSeek Harness 继续。' : ''}</p></div></body></html>`

/**
 * 管理一次一进行的授权尝试。
 * onToken(provider, tokenPayload) 由调用方提供（写 credentials）。
 */
function createOAuthManager({ log, onToken }) {
  let server = null
  let serverPort = 0
  const attempts = new Map() // provider → { state, phase, error, redirectUri, clientId, clientSecret, timer }

  function attemptStatus(provider) {
    const a = attempts.get(provider)
    if (!a) return { phase: 'idle' }
    return { phase: a.phase, error: a.error || null, redirectUri: a.redirectUri }
  }

  async function ensureServer(port) {
    if (server && serverPort === port) return
    if (server) { await new Promise((r) => server.close(r)); server = null }
    server = http.createServer((req, res) => { void handleRequest(req, res) })
    await new Promise((fulfil, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', () => { server.removeListener('error', reject); fulfil() })
    })
    serverPort = port
  }

  async function handleRequest(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const m = url.pathname.match(/^\/oauth\/callback\/(github|gitee)\/?$/)
      if (!m) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); return }
      const provider = m[1]
      const attempt = attempts.get(provider)
      const fail = (message) => {
        if (attempt) { attempt.phase = 'error'; attempt.error = message }
        res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' })
        res.end(CALLBACK_PAGE(false, message))
      }
      if (!attempt || attempt.phase !== 'pending') { fail('没有进行中的授权（可能已超时），请回到设置页重新点击登录。'); return }
      const state = url.searchParams.get('state') || ''
      if (!state || state !== attempt.state) { fail('state 校验失败（可能是过期链接），请重新发起登录。'); return }
      const errParam = url.searchParams.get('error')
      if (errParam) { fail(`授权被拒绝：${url.searchParams.get('error_description') || errParam}`); return }
      const code = url.searchParams.get('code') || ''
      if (!code) { fail('回调缺少 code。'); return }
      try {
        const payload = await exchangeCode(provider, {
          code, clientId: attempt.clientId, clientSecret: attempt.clientSecret, redirectUri: attempt.redirectUri,
        })
        const user = await getUser(provider, payload.accessToken).catch(() => null)
        await onToken(provider, { ...payload, user, obtainedAt: Date.now() })
        attempt.phase = 'authorized'
        attempt.error = null
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        res.end(CALLBACK_PAGE(true, user ? `已登录为 ${user.name || user.login}。` : '已完成授权。'))
      } catch (e) {
        fail(String(e && e.message || e))
      }
    } catch (e) {
      try { res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end(String(e && e.message || e)) } catch { /* socket gone */ }
    }
  }

  async function begin(provider, { clientId, clientSecret, port }) {
    providerOf(provider)
    if (!clientId || !clientSecret) throw new Error('请先保存 OAuth 应用的 Client ID 与 Client Secret')
    const existing = attempts.get(provider)
    if (existing && existing.phase === 'pending') {
      return { authorizeUrl: existing.authorizeUrl, redirectUri: existing.redirectUri, already: true }
    }
    await ensureServer(port)
    const state = crypto.randomBytes(16).toString('hex')
    const redirectUri = `http://127.0.0.1:${serverPort}/oauth/callback/${provider}`
    const p = PROVIDERS[provider]
    const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, state })
    if (provider === 'github') params.set('scope', p.scope)
    else { params.set('response_type', 'code'); params.set('scope', p.scope) }
    const authorizeUrl = `${p.authorizeUrl}?${params.toString()}`
    const attempt = { state, phase: 'pending', error: null, redirectUri, authorizeUrl, clientId, clientSecret }
    attempt.timer = setTimeout(() => {
      const a = attempts.get(provider)
      if (a && a.phase === 'pending') { a.phase = 'error'; a.error = '授权超时（10 分钟），请重试' }
    }, 10 * 60 * 1000)
    if (typeof attempt.timer.unref === 'function') attempt.timer.unref()
    attempts.set(provider, attempt)
    return { authorizeUrl, redirectUri }
  }

  function cancel(provider) {
    const a = attempts.get(provider)
    if (a) { if (a.timer) clearTimeout(a.timer); attempts.delete(provider) }
  }

  function close() {
    for (const [, a] of attempts) if (a.timer) clearTimeout(a.timer)
    attempts.clear()
    if (server) { try { server.close() } catch { /* ignore */ } server = null }
  }

  return { begin, cancel, status: attemptStatus, close }
}

module.exports = {
  PROVIDERS,
  providerOf,
  escapeHtml,
  fetchJson,
  apiUrl,
  exchangeCode,
  refreshGitee,
  getUser,
  normalizeRepo,
  listRepos,
  createRepo,
  getRepo,
  createOAuthManager,
}
