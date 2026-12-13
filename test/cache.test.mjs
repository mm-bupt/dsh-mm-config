/**
 * 后台缓存：同步状态 / 分支列表不再在打开设置页时现算（要走 git / GitHub API）。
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

test('缓存：同步状态 / 分支列表首次现算、之后直接给缓存；?refresh=1 强制刷新；推送后失效重算；刷新策略可配置', async (t) => {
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

  // 4. 分支列表也走缓存：两次 cachedAt 相同；强制刷新后仍只有 main（远端还没有其它分支）
  r = await call(h.handler(), 'POST', P + '/branch/list')
  assert.equal(r.status, 200, r.text)
  assert.deepEqual(r.json.branches.map((b) => b.name), ['main'])
  const listAt = r.json.cachedAt
  r = await call(h.handler(), 'POST', P + '/branch/list')
  assert.equal(r.json.cachedAt, listAt, '分支列表应直接给缓存')
  r = await call(h.handler(), 'POST', P + '/branch/list?refresh=1')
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
  assert.equal(r.json.cache.entries.branches, null, '推送同时作废分支缓存，再次读取前为空')
  assert.equal(r.json.cache.entries.repos, null, 'GitHub API 的仓库列表未读取过，没有缓存项')

  // 7. 刷新策略：关闭自动刷新、改间隔（下限 5 分钟）
  r = await call(h.handler(), 'PUT', P + '/settings', { autoRefresh: false, refreshIntervalMin: 10 })
  assert.equal(r.status, 200, r.text)
  r = await call(h.handler(), 'GET', P + '/status')
  assert.deepEqual([r.json.cache.autoRefresh, r.json.cache.intervalMin], [false, 10])
  r = await call(h.handler(), 'PUT', P + '/settings', { refreshIntervalMin: 1 })
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.cache.intervalMin, 5, '间隔下限 5 分钟')

  // 8. 改分支属于同步相关设置 → 缓存作废，下一次读取现算
  const before = (await call(h.handler(), 'POST', P + '/sync/check')).json
  await call(h.handler(), 'PUT', P + '/settings', { branch: 'work' })
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.ok(r.json.cachedAt >= before.cachedAt)
  assert.equal(r.json.branch, 'work')
  assert.equal(r.json.neverPushed, true, '切到尚未推送的分支后应现算')

  // 9. 已删除的备份与导出 / 导入备份 / 备份范围端点均返回 404，相关设置不再接受
  for (const [m, p] of [
    ['GET', P + '/files'],
    ['POST', P + '/snapshot'],
    ['GET', P + '/snapshots'],
    ['GET', P + '/snapshots/download?name=a.zip'],
    ['POST', P + '/snapshots/preview'],
    ['POST', P + '/snapshots/restore'],
    ['POST', P + '/snapshots/delete'],
    ['GET', P + '/export'],
    ['POST', P + '/import/preview'],
    ['POST', P + '/import/apply'],
  ]) {
    r = await call(h.handler(), m, p, m === 'POST' ? {} : undefined)
    assert.equal(r.status, 404, `${m} ${p} 应返回 404`)
  }
  r = await call(h.handler(), 'PUT', P + '/settings', { includeCredentials: true, extraIncludes: 'a', extraExcludes: 'b', snapshotKeep: 5 })
  assert.equal(r.json.nothing, true, '已删除的范围与快照设置不应写入')
})

test('更新提醒：默认关闭不提醒；仅本机改动不误报；远端新提交时刷新触发提醒并推送 SSE；忽略后同提交不再重复（手动刷新可再提醒）；拉取或关闭后清除', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-notify-home-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-notify-remote-'))
  const wt = mkdtempSync(join(tmpdir(), 'dmmc-notify-wt-'))
  delete process.env.DSH_HOME
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    for (const d of [home, bare, wt]) rmSync(d, { recursive: true, force: true })
  })

  put(home, 'settings.yaml', 'theme: dark\n')
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')

  const h = makeCtx(makeCreds())
  process.env.DSH_HOME = home
  plugin.apply(h.ctx, { config: {} })
  t.after(() => h.dispose())
  await call(h.handler(), 'PUT', P + '/settings', { mode: 'github', repoUrl: url, repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true })

  // 1. 默认不开启更新提醒
  let r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.settings.notifyRemoteUpdate, false, '更新提醒默认关闭')
  assert.equal(r.json.updateNotice, null)

  // 2. 推送基准版本 c1 → 仅修改本机文件 → 开启更新提醒后刷新也不应误报「远端有更新」
  r = await call(h.handler(), 'POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)
  await call(h.handler(), 'PUT', P + '/settings', { notifyRemoteUpdate: true })
  put(home, 'settings.yaml', 'theme: local-edit\n')
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.synced, false)
  assert.equal(r.json.remoteUpdated, false, '只有本机改动时不算远端更新')
  assert.equal(r.json.updateNotice, null)

  // 3. 远端推入新提交 c2
  git(['clone', '-q', '--branch', 'main', url, wt])
  put(wt, 'config/settings.yaml', 'theme: remote-v2\n')
  git(['add', '-A'], wt)
  git(['commit', '-q', '-m', 'remote update v2'], wt)
  const c2 = git(['rev-parse', 'HEAD'], wt)
  git(['push', '-q', 'origin', 'main'], wt)

  // 4. 挂一个 SSE 订阅连接（GET /events），收集事件
  const sseReq = new EventEmitter()
  sseReq.method = 'GET'
  sseReq.url = P + '/events'
  sseReq.headers = {}
  const sseEvents = []
  const sseRes = {
    status: 0,
    writeHead(s) { this.status = s },
    write(chunk) {
      const m = String(chunk).match(/event: (\S+)\ndata: (.+)\n/)
      if (m) sseEvents.push({ event: m[1], data: JSON.parse(m[2]) })
    },
    end() {},
  }
  await h.handler()(sseReq, sseRes)
  t.after(() => sseReq.emit('close'))
  assert.equal(sseRes.status, 200)
  assert.deepEqual(sseEvents.at(-1), { event: 'update-notice', data: { notice: null } })

  // 5. 关闭开关时刷新：能识别 remoteUpdated=true，但不产生提醒
  await call(h.handler(), 'PUT', P + '/settings', { notifyRemoteUpdate: false })
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.json.remoteUpdated, true)
  assert.equal(r.json.remoteHead, c2)
  assert.equal(r.json.updateNotice, null, '未勾选更新提醒时不提醒')

  // 6. 开启更新提醒并刷新：产生提醒并通过 SSE 推送，同时 /sync/check 与 /status 暴露远端最新版本时间与刷新时间
  await call(h.handler(), 'PUT', P + '/settings', { notifyRemoteUpdate: true })
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.json.remoteUpdated, true)
  assert.ok(r.json.remoteHeadAt && Number.isFinite(Date.parse(r.json.remoteHeadAt)), '/sync/check 应返回远端最新版本时间 remoteHeadAt')
  assert.ok(Number.isFinite(r.json.refreshedAt), '/sync/check 应返回远端查询刷新时间 refreshedAt')
  assert.equal(r.json.updateNotice && r.json.updateNotice.commit, c2)
  assert.equal(r.json.updateNotice.branch, 'main')
  assert.ok(r.json.updateNotice.total >= 1)
  assert.equal(sseEvents.at(-1).data.notice.commit, c2, 'SSE 应推送远端更新提醒')
  r = await call(h.handler(), 'GET', P + '/status')
  assert.equal(r.json.updateNotice && r.json.updateNotice.commit, c2)
  assert.ok(r.json.remoteLatestAt && Number.isFinite(Date.parse(r.json.remoteLatestAt)), '/status 应返回远端最新版本时间 remoteLatestAt')
  assert.ok(Number.isFinite(r.json.lastRefreshedAt), '/status 应返回上次从远端查询刷新的时间 lastRefreshedAt')

  // 7. 忽略该提交的提醒：清除待提醒并广播 null；自动刷新（非手动）不重复提醒，手动刷新 ?refresh=1 可重新提醒
  r = await call(h.handler(), 'POST', P + '/update-notice/dismiss', { repo: r.json.updateNotice.repo, branch: 'main', commit: c2 })
  assert.equal(r.status, 200)
  assert.equal(sseEvents.at(-1).data.notice, null)
  assert.equal((await call(h.handler(), 'GET', P + '/status')).json.updateNotice, null)
  // 模拟后台自动刷新（缓存失效后走非强制刷新）：同一 c2 已忽略过，不应再弹出
  await call(h.handler(), 'POST', P + '/repo/token/clear') // 仅清缓存不改分支/忽略记录
  r = await call(h.handler(), 'POST', P + '/sync/check')
  assert.equal(r.json.remoteUpdated, true)
  assert.equal(r.json.updateNotice, null, '已忽略的同一远端提交在非手动刷新时不再重复弹出')
  // 手动点 ⟳（?refresh=1）则重新提醒
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.json.updateNotice && r.json.updateNotice.commit, c2, '手动刷新时重新提醒')

  // 8. 恢复（pull）后本机与远端一致 → 提醒自动清除，再刷新不再提醒
  r = await call(h.handler(), 'POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.equal((await call(h.handler(), 'GET', P + '/status')).json.updateNotice, null)
  r = await call(h.handler(), 'POST', P + '/sync/check?refresh=1')
  assert.equal(r.json.synced, true)
  assert.equal(r.json.remoteUpdated, false)
  assert.equal(r.json.updateNotice, null)
})
