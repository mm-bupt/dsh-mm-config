/**
 * 回写后的热生效：profile 组合文件（profiles/<p>/cordis.yml、cordis.patch.yml、package.json、~/.dsh/cordis.patch.yml）
 * 写入后调用宿主 ctx.hmr.reconcileProfile()（在 runExclusive 内），把结果作为 hmr 字段返回给界面；
 * HMR 不存在 / 抛错 / 要求重启 / 有待重启模块 各有对应状态。非组合文件不触发。
 * 用本地裸仓库（file://）充当远端：设备 A 推送，设备 B（带假 hmr）恢复。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const plugin = require('../src/index.js')

const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false']
const git = (args, cwd) => execFileSync('git', [...GIT_ID, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()
const put = (root, rel, content) => { const abs = join(root, ...rel.split('/')); mkdirSync(join(abs, '..'), { recursive: true }); writeFileSync(abs, content) }
const P = '/dsh-mm-config/api'

function makeCreds() {
  const store = new Map()
  store.set(plugin.__internals.credentialKey('github-token'), { kind: 'grant', payload: { accessToken: 'fake', scope: 'repo', user: { login: 'octocat', name: 'Octocat', avatar: '' }, obtainedAt: Date.now() } })
  return { readRecord: async (k) => store.get(k), modifyRecord: async (k, fn) => { const n = await fn(store.get(k)); if (n !== undefined) store.set(k, n); return store.get(k) }, deleteRecord: async (k) => { store.delete(k) } }
}

/** 带可选假 hmr 的宿主上下文；hmr 调用会被记录下来。 */
function makeCtx(creds, hmr) {
  const disposers = []
  let handler = null
  const calls = { reconcile: 0, exclusive: 0 }
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    get: (n) => (n === 'credentials' ? creds : n === 'hmr' ? hmr : undefined),
    webServer: { register: (opts) => { handler = opts.handler; return () => {} } },
    settings: { describe: () => [], update: async () => {}, mutate: async () => {}, documentPath: null },
    connection: { requestRejection: () => undefined },
  }
  if (hmr) {
    hmr.runExclusive = async (op) => { calls.exclusive++; return op() }
    hmr.reconcileProfile = async () => { calls.reconcile++; return hmr.result }
  }
  return { ctx, calls, handler: () => handler, dispose: () => { for (const d of disposers) d() } }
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

