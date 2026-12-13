/**
 * 分支端到端集成测试：用本地裸仓库充当远端（file://，免鉴权），
 * 通过插件的 HTTP 处理器走完整链路：
 *   配置 GitHub 模式 → 推送（config/ 布局）→ 同步检查 → 新建分支（直接创建真实 Git 分支，无 release/ 前缀）
 *   → 本地改动后切换被 409 拦截 → 放弃后切换并回写（含安全快照）→ 预览 → 基于其它分支新建
 *   → 远端任意分支（如 dev、release/empty）直接可见可切 → 目标无配置时保持本地
 *   → 第二台设备切到同一分支拿到同一份配置 → 旧 backup/ 布局在推送时被清理 → 旧版 scenario 设置兼容迁移。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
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

function makeCreds(payload) {
  const store = new Map()
  // 键必须是宿主规范的 "<scope>/<id>"（见 src/index.js credentialKey）
  store.set(plugin.__internals.credentialKey('github-token'), { kind: 'grant', payload: payload || { accessToken: 'fake', scope: 'repo', user: { login: 'octocat', name: 'Octocat', avatar: '' }, obtainedAt: Date.now() } })
  // 与 dsh-credentials-local 的契约一致：进程内串行；mutate 返回 undefined = 不改并返回当前记录
  let chain = Promise.resolve()
  return {
    store,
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

/** 在指定 DSH_HOME 下执行 fn（含其返回的 Promise 的整个生命周期——files.snapshotsDir() 等在请求时才读环境）。 */
async function withHome(home, fn) {
  const prev = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try { return await fn() } finally {
    if (prev === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prev
  }
}

/** 在指定 DSH_HOME 下启动一个插件实例（= 一台设备）。 */
function device(home, url) {
  const h = makeCtx(makeCreds())
  withHome(home, () => { plugin.apply(h.ctx, { config: {} }); return null })
  const api = (m, p, b) => withHome(home, () => call(h.handler(), m, p, b))
  return { home, h, api, async configure() {
    const r = await api('PUT', '/dsh-mm-config/api/settings', { mode: 'github', repoUrl: url, repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true })
    assert.equal(r.status, 200, r.text)
  } }
}

test('旧版 scenario 设置兼容迁移：未显式保存 branch 时迁为 release/<scenario>，已有 branch 则保留', () => {
  const parse = plugin.__internals.parseSettingsFile
  assert.deepEqual(parse(JSON.stringify({ version: 1, config: { mode: 'github', scenario: 'work' } })), { mode: 'github', branch: 'release/work' })
  assert.deepEqual(parse(JSON.stringify({ version: 1, config: { mode: 'github', scenario: 'main' } })), { mode: 'github' })
  assert.deepEqual(parse(JSON.stringify({ version: 1, config: { mode: 'github', scenario: 'work', branch: 'dev' } })), { mode: 'github', branch: 'dev' })
})

test('分支流：直接操作真实 Git 分支、闸门、多设备共享、旧布局清理', async (t) => {
  const prevHome = process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-home-'))
  const home2 = mkdtempSync(join(tmpdir(), 'dmmc-home2-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-remote-'))
  delete process.env.DSH_HOME
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    for (const d of [home, home2, bare]) rmSync(d, { recursive: true, force: true })
  })

  put(home, 'settings.yaml', 'theme: dark\n')
  put(home, 'profiles/web/cordis.yml', 'x: 1\n')
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')

  const A = device(home, url)
  t.after(() => A.h.dispose())
  await A.configure()
  // 凭据只能通过宿主规范的键读写（与 dsh-credentials 的 KEY_SEGMENT_PATTERN 一致）
  const KEY_SEGMENT = /^[a-z][a-z0-9-]*$/
  for (const k of [plugin.__internals.credentialKey('github-token'), plugin.__internals.credentialKey('git-token')]) {
    const [scope, id] = k.split('/')
    assert.equal(k.split('/').length, 2)
    assert.ok(KEY_SEGMENT.test(scope) && KEY_SEGMENT.test(id), `凭据键 ${k} 须为 <scope>/<id> 且两段小写连字符`)
    assert.equal(scope, 'dsh-mm-config', 'scope 应为本插件注册名')
  }
  assert.throws(() => plugin.__internals.credentialKey('Bad:Key'), /凭据键段非法/)
  assert.throws(() => plugin.__internals.credentialKey(''), /凭据键段非法/)
  let r = await A.api('GET', '/dsh-mm-config/api/status')
  assert.equal(r.json.github.authorized, true)
  assert.equal(r.json.branch, 'main')

  // 1. 未推送前：检查 → neverPushed
  r = await A.api('POST', '/dsh-mm-config/api/sync/check')
  assert.equal(r.json.neverPushed, true)
  assert.equal(r.json.synced, false)
  assert.deepEqual(r.json.added.sort(), ['profiles/web/cordis.yml', 'settings.yaml'])

  // 2. 推送 → 远端 main 的 config/ 下就是配置本身（无 backup/<实例>/ 层级）
  r = await A.api('POST', '/dsh-mm-config/api/sync/push')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.pushed, true)
  assert.equal(r.json.fileCount, 2)
  const mirror = join(home, 'dsh-mm-config', 'repo')
  assert.ok(existsSync(join(mirror, 'config', 'settings.yaml')), 'config/settings.yaml')
  assert.ok(!existsSync(join(mirror, 'backup')), '不应再有 backup/ 目录')
  const manifest = JSON.parse(readFileSync(join(mirror, 'config', 'manifest.json'), 'utf8'))
  assert.equal(manifest.kind, 'repo')
  assert.equal(manifest.branch, 'main')
  assert.equal(manifest.files.length, 2)
  let heads = execFileSync('git', ['ls-remote', '--heads', url]).toString()
  assert.match(heads, /refs\/heads\/main$/m)
  r = await A.api('POST', '/dsh-mm-config/api/sync/check')
  assert.equal(r.json.synced, true, '推送后应已同步')
  // 再推一次：内容相同 → noChanges
  r = await A.api('POST', '/dsh-mm-config/api/sync/push')
  assert.equal(r.json.noChanges, true, '无变化不应产生提交')

  // 3. 分支列表：仅 main（当前）
  r = await A.api('POST', '/dsh-mm-config/api/branch/list')
  assert.deepEqual(r.json.branches.map((b) => [b.name, b.current, b.hasRemote]), [['main', true, true]])

  // 4. 新建分支 work（基于当前）→ 直接创建真实分支 work（不加 release/ 前缀），本地文件不变
  r = await A.api('POST', '/dsh-mm-config/api/branch/create', { name: 'work' })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.pushed, true)
  assert.equal(r.json.branch, 'work')
  assert.equal(r.json.applied, null, '基于当前分支新建不回写')
  assert.equal(readFileSync(join(home, 'settings.yaml'), 'utf8'), 'theme: dark\n')
  heads = execFileSync('git', ['ls-remote', '--heads', url]).toString()
  assert.match(heads, /refs\/heads\/work$/m, '远端分支应直接是 work，而非 release/work')
  r = await A.api('GET', '/dsh-mm-config/api/status')
  assert.equal(r.json.settings.branch, 'work')
  assert.equal(r.json.branch, 'work')
  r = await A.api('POST', '/dsh-mm-config/api/branch/list')
  assert.deepEqual(r.json.branches.map((b) => [b.name, b.hasRemote]), [['main', true], ['work', true]], '推送后远端存在性应刷新')

  // 5. 名称校验
  assert.equal((await A.api('POST', '/dsh-mm-config/api/branch/create', { name: 'main' })).status, 400, '已存在')
  assert.equal((await A.api('POST', '/dsh-mm-config/api/branch/create', { name: 'work' })).status, 400, '已存在')
  assert.equal((await A.api('POST', '/dsh-mm-config/api/branch/create', { name: 'bad name' })).status, 400)

  // 6. 本地改动 → 切换到 main 被 409 拦截（带同步详情）
  put(home, 'settings.yaml', 'theme: light\n')
  r = await A.api('POST', '/dsh-mm-config/api/branch/switch', { branch: 'main' })
  assert.equal(r.status, 409, r.text)
  assert.equal(r.json.code, 'UNSYNCED')
  assert.deepEqual(r.json.sync.changed, ['settings.yaml'])
  r = await A.api('GET', '/dsh-mm-config/api/status')
  assert.equal(r.json.settings.branch, 'work', '被拦截时不应切换')

  // 7. 预览：未同步状态 + 目标配置计划
  r = await A.api('POST', '/dsh-mm-config/api/branch/preview', { branch: 'main' })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.unsynced.synced, false)
  assert.equal(r.json.hasTarget, true)
  assert.equal(r.json.hasBackup, true)
  assert.equal(r.json.plan.length, 2)

  // 8. 放弃本地更改 → 切换成功并用 main 的配置回写（含安全快照）
  r = await A.api('POST', '/dsh-mm-config/api/branch/switch', { branch: 'main', discardLocal: true })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.branch, 'main')
  assert.deepEqual(r.json.applied.written, ['settings.yaml'])
  assert.match(r.json.applied.safetySnapshot, /pre-switch/)
  assert.equal(readFileSync(join(home, 'settings.yaml'), 'utf8'), 'theme: dark\n')
  assert.ok(existsSync(join(home, 'dsh-mm-config', 'snapshots', r.json.applied.safetySnapshot)))

  // 9. 基于其它分支新建（也支持多段分支名 release/home）：基于 work（内容相同 → 无回写文件）
  r = await A.api('POST', '/dsh-mm-config/api/branch/create', { name: 'release/home', from: 'work' })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.branch, 'release/home')
  assert.equal(r.json.pushed, true)
  assert.deepEqual(r.json.applied.written, [])

  // 10. 远端任意分支（如 dev，且没有任何配置）：列表直接可见、预览 hasBackup=false、切换后本地保持不变
  const wt = mkdtempSync(join(tmpdir(), 'dmmc-wt-'))
  git(['clone', '-q', url, wt])
  git(['checkout', '-q', '-b', 'dev'], wt)
  git(['rm', '-rq', 'config'], wt)
  git(['commit', '-q', '-m', 'empty branch'], wt)
  git(['push', '-q', 'origin', 'dev'], wt)
  rmSync(wt, { recursive: true, force: true })
  r = await A.api('POST', '/dsh-mm-config/api/branch/list?refresh=1')
  assert.ok(r.json.branches.some((b) => b.name === 'dev' && b.hasRemote), '任意名称的远端分支（dev）都应直接可见')
  put(home, 'settings.yaml', 'theme: light\n')
  r = await A.api('POST', '/dsh-mm-config/api/branch/preview', { branch: 'dev' })
  assert.equal(r.json.hasTarget, true)
  assert.equal(r.json.hasBackup, false)
  assert.equal(r.json.plan, null)
  r = await A.api('POST', '/dsh-mm-config/api/branch/switch', { branch: 'dev', discardLocal: true })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.applied, null)
  assert.equal(readFileSync(join(home, 'settings.yaml'), 'utf8'), 'theme: light\n', '目标分支无配置时本地保持不变')

  // 11. 在空分支上推送会创建 config/；切回 main 应回写 dark；恢复接口也应可用
  r = await A.api('POST', '/dsh-mm-config/api/sync/push')
  assert.equal(r.json.pushed, true)
  r = await A.api('POST', '/dsh-mm-config/api/branch/switch', { branch: 'main' })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.applied.written.length, 1)
  assert.equal(readFileSync(join(home, 'settings.yaml'), 'utf8'), 'theme: dark\n')
  // 恢复：本地改成 light → 预览 → 恢复 → 回到 dark
  put(home, 'settings.yaml', 'theme: light\n')
  r = await A.api('GET', '/dsh-mm-config/api/sync/preview')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.total, 2)
  assert.deepEqual(r.json.plan.map((p) => p.action).sort(), ['overwrite', 'same'])
  r = await A.api('POST', '/dsh-mm-config/api/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.written.length, 1)
  assert.equal(readFileSync(join(home, 'settings.yaml'), 'utf8'), 'theme: dark\n')

  // 12. 第二台设备：本地是另一套配置；检查 → 未同步（云端多出/不同）；恢复 → 拿到与设备 A 相同的配置
  put(home2, 'settings.yaml', 'theme: blue\n')
  const B = device(home2, url)
  t.after(() => B.h.dispose())
  await B.configure()
  r = await B.api('POST', '/dsh-mm-config/api/sync/check')
  assert.equal(r.json.synced, false)
  assert.ok(r.json.changed.includes('settings.yaml'))
  assert.deepEqual(r.json.removed, ['profiles/web/cordis.yml'], '云端有而本机没有的文件')
  r = await B.api('POST', '/dsh-mm-config/api/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.written.length, 2)
  assert.equal(readFileSync(join(home2, 'settings.yaml'), 'utf8'), 'theme: dark\n')
  assert.equal(readFileSync(join(home2, 'profiles/web/cordis.yml'), 'utf8'), 'x: 1\n')
  r = await B.api('POST', '/dsh-mm-config/api/sync/check')
  assert.equal(r.json.synced, true, '多设备共享同一分支：恢复后应一致')
  // 设备 B 原样的推送 → 无变化
  r = await B.api('POST', '/dsh-mm-config/api/sync/push')
  assert.equal(r.json.noChanges, true, '相同内容跨设备推送不应产生提交')

  // 13. 旧布局清理：远端 main 上人为放入 backup/old/… ，推送后被删除
  const wt2 = mkdtempSync(join(tmpdir(), 'dmmc-wt2-'))
  git(['clone', '-q', '--branch', 'main', url, wt2])
  put(wt2, 'backup/old-instance/files/settings.yaml', 'legacy\n')
  put(wt2, 'backup/old-instance/manifest.json', '{}\n')
  git(['add', '-A'], wt2)
  git(['commit', '-q', '-m', 'legacy layout'], wt2)
  git(['push', '-q', 'origin', 'main'], wt2)
  rmSync(wt2, { recursive: true, force: true })
  r = await A.api('POST', '/dsh-mm-config/api/sync/push')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.pushed, true, '删除旧布局应产生一次提交')
  assert.equal(existsSync(join(mirror, 'backup')), false)
  const check = mkdtempSync(join(tmpdir(), 'dmmc-chk-'))
  git(['clone', '-q', '--branch', 'main', url, check])
  assert.equal(existsSync(join(check, 'backup')), false, '远端 main 不应再有 backup/')
  assert.ok(existsSync(join(check, 'config', 'settings.yaml')))
  rmSync(check, { recursive: true, force: true })
}, { timeout: 120000 })
