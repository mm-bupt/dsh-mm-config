import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const G = require('../src/git.js')
const O = require('../src/oauth.js')
const S = require('../src/scenario.js')
const APP = require('../src/github-app.js')

// ── fetch mock ─────────────────────────────────────────────────────────────

function mockFetch(handler) {
  const orig = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, opts = {}) => {
    const body = opts.body && typeof opts.body === 'string' ? Object.fromEntries(new URLSearchParams(opts.body)) : null
    const json = opts.body && String(opts.headers && opts.headers['content-type'] || '').includes('json') ? JSON.parse(opts.body) : null
    calls.push({ url: String(url), method: opts.method || 'GET', form: body, json, headers: opts.headers || {} })
    const r = await handler({ url: String(url), method: opts.method || 'GET', form: body, json })
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => JSON.stringify(r.body) }
  }
  return { calls, restore: () => { globalThis.fetch = orig } }
}

// ── git ────────────────────────────────────────────────────────────────────

test('parseRepoUrl：github / generic / scp 形式', () => {
  assert.deepEqual(G.parseRepoUrl('https://github.com/foo/bar.git'), { kind: 'github', host: 'github.com', owner: 'foo', repo: 'bar' })
  assert.equal(G.parseRepoUrl('git@github.com:foo/bar.git').kind, 'github')
  assert.equal(G.parseRepoUrl('https://git.example.com/foo/bar.git').kind, 'generic')
  assert.equal(G.parseRepoUrl('not a url'), null)
})

test('git 用户名按托管方：github→x-access-token，其它→oauth2', () => {
  assert.equal(G.gitUsernameForUrl('https://github.com/a/b.git'), 'x-access-token')
  assert.equal(G.gitUsernameForUrl('https://git.example.com/a/b.git'), 'oauth2')
})

test('githubHttpsCloneUrl', () => {
  assert.equal(G.githubHttpsCloneUrl('a/b'), 'https://github.com/a/b.git')
})

test('authEnv：token 只进 env（askpass），无 token 时无 env', () => {
  const env = G.authEnvFor('tok123', 'oauth2')
  assert.equal(env.DSH_MMC_TOKEN, 'tok123')
  assert.equal(env.GIT_TERMINAL_PROMPT, '0')
  assert.ok(env.GIT_ASKPASS.endsWith('.askpass.sh'))
  assert.equal(G.authEnvFor('', 'oauth2'), undefined)
})

// ── scenario ───────────────────────────────────────────────────────────────

test('scenario：场景 ↔ 分支映射（main 默认，其它 release/<name>）', () => {
  assert.equal(S.branchForScenario('main'), 'main')
  assert.equal(S.branchForScenario(''), 'main')
  assert.equal(S.branchForScenario(' work '), 'release/work')
  assert.equal(S.scenarioOfBranch('main'), 'main')
  assert.equal(S.scenarioOfBranch('release/work'), 'work')
  assert.equal(S.scenarioOfBranch('dev'), null, '非场景体系的分支不映射')
  assert.equal(S.scenarioOfBranch('release/release/x'), null, '嵌套前缀拒绝')
})

test('scenario：名称校验遵循 git 分支限制', () => {
  assert.equal(S.validateScenarioName('work-1.0'), null)
  assert.equal(S.validateScenarioName('Feature_X'), null)
  assert.match(S.validateScenarioName(''), /不能为空/)
  assert.match(S.validateScenarioName('main'), /默认场景/)
  assert.match(S.validateScenarioName('-x'), /只允许/)
  assert.match(S.validateScenarioName('a/b'), /只允许/)
  assert.match(S.validateScenarioName('a..b'), /\.\./)
  assert.match(S.validateScenarioName('a.lock'), /lock/)
  assert.match(S.validateScenarioName('123'), /全是数字/)
  assert.match(S.validateScenarioName('a'.repeat(65)), /1-64/)
})

test('scenario：由远端分支生成列表（恒含 main，标注当前与远端存在性）', () => {
  const list = S.listScenariosFromBranches(['main', 'release/b', 'dev', 'release/a'], 'b')
  assert.deepEqual(list.map((s) => s.name), ['main', 'a', 'b'])
  assert.deepEqual(list.map((s) => s.current), [false, false, true])
  assert.deepEqual(list.map((s) => s.hasRemote), [true, true, true])
  // 本地记录的场景远端还没有（尚未推送）也要列出
  const fresh = S.listScenariosFromBranches([], 'work')
  assert.deepEqual(fresh.map((s) => [s.name, s.hasRemote]), [['main', false], ['work', false]])
})