/** 在指定 DSH_HOME 下执行 fn（含其返回的 Promise 的整个生命周期）。 */
async function withHome(home, fn) {
  const prev = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try { return await fn() } finally { if (prev === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prev }
}

/** 在指定 DSH_HOME 下启动一个插件实例（= 一台设备）。 */
function device(home, url, hmr) {
  const h = makeCtx(makeCreds(), hmr)
  withHome(home, () => { plugin.apply(h.ctx, { config: {} }); return null })
  const api = (m, p, b) => withHome(home, () => call(h.handler(), m, p, b))
  return { home, h, api, async configure() {
    const r = await api('PUT', P + '/settings', { mode: 'github', repoUrl: url, repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true })
    assert.equal(r.status, 200, r.text)
  } }
}

test('回写后热生效：组合文件写入 → reconcileProfile（在 runExclusive 内）→ hmr 字段反映结果；非组合文件不触发', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const homeA = mkdtempSync(join(tmpdir(), 'dmmc-hmr-a-'))
  const homeB = mkdtempSync(join(tmpdir(), 'dmmc-hmr-b-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-hmr-remote-'))
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome
    for (const d of [homeA, homeB, bare]) rmSync(d, { recursive: true, force: true })
  })
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')
  // 设备 A 推送云端：settings.yaml + profiles/web/cordis.yml
  put(homeA, 'settings.yaml', 'theme: dark\n')
  put(homeA, 'profiles/web/cordis.yml', 'x: 1\n')
  const A = device(homeA, url, null)
  t.after(() => A.h.dispose())
  await A.configure()
  let r = await A.api('POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.pushed, true)
  assert.equal(r.json.hmr, undefined, '推送不触发热生效')

  // 设备 B：本地两个文件都不同；带假 hmr → 恢复后 live，且因为还写了 settings.yaml，不是「全部热生效」
  put(homeB, 'settings.yaml', 'theme: light\n')
  put(homeB, 'profiles/web/cordis.yml', 'x: 2\n')
  const hmrB = { result: { warnings: [], pending: [] } }
  const B = device(homeB, url, hmrB)
  t.after(() => B.h.dispose())
  await B.configure()
  r = await B.api('POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json.written.sort(), ['profiles/web/cordis.yml', 'settings.yaml'])
  assert.deepEqual(r.json.hmr, { state: 'live', coversAll: false, detail: null, warnings: [] })
  assert.equal(B.h.calls.reconcile, 1)
  assert.equal(B.h.calls.exclusive, 1, '应在 runExclusive 内调用')
  assert.equal(readFileSync(join(homeB, 'profiles/web/cordis.yml'), 'utf8'), 'x: 1\n')

  // 只改组合文件再恢复：settings.yaml 相同不写 → coversAll=true
  put(homeB, 'profiles/web/cordis.yml', 'x: 3\n')
  r = await B.api('POST', P + '/sync/pull')
  assert.deepEqual(r.json.written, ['profiles/web/cordis.yml'])
  assert.equal(r.json.hmr.state, 'live')
  assert.equal(r.json.hmr.coversAll, true)
  assert.equal(B.h.calls.reconcile, 2)

  // 只写非组合文件 → 不调 reconcileProfile，state=none
  put(homeB, 'settings.yaml', 'theme: blue\n')
  r = await B.api('POST', P + '/sync/pull')
  assert.deepEqual(r.json.written, ['settings.yaml'])
  assert.deepEqual(r.json.hmr, { state: 'none', coversAll: false, detail: null, warnings: [] })
  assert.equal(B.h.calls.reconcile, 2, '非组合文件不应触发')

  // HMR 要求重启 / 有待重启模块 / 抛错
  put(homeB, 'profiles/web/cordis.yml', 'x: 4\n')
  hmrB.result = { warnings: [], pending: [], restartReason: 'module-comparison' }
  r = await B.api('POST', P + '/sync/pull')
  assert.deepEqual([r.json.hmr.state, r.json.hmr.detail], ['restart', 'module-comparison'])
  put(homeB, 'profiles/web/cordis.yml', 'x: 5\n')
  hmrB.result = { warnings: ['w1'], pending: [{ url: 'file:///x.js', reason: 'host-module' }] }
  r = await B.api('POST', P + '/sync/pull')
  assert.deepEqual([r.json.hmr.state, r.json.hmr.detail, r.json.hmr.warnings], ['partial', '1', ['w1']])
  put(homeB, 'profiles/web/cordis.yml', 'x: 6\n')
  hmrB.result = { warnings: [], pending: [] }
  hmrB.reconcileProfile = async () => { throw new Error('boom') }
  r = await B.api('POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual([r.json.hmr.state, r.json.hmr.detail], ['failed', 'boom'], '热生效失败不影响已写入的文件')

  // 没有 HMR 服务 → unavailable
  put(homeB, 'profiles/web/cordis.yml', 'x: 7\n')
  const C = device(homeB, url, null)
  t.after(() => C.h.dispose())
  r = await C.api('POST', P + '/sync/pull')
  assert.equal(r.json.hmr.state, 'unavailable')
  assert.equal(r.json.hmr.coversAll, true)
})

test('预览计划按文件标注生效方式：组合文件 + HMR 可用 → live，其它 → restart，不变 → none；无 HMR 时全部 restart', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const homeA = mkdtempSync(join(tmpdir(), 'dmmc-plan-a-'))
  const homeB = mkdtempSync(join(tmpdir(), 'dmmc-plan-b-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-plan-remote-'))
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome
    for (const d of [homeA, homeB, bare]) rmSync(d, { recursive: true, force: true })
  })
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')
  put(homeA, 'settings.yaml', 'theme: dark\n')
  put(homeA, 'profiles/web/cordis.yml', 'x: 1\n')
  put(homeA, 'profiles/web/cordis.patch.yml', 'p: 1\n')
  const A = device(homeA, url, null)
  t.after(() => A.h.dispose())
  await A.configure()
  let r = await A.api('POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)

  // 设备 B：三个文件都不同；带 HMR → 两个组合文件 live，settings.yaml restart
  put(homeB, 'settings.yaml', 'theme: light\n')
  put(homeB, 'profiles/web/cordis.yml', 'x: 2\n')
  put(homeB, 'profiles/web/cordis.patch.yml', 'p: 2\n')
  const B = device(homeB, url, { result: { warnings: [], pending: [] } })
  t.after(() => B.h.dispose())
  await B.configure()
  const effectOf = (plan) => Object.fromEntries(plan.map((p) => [p.path, p.effect]))
  r = await B.api('GET', P + '/sync/preview')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(effectOf(r.json.plan), { 'profiles/web/cordis.patch.yml': 'live', 'profiles/web/cordis.yml': 'live', 'settings.yaml': 'restart' })
  r = await B.api('POST', P + '/scenario/preview', { scenario: 'main' })
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(effectOf(r.json.plan), { 'profiles/web/cordis.patch.yml': 'live', 'profiles/web/cordis.yml': 'live', 'settings.yaml': 'restart' })
  // 相同的文件标 none
  put(homeB, 'settings.yaml', 'theme: dark\n')
  r = await B.api('GET', P + '/sync/preview')
  assert.equal(effectOf(r.json.plan)['settings.yaml'], 'none')
  put(homeB, 'settings.yaml', 'theme: light\n')
  // 没有 HMR → 全部 restart
  const C = device(homeB, url, null)
  t.after(() => C.h.dispose())
  r = await C.api('GET', P + '/sync/preview')
  assert.deepEqual(effectOf(r.json.plan), { 'profiles/web/cordis.patch.yml': 'restart', 'profiles/web/cordis.yml': 'restart', 'settings.yaml': 'restart' })
})
