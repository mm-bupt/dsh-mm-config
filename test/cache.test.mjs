/**
 * 后台缓存：同步状态 / 场景列表不再在打开设置页时现算（要走 git / GitHub API）。
 *   首次读取现算并缓存 → 再次读取直接给（本地文件变了也不重算）→ ?refresh=1 强制刷新 →
 *   推送 / 恢复 / 切换等操作让缓存失效（下一次读取现算）→ 刷新策略设置（开关 / 间隔）落在 /status。
 * 用本地裸仓库（file://，免鉴权）充当远端，通过插件的 HTTP 处理器走完整链路。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const plugin = require('../src/index.js')

const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false']
const git = (args, cwd) => execFileSync('git', [...GIT_ID, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()

function put(root, rel, content) {
  const abs = join(root, ...rel.split('/'))
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content)
}

function makeCreds() {
  const store = new Map()
  store.set(plugin.__internals.credentialKey('github-token'), { kind: 'grant', payload: { accessToken: 'fake', scope: 'repo', user: { login: 'octocat', name: 'Octocat', avatar: '' }, obtainedAt: Date.now() } })
  let chain = Promise.resolve()
  return {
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

const P = '/dsh-mm-config/api'

test('缓存：同步状态 / 场景列表首次现算、之后直接给缓存；?refresh=1 强制刷新；推送后失效重算；刷新策略可配置', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-cache-home-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-cache-remote-'))
  delete process.env.DSH_HOME
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    for (const d of [home, bare]) rmSync(d, { recursive: true, force: true })
  })

  put(home, 'settings.yaml', 'theme: dark\n')
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')

  const h = makeCtx(makeCreds())
  process.env.DSH_HOME = home
  plugin.apply(h.ctx, { config: {} })
  t.after(() => h.dispose())
  let r = await call(h.handler(), 'PUT', P + '/settings', { mode: 'github', repoUrl: url, repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true })
  assert.equal(r.status, 200, r.text)

  // 1. 首次读取：现算（远端空仓 → 尚未推送），带 cachedAt
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.neverPushed, true)
  assert.deepEqual(r.json.added, ['settings.yaml'])
  const firstAt = r.json.cachedAt
  assert.ok(Number.isFinite(firstAt))
  assert.equal(r.json.refreshError, null)

  // 2. 本地文件变了，再读仍是缓存（打开设置页不重算）：cachedAt 与内容都不变
  put(home, 'profiles/web/cordis.yml', 'x: 1\n')
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.equal(r.json.cachedAt, firstAt, '应直接给缓存')
  assert.deepEqual(r.json.added, ['settings.yaml'], '缓存内容不应悄悄变化')

  // 3. ⟳ 强制刷新：重新现算，看到新文件
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.status, 200, r.text)
  assert.ok(r.json.cachedAt >= firstAt)
  assert.deepEqual(r.json.added.sort(), ['profiles/web/cordis.yml', 'settings.yaml'])
  const refreshedAt = r.json.cachedAt

  // 4. 场景列表也走缓存：两次 cachedAt 相同；强制刷新后仍只有 main（本地记录的场景远端还没有）
  r = await call(h.handler(), 'POST', P + '/scenario/list')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json.scenarios.map((s) => s.name), ['main'])
  const listAt = r.json.cachedAt
  r = await call(h.handler(), 'POST', P + '/scenario/list')
  assert.equal(r.json.cachedAt, listAt, '场景列表应直接给缓存')
  r = await call(h.handler(), 'POST', P + '/scenario/list?refresh=1')
  assert.ok(r.json.cachedAt >= listAt)

  // 5. 推送让缓存失效：下一次读取现算 → 已同步
  r = await call(h.handler(), 'POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.pushed, true)
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.ok(r.json.cachedAt >= refreshedAt, '推送后应重新现算')
  assert.equal(r.json.synced, true, r.text)

  // 6. /status 暴露刷新策略与各缓存项的上次刷新时间
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.cache.autoRefresh, true)
  assert.equal(r.json.cache.intervalMin, 30)
  assert.equal(r.json.cache.entries.sync.ok, true)
  assert.equal(r.json.cache.entries.scenarios, null, '推送同时作废场景缓存，再次读取前为空')
  assert.equal(r.json.cache.entries.repos, null, 'GitHub API 的仓库列表未读取过，没有缓存项')

  // 7. 刷新策略：关闭自动刷新、改间隔（下限 5 分钟）
  r = await call(h.handler(), 'PUT', P + '/settings', { autoRefresh: false, refreshIntervalMin: 10 })
  assert.equal(r.status, 200, r.text)
  r = await call(h.handler(), 'GET', P + '/status')
  assert.deepEqual([r.json.cache.autoRefresh, r.json.cache.intervalMin], [false, 10])
  r = await call(h.handler(), 'PUT', P + '/settings', { refreshIntervalMin: 1 })
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.cache.intervalMin, 5, '间隔下限 5 分钟')

  // 8. 改备份范围属于同步相关设置 → 缓存作废，下一次读取现算
  const before = (await call(h.handler(), 'POST', P + '/sync/check')).json
  await call(h.handler(), 'PUT', P + '/settings', { extraExcludes: 'profiles/**' })
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.ok(r.json.cachedAt >= before.cachedAt)
  assert.deepEqual(r.json.removed, ['profiles/web/cordis.yml'], '范围变化后应现算：被排除的文件在云端多出')
})