// ── oauth：Device Flow ─────────────────────────────────────────────────────

test('oauth：设备码申请（form + Accept json），未启用 Device Flow 时给出可操作提示', async () => {
  const m = mockFetch(({ url, form }) => url === APP.DEVICE_CODE_URL
    ? { status: 200, body: { device_code: 'dc', user_code: 'WDJB-MJHT', verification_uri: 'https://github.com/login/device', expires_in: 899, interval: 5 } }
    : { status: 400, body: {} })
  try {
    const d = await O.requestDeviceCode(APP.CLIENT_ID)
    assert.equal(d.userCode, 'WDJB-MJHT')
    assert.equal(d.expiresIn, 899)
    assert.equal(d.interval, 5)
    assert.equal(m.calls[0].form.client_id, APP.CLIENT_ID)
    assert.equal(m.calls[0].form.scope, APP.SCOPE)
    assert.equal(m.calls[0].headers.accept, 'application/json')
  } finally { m.restore() }

  const m2 = mockFetch(() => ({ status: 400, body: { error: 'device_flow_disabled', error_description: 'Device Flow must be explicitly enabled for this App' } }))
  try {
    await assert.rejects(() => O.requestDeviceCode(APP.CLIENT_ID), /Enable Device Flow/)
  } finally { m2.restore() }

  const m3 = mockFetch(() => ({ status: 404, body: { error: 'incorrect_client_credentials' } }))
  try {
    await assert.rejects(() => O.requestDeviceCode('bad'), /incorrect_client_credentials/)
  } finally { m3.restore() }

  await assert.rejects(() => O.requestDeviceCode(''), /Client ID/)
})

test('oauth：设备码换 token 的状态映射', async () => {
  const cases = [
    [{ access_token: 'tok', scope: 'repo' }, 'ok'],
    [{ error: 'authorization_pending' }, 'pending'],
    [{ error: 'slow_down' }, 'slow_down'],
    [{ error: 'expired_token' }, 'expired'],
    [{ error: 'access_denied' }, 'denied'],
    [{ error: 'incorrect_device_code' }, 'error'],
  ]
  for (const [body, expected] of cases) {
    const m = mockFetch(() => ({ status: 200, body }))
    try {
      const r = await O.pollDeviceToken(APP.CLIENT_ID, 'dc')
      assert.equal(r.status, expected, JSON.stringify(body))
      if (expected === 'ok') assert.equal(r.payload.accessToken, 'tok')
    } finally { m.restore() }
  }
})

test('oauth：Device Flow 管理器——pending→authorized 写 token；denied→error；cancel 幂等；status 不泄露 device_code', async () => {
  let tokenReply = { error: 'authorization_pending' }
  const saved = []
  const m = mockFetch(({ url }) => url === APP.DEVICE_CODE_URL
    ? { status: 200, body: { device_code: 'SECRET-DEVICE', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 600, interval: 1 } }
    : url === APP.API_BASE + '/user' ? { status: 200, body: { login: 'octo', name: 'Octo', avatar_url: '' } }
    : { status: 200, body: tokenReply })
  try {
    const mgr = O.createDeviceFlowManager({ log: () => {}, onToken: async (p) => { saved.push(p) } })
    const st = await mgr.begin(APP.CLIENT_ID)
    assert.equal(st.phase, 'pending')
    assert.equal(st.userCode, 'ABCD-1234')
    assert.equal(JSON.stringify(st).includes('SECRET-DEVICE'), false, 'status 不暴露 device_code')
    // 幂等：pending 期间再次 begin 返回同一流程
    const again = await mgr.begin(APP.CLIENT_ID)
    assert.equal(again.already, true)
    assert.equal(again.userCode, 'ABCD-1234')

    // 等一轮轮询（pending 不改变状态）
    await new Promise((r) => setTimeout(r, 1300))
    assert.equal(mgr.status().phase, 'pending')

    // 用户授权后：下一轮拿到 token 并落库
    tokenReply = { access_token: 'tok-1', scope: 'repo' }
    await new Promise((r) => setTimeout(r, 1300))
    assert.equal(mgr.status().phase, 'authorized')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].accessToken, 'tok-1')
    assert.equal(saved[0].user.login, 'octo')
    mgr.cancel()
    assert.equal(mgr.status().phase, 'idle')
  } finally { m.restore() }

  // 拒绝授权 → error
  const m2 = mockFetch(({ url }) => url === APP.DEVICE_CODE_URL
    ? { status: 200, body: { device_code: 'd', user_code: 'U', verification_uri: 'x', expires_in: 600, interval: 1 } }
    : { status: 200, body: { error: 'access_denied' } })
  try {
    const mgr = O.createDeviceFlowManager({ log: () => {}, onToken: async () => { throw new Error('不应写 token') } })
    await mgr.begin(APP.CLIENT_ID)
    await new Promise((r) => setTimeout(r, 1300))
    assert.equal(mgr.status().phase, 'error')
    assert.match(mgr.status().error, /拒绝/)
    mgr.close()
  } finally { m2.restore() }
})

// ── oauth：仓库 REST ───────────────────────────────────────────────────────

test('oauth：仓库归一化', () => {
  const gh = O.normalizeRepo({ name: 'a', full_name: 'o/a', owner: { login: 'o' }, private: true, html_url: 'https://github.com/o/a', clone_url: 'https://github.com/o/a.git', updated_at: 'x', description: 'd', permissions: { push: true } })
  assert.equal(gh.fullName, 'o/a')
  assert.equal(gh.owner, 'o')
  assert.equal(gh.private, true)
  assert.equal(gh.cloneUrl, 'https://github.com/o/a.git')
  assert.equal(O.normalizeRepo(null), null)
})

test('oauth：getRepo 404 → null；其它错误抛出', async () => {
  const m = mockFetch(({ url }) => url.endsWith('/repos/o/missing') ? { status: 404, body: { message: 'Not Found' } } : { status: 500, body: { message: 'boom' } })
  try {
    assert.equal(await O.getRepo('tok', 'o/missing'), null)
    await assert.rejects(() => O.getRepo('tok', 'o/broken'), /boom/)
    await assert.rejects(() => O.getRepo('tok', 'bad name'), /非法/)
  } finally { m.restore() }
})

test('oauth：createRepo 默认私有；公开需显式 isPrivate:false；owner≠login 走 org 接口；校验名字', async () => {
  const m = mockFetch(({ json }) => ({ status: 201, body: { name: json.name, full_name: 'octo/' + json.name, private: json.private } }))
  try {
    await O.createRepo('tok', { name: 'dsh-mm-config-repo', login: 'octo' })
    assert.equal(m.calls[0].url, APP.API_BASE + '/user/repos')
    assert.equal(m.calls[0].json.private, true, '默认私有')
    await O.createRepo('tok', { name: 'x', isPrivate: false, login: 'octo' })
    assert.equal(m.calls[1].json.private, false)
    await O.createRepo('tok', { name: 'x', owner: 'my-org', login: 'octo' })
    assert.equal(m.calls[2].url, APP.API_BASE + '/orgs/my-org/repos')
    await O.createRepo('tok', { name: 'x', owner: 'octo', login: 'octo' })
    assert.equal(m.calls[3].url, APP.API_BASE + '/user/repos', 'owner 与 login 相同仍走 user 接口')
  } finally { m.restore() }
  await assert.rejects(() => O.createRepo('tok', { name: 'bad name!' }), /仓库名/)
  await assert.rejects(() => O.createRepo('tok', { name: '' }), /仓库名/)
  await assert.rejects(() => O.createRepo('tok', { name: '-x' }), /开头/)
})

test('oauth：listRepos 分页直到不满一页', async () => {
  const page = (n) => Array.from({ length: n }, (_, i) => ({ name: 'r' + i, full_name: 'o/r' + i, private: true }))
  const m = mockFetch(({ url }) => {
    const p = new URL(url).searchParams.get('page')
    return { status: 200, body: p === '1' ? page(100) : p === '2' ? page(3) : [] }
  })
  try {
    const repos = await O.listRepos('tok')
    assert.equal(repos.length, 103)
    assert.equal(m.calls.length, 2)
    assert.equal(m.calls[0].headers.authorization, 'Bearer tok')
  } finally { m.restore() }
})
