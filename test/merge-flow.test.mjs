/**
 * 智能合并 + 同步版本标签（端到端）：本地裸仓库充当远端（file://），两台设备各自一份 DSH_HOME，
 * 通过插件的 HTTP 处理器与工具定义走完整链路：
 *   推送 → 打同步标签并记录版本 → 另一台设备恢复 / 改动 / 推送 → 第一台发起智能合并
 *   → 宿主建会话（无工作区、创造模式、cwd = 合并工作区）+ 首条消息带两份配置的路径
 *   → apply（仅合并会话可用；git 提交不推送）→ sync（推送 + 标签 + 回写本机）
 *   → 无需合并的两种情况被拦下 → 云端在合并期间变化被拦下 → 绑定重启后仍在 → 标签撞名换后缀。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const plugin = require('../src/index.js')
const G = require('../src/git.js')

const P = '/dsh-mm-config/api'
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

/** 假的宿主服务：tools 记录注册的工具定义；sessionController 记录建会话 / 改名 / 发消息的调用。without：故意缺席的服务。 */
function makeCtx(creds, opts = {}) {
  const disposers = []
  let handler = null
  let route = null
  const without = new Set(opts.without || [])
  const warns = []
  const tools = opts.legacyTools
    ? {
        registered: [],
        register(def, options) { const rec = { def, options }; this.registered.push(rec); return () => { rec.disposed = true } },
      }
    : {
        included: [],
        registered: [],
        include(reg) {
          const rec = { reg, disposed: false }
          this.included.push(rec)
          return () => { rec.disposed = true }
        },
        register(def, options) { const rec = { def, options }; this.registered.push(rec); return () => { rec.disposed = true } },
        get(name, scope) {
          for (const rec of this.included) {
            if (rec.disposed) continue
            const found = rec.reg.get(name, scope)
            if (found) return found
          }
          return undefined
        },
        getAll(scope) {
          return this.included.filter((r) => !r.disposed).flatMap((r) => r.reg.getAll(scope))
        },
      }
  const session = {
    calls: [],
    create: async (req) => { session.calls.push(['create', req]); return { sessionId: opts.sessionId || 'session-merge-1', agentPreset: req.agentPreset } },
    rename: async (req) => { session.calls.push(['rename', req]); return { title: req.title, seq: 1 } },
    prompt: async (req, signal) => { signal.throwIfAborted(); session.calls.push(['prompt', req]); return { accepted: true } },
  }
  const ctx = {
    logger: { info() {}, warn(m) { warns.push(String(m)) }, error() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    get: (n) => (n === 'credentials' ? creds : n === 'tools' && !without.has('tools') ? tools : n === 'sessionController' && !without.has('sessionController') ? session : n === 'hmr' ? opts.hmr : undefined),
    webServer: { register: (o) => { route = o; handler = o.handler; return () => {} } },
    settings: { describe: () => [], update: async () => {}, mutate: async () => {}, documentPath: null },
    connection: opts.connection || { admit: () => ({ rejection: 401 }) },
  }
  return { ctx, tools, session, warns, route: () => route, handler: () => handler, dispose: () => { for (const d of disposers) d() } }
}

const OWNER_PEER = { principal: { kind: 'owner' } }
const NO_PEER = Symbol('no-peer')

async function call(handler, method, path, body, peer = OWNER_PEER) {
  const req = new EventEmitter()
  req.method = method
  req.url = path
  req.headers = {}
  const res = { status: 0, headers: {}, chunks: [], writeHead(s, h) { this.status = s; this.headers = h || {} }, end(buf) { if (buf) this.chunks.push(Buffer.from(buf)) } }
  const p = handler(req, res, peer === NO_PEER ? undefined : peer)
  await new Promise((r) => setImmediate(r))
  if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
  req.emit('end')
  await p
  const text = Buffer.concat(res.chunks).toString('utf8')
  let json = null
  try { json = JSON.parse(text) } catch { /* non-json */ }
  return { status: res.status, headers: res.headers, json, text }
}

async function withHome(home, fn) {
  const prev = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try { return await fn() } finally {
    if (prev === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prev
  }
}

/** 在指定 DSH_HOME 下启动一个插件实例（= 一台设备）。 */
function device(home, url, opts = {}) {
  const h = makeCtx(makeCreds(), opts)
  withHome(home, () => { plugin.apply(h.ctx, { config: {} }); return null })
  const api = (m, p, b) => withHome(home, () => call(h.handler(), m, p, b))
  const tool = (name) => {
    if (typeof h.tools.get === 'function') {
      const def = h.tools.get(name)
      assert.ok(def, `工具 ${name} 应已通过 include 注册`)
      return {
        def,
        visibleIn: (sessionId) => {
          const scope = sessionId === undefined ? {} : { id: sessionId }
          return h.tools.get(name, scope) === def && h.tools.getAll(scope).some((d) => d.name === name)
        },
        run: (args, sessionId = 'session-merge-1') => withHome(home, () => def.execute(args || {}, { agent: { id: sessionId } })),
      }
    }
    const rec = h.tools.registered.find((r) => r.def.name === name)
    assert.ok(rec, `工具 ${name} 应已注册`)
    return {
      def: rec.def,
      visibleIn: (sessionId) => rec.options.when({ agent: { id: sessionId } }),
      run: (args, sessionId = 'session-merge-1') => withHome(home, () => rec.def.execute(args || {}, { agent: { id: sessionId } })),
    }
  }
  return { home, h, api, tool, async configure() {
    const r = await api('PUT', P + '/settings', { mode: 'github', repoUrl: url, repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true })
    assert.equal(r.status, 200, r.text)
  } }
}

const remoteTags = (url) => G.remoteTags({ binary: 'git', url, branch: 'main' })
const headOf = (url) => execFileSync('git', ['ls-remote', url, 'refs/heads/main']).toString().split(/\s+/)[0]
const read = (home, rel) => readFileSync(join(home, ...rel.split('/')), 'utf8')

test('智能合并 + 同步标签：标签记录、三方合并会话、仅此对话生效的工具、回写本机', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const homeA = mkdtempSync(join(tmpdir(), 'dmmc-merge-a-'))
  const homeB = mkdtempSync(join(tmpdir(), 'dmmc-merge-b-'))
  const homeC = mkdtempSync(join(tmpdir(), 'dmmc-merge-c-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-merge-remote-'))
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    for (const d of [homeA, homeB, homeC, bare]) rmSync(d, { recursive: true, force: true })
  })
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')

  put(homeA, 'settings.yaml', 'theme: dark\n')
  put(homeA, 'profiles/web/cordis.yml', 'x: 1\n')
  const A = device(homeA, url)
  t.after(() => A.h.dispose())
  await A.configure()

  // 1. 推送 → 这个提交被打上同步标签并推到远端；/status 记下「本机对应的云端版本」
  let r = await A.api('POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)
  const tag1 = r.json.tag
  assert.match(tag1, /^dsh-mm-config\/main\/v\d{8}-\d{6}$/, '标签名：命名空间 + v + UTC 时间戳')
  let tags = await remoteTags(url)
  assert.deepEqual(tags, [{ name: tag1, commit: headOf(url) }], '远端有且只有一个同步标签，指向刚推送的提交')
  r = await A.api('GET', P + '/status')
  assert.equal(r.json.lastSync.tag, tag1)
  assert.equal(r.json.lastSync.commit, headOf(url))
  assert.equal(r.json.lastSync.kind, 'push')
  assert.equal(r.json.lastSync.branch, 'main')
  assert.ok(r.json.lastSync.versionAt && Number.isFinite(Date.parse(r.json.lastSync.versionAt)), 'lastSync 应记录该版本的提交时间 versionAt')
  assert.equal(r.json.merge.supported, true, '有 tools 与 sessionController 服务时智能合并可用')

  // 内容没变再推一次：HEAD 还是那个提交，标签复用，不会多出一个
  r = await A.api('POST', P + '/sync/push')
  assert.equal(r.json.noChanges, true)
  assert.equal(r.json.tag, tag1)
  assert.equal((await remoteTags(url)).length, 1)

  // 2. 设备 B 恢复 → 本机 == 云端 HEAD，记下同一个标签
  put(homeB, 'settings.yaml', 'theme: green\n')
  const B = device(homeB, url, { sessionId: 'session-b' })
  t.after(() => B.h.dispose())
  await B.configure()
  r = await B.api('POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.tag, tag1, '恢复到的就是那个已打标签的提交')
  r = await B.api('GET', P + '/status')
  assert.equal(r.json.lastSync.tag, tag1)
  assert.equal(r.json.lastSync.kind, 'pull')

  // 3. 两侧各自改动：B 改 settings.yaml 并新增 skill → 推送（新标签）；A 改 settings.yaml 并新增 patch
  put(homeB, 'settings.yaml', 'theme: blue\n')
  put(homeB, 'skills/demo/SKILL.md', '# demo\n')
  r = await B.api('POST', P + '/sync/push')
  const tag2 = r.json.tag
  assert.notEqual(tag2, tag1)
  assert.equal((await remoteTags(url)).length, 2)
  put(homeA, 'settings.yaml', 'theme: light\n')
  put(homeA, 'profiles/web/cordis.patch.yml', '- id: extra\n')

  // 4. 发起智能合并：建会话（无工作区 + 创造模式 + cwd = 合并工作区）+ 首条消息带两份配置的路径
  r = await A.api('POST', P + '/merge/begin', { title: '合并 · main' })
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.sessionId, 'session-merge-1')
  assert.equal(r.json.branch, 'main')
  const remoteHead = headOf(url)
  const dirs = r.json.dirs
  assert.equal(r.json.base.commit, (await remoteTags(url)).find((x) => x.name === tag1).commit, '三方合并基准 = 本机上次同步到的版本')
  assert.equal(r.json.base.tag, tag1)
  const callOf = (k) => A.h.session.calls.find((c) => c[0] === k)[1]
  assert.deepEqual(Object.keys(callOf('create')).sort(), ['agentPreset', 'cwd'], '不传 workspaceId = 无工作区会话')
  assert.equal(callOf('create').agentPreset, 'cordis', '创造模式')
  assert.equal(callOf('create').cwd, dirs.root, 'cwd = 合并工作区')
  assert.equal(callOf('rename').title, '合并 · main')
  assert.ok(A.h.session.calls.findIndex((c) => c[0] === 'create') < A.h.session.calls.findIndex((c) => c[0] === 'prompt'), '先建会话再发消息')
  const promptReq = callOf('prompt')
  assert.equal(promptReq.sessionId, 'session-merge-1')
  assert.equal(promptReq.mode, 'queue')
  assert.match(promptReq.requestId, /^dsh-mm-config-merge-/)
  const prompt = promptReq.content[0].text
  assert.equal(promptReq.content[0].type, 'text')
  for (const must of [dirs.local, dirs.remote, dirs.merged, dirs.base, tag1, tag2, '分支 main', 'dsh_mm_config_merge_apply', 'dsh_mm_config_merge_sync']) {
    assert.ok(prompt.includes(must), `首条消息应包含 ${must}\n----\n${prompt}\n----\nremoteHead=${remoteHead} tags=${JSON.stringify(await remoteTags(url))} base=${JSON.stringify(r.json.base)} warns=${JSON.stringify(A.h.warns)}`)
  }
  assert.ok(prompt.includes('三方合并'), '有基准时按三方合并说明')

  // 合并工作区：本机副本 / 云端副本 / 基准（上次同步的版本）/ 空的 merged
  assert.equal(read(dirs.local, 'settings.yaml'), 'theme: light\n')
  assert.equal(read(dirs.local, 'profiles/web/cordis.patch.yml'), '- id: extra\n')
  assert.equal(read(dirs.remote, 'settings.yaml'), 'theme: blue\n')
  assert.equal(read(dirs.remote, 'skills/demo/SKILL.md'), '# demo\n')
  assert.equal(read(dirs.base, 'settings.yaml'), 'theme: dark\n', '基准是本机上次同步（标签 ' + tag1 + '）时的内容')
  assert.equal(r.json.base.count, 2, '基准只含配置文件：云端仓库的 config/manifest.json 不算')
  assert.equal(existsSync(join(dirs.base, 'manifest.json')), false)
  assert.deepEqual(readdirSync(dirs.merged), [], 'merged/ 是空的')
  assert.equal(existsSync(join(dirs.root, '.export.index')), false, '导出基准用的临时索引已删除')

  // 5. 工具仅此对话生效：别的会话看不到；执行时再校验一次
  const apply = A.tool('dsh_mm_config_merge_apply')
  const sync = A.tool('dsh_mm_config_merge_sync')
  assert.equal(apply.visibleIn('session-merge-1'), true)
  assert.equal(sync.visibleIn('session-merge-1'), true)
  assert.equal(apply.visibleIn('session-other'), false, '别的会话里这两个工具不存在')
  assert.equal(sync.visibleIn('session-other'), false)
  assert.equal(sync.visibleIn(undefined), false)
  await assert.rejects(() => apply.run({}, 'session-other'), /只在智能合并会话里可用/)
  await assert.rejects(() => sync.run({}, 'session-other'), /只在智能合并会话里可用/)
  // 输出 schema：宿主只认它支持的 JSON Schema 子集，且返回值每个键都要声明
  for (const name of ['dsh_mm_config_merge_apply', 'dsh_mm_config_merge_sync']) {
    const def = A.tool(name).def
    assert.equal(def.host, 'independent')
    assert.equal(typeof def.output.render, 'function')
    assert.deepEqual(Object.keys(def.output.schema.properties).sort(), [...def.output.schema.required].sort(), `${name}：声明的键都必填`)
    assert.equal(def.output.schema.additionalProperties, false)
  }

  // merged/ 为空就 apply → 明确报错
  await assert.rejects(() => apply.run({}), /merged\/ 目录还是空的/)

  // 6. 助手把合并结果写进 merged/ → apply = git 提交（不推送）
  put(dirs.merged, 'settings.yaml', 'theme: light\naccent: blue\n')
  put(dirs.merged, 'profiles/web/cordis.yml', 'x: 1\n')
  put(dirs.merged, 'profiles/web/cordis.patch.yml', '- id: extra\n')
  put(dirs.merged, 'skills/demo/SKILL.md', '# demo\n')
  const remoteBefore = headOf(url)
  const applied = await apply.run({ note: '两侧主题都保留' })
  assert.deepEqual(Object.keys(applied).sort(), ['branch', 'commit', 'committed', 'fileCount', 'noChanges', 'ok'])
  assert.equal(applied.ok, true)
  assert.equal(applied.committed, true)
  assert.equal(applied.fileCount, 4)
  assert.equal(applied.branch, 'main')
  assert.equal(headOf(url), remoteBefore, 'apply 只提交不推送：远端没变')
  assert.equal((await remoteTags(url)).length, 2, 'apply 不打标签')
  const mirror = join(homeA, 'dsh-mm-config', 'repo')
  assert.equal(git(['rev-list', '--count', `origin/main..HEAD`], mirror), '1', '镜像里领先远端一个提交')
  assert.match(git(['log', '-1', '--format=%s'], mirror), /smart merge — 两侧主题都保留/, '提交说明带助手的备注')
  const committed = git(['rev-parse', 'HEAD'], mirror)
  assert.equal(applied.commit, git(['rev-parse', '--short', 'HEAD'], mirror))
  // 同样的 merged/ + 同样的说明再 apply 一次：镜像先被对齐回远端，提交被重建——但重建出来的是同一个提交
  const again = await apply.run({ note: '两侧主题都保留' })
  assert.equal(again.committed, true)
  assert.equal(again.commit, applied.commit, 'apply 是确定性的：内容 / 说明 / 时间都相同 → 同一个提交')

  // 7. sync = 推送 + 打同步标签 + 回写本机（写前安全快照）
  const synced = await sync.run({})
  assert.deepEqual(Object.keys(synced).sort(), ['appliedFiles', 'applyError', 'branch', 'commit', 'fileCount', 'ok', 'pushed', 'safetySnapshot', 'tag'])
  assert.equal(synced.pushed, true)
  assert.equal(synced.applyError, '')
  assert.equal(synced.commit, committed)
  assert.equal(synced.fileCount, 4)
  assert.match(synced.tag, /^dsh-mm-config\/main\/v\d{8}-\d{6}(-\d)?$/)
  assert.match(synced.safetySnapshot, /pre-merge/)
  tags = await remoteTags(url)
  assert.equal(tags.length, 3)
  assert.deepEqual(tags.map((x) => x.name).sort(), [tag1, tag2, synced.tag].sort(), '同步标签：版本 1 / 2 / 合并')
  assert.equal(headOf(url), committed, '合并提交已推送')
  assert.equal(tags.find((x) => x.name === synced.tag).commit, committed, '新标签打在合并提交上')
  assert.equal(read(homeA, 'settings.yaml'), 'theme: light\naccent: blue\n', '本机配置更新为合并结果')
  assert.equal(read(homeA, 'skills/demo/SKILL.md'), '# demo\n', '云端新增的文件来到了本机')
  assert.ok(existsSync(join(homeA, 'dsh-mm-config', 'snapshots', synced.safetySnapshot)), '写回本机前的安全快照')
  r = await A.api('GET', P + '/status')
  assert.equal(r.json.lastSync.tag, synced.tag)
  assert.equal(r.json.lastSync.kind, 'merge')
  assert.equal(r.json.merge.sessions, 1)
  r = await A.api('POST', P + '/sync/check')
  assert.equal(r.json.synced, true, '合并 + 同步后两侧一致')
  assert.equal((await A.api('POST', P + '/sync/push')).json.noChanges, true, '此时再推送也没有变化')

  // 8. 无需合并的两种情况：直接告诉用户该点哪个按钮
  r = await A.api('POST', P + '/merge/begin')
  assert.equal(r.status, 409, r.text)
  assert.equal(r.json.code, 'MERGE_NOT_NEEDED')
  assert.equal(r.json.reason, 'remote-unchanged', '刚同步过：云端没有新改动')
  assert.match(r.json.error, /「推送」/)
  put(homeA, 'settings.yaml', 'theme: light\naccent: blue\nfont: big\n')
  r = await A.api('POST', P + '/merge/begin')
  assert.equal(r.status, 409, r.text)
  assert.equal(r.json.reason, 'remote-unchanged', '只有本机改了：合并结果就是本机')
  r = await A.api('POST', P + '/sync/push')
  const tag4 = r.json.tag
  // 设备 B 恢复到最新 → 本机没改；A 再推一次新的 → B 发起合并被拦下：直接恢复即可
  r = await B.api('POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.tag, tag4)
  put(homeA, 'settings.yaml', 'theme: light\naccent: blue\nfont: big\nsize: 14\n')
  await A.api('POST', P + '/sync/push')
  r = await B.api('POST', P + '/merge/begin')
  assert.equal(r.status, 409, r.text)
  assert.equal(r.json.reason, 'local-unchanged', '只有云端改了：合并结果就是云端')
  assert.match(r.json.error, /「恢复」/)

  // 9. 没有基准（从没同步过的本机配置）：两方合并
  put(homeC, 'settings.yaml', 'theme: gold\n')
  put(homeC, 'profiles/other/cordis.yml', 'y: 2\n')
  const C = device(homeC, url, { sessionId: 'session-c' })
  t.after(() => C.h.dispose())
  await C.configure()
  r = await C.api('POST', P + '/merge/begin')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.sessionId, 'session-c')
  assert.equal(r.json.base, null, '没有同步记录 → 没有基准')
  assert.equal(existsSync(r.json.dirs.base), false)
  const promptC = C.h.session.calls.find((c) => c[0] === 'prompt')[1].content[0].text
  assert.ok(promptC.includes('两方合并') && promptC.includes('没有可用的共同基准'))
  assert.ok(promptC.includes(r.json.dirs.local) && promptC.includes(r.json.dirs.remote))
  // 别的设备（另一个插件实例）的合并会话互不相认
  assert.equal(C.tool('dsh_mm_config_merge_apply').visibleIn('session-merge-1'), false)

  // 10. 合并期间云端有了新改动 → apply / sync 都拒绝（合并依据已过时），重新发起才行
  put(homeC, 'settings.yaml', 'theme: gold\naccent: teal\n')
  r = await C.api('POST', P + '/merge/begin')
  assert.equal(r.status, 200, r.text)
  const dirsC = r.json.dirs
  put(dirsC.merged, 'settings.yaml', 'theme: gold\naccent: teal\nfont: big\nsize: 14\n')
  put(dirsC.merged, 'profiles/other/cordis.yml', 'y: 2\n')
  put(dirsC.merged, 'profiles/web/cordis.yml', 'x: 1\n')
  put(dirsC.merged, 'profiles/web/cordis.patch.yml', '- id: extra\n')
  put(dirsC.merged, 'skills/demo/SKILL.md', '# demo\n')
  const headBefore = headOf(url)
  const wt = mkdtempSync(join(tmpdir(), 'dmmc-merge-wt-'))
  git(['clone', '-q', url, wt])
  put(wt, 'config/settings.yaml', 'theme: light\naccent: blue\nfont: big\nsize: 15\n')
  git(['add', '-A'], wt)
  git(['commit', '-q', '-m', 'elsewhere'], wt)
  git(['push', '-q', 'origin', 'main'], wt)
  rmSync(wt, { recursive: true, force: true })
  assert.notEqual(headOf(url), headBefore)
  await assert.rejects(() => C.tool('dsh_mm_config_merge_apply').run({}, 'session-c'), /合并期间有了新的改动/)
  await assert.rejects(() => C.tool('dsh_mm_config_merge_sync').run({}, 'session-c'), /合并期间有了新的改动/)
  // 重新发起就能提交（C 没有同步记录，仍是两方合并）
  r = await C.api('POST', P + '/merge/begin')
  assert.equal(r.status, 200, r.text)
  const mergedNow = join(r.json.dirs.merged)
  put(mergedNow, 'settings.yaml', 'theme: gold\naccent: teal\nfont: big\nsize: 15\n')
  put(mergedNow, 'profiles/other/cordis.yml', 'y: 2\n')
  put(mergedNow, 'profiles/web/cordis.yml', 'x: 1\n')
  put(mergedNow, 'profiles/web/cordis.patch.yml', '- id: extra\n')
  put(mergedNow, 'skills/demo/SKILL.md', '# demo\n')
  const okApply = await C.tool('dsh_mm_config_merge_apply').run({}, 'session-c')
  assert.equal(okApply.committed, true)
  // 11. 绑定重启后仍在：同一个合并会话继续可用；合并目录不会被启动清理删掉
  C.h.dispose()
  const C2 = device(homeC, url, { sessionId: 'unused' })
  t.after(() => C2.h.dispose())
  assert.equal(C2.tool('dsh_mm_config_merge_sync').visibleIn('session-c'), true, '重启后（新插件实例）仍认这个合并会话')
  assert.equal(C2.tool('dsh_mm_config_merge_sync').visibleIn('session-merge-1'), false)
  const okSync = await C2.tool('dsh_mm_config_merge_sync').run({}, 'session-c')
  assert.equal(okSync.pushed, true)
  assert.equal(read(homeC, 'settings.yaml'), 'theme: gold\naccent: teal\nfont: big\nsize: 15\n')
  assert.match(okSync.tag, /^dsh-mm-config\/main\/v/)

  // 12. 旧版插件推的提交没有标签：恢复时补上
  const mirrorB = join(homeB, 'dsh-mm-config', 'repo')
  for (const tag of (await remoteTags(url)).map((x) => x.name)) git(['push', '-q', 'origin', `:refs/tags/${tag}`], mirrorB)
  assert.deepEqual(await remoteTags(url), [])
  r = await B.api('POST', P + '/sync/pull')
  assert.equal(r.status, 200, r.text)
  assert.match(r.json.tag, /^dsh-mm-config\/main\/v\d{8}-\d{6}(-\d)?$/, '恢复到一个没有标签的提交：补打标签')
  assert.deepEqual((await remoteTags(url)).map((x) => [x.name, x.commit]), [[r.json.tag, headOf(url)]])
}, { timeout: 180000 })

test('同步标签撞名：远端已有同名标签（指向别的提交）→ 换后缀重试，旧标签不被动', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-tagcollide-home-'))
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-tagcollide-remote-'))
  const origNewTagName = G.newTagName
  t.after(() => {
    G.newTagName = origNewTagName
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    for (const d of [home, bare]) rmSync(d, { recursive: true, force: true })
  })
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')
  // 远端已有一个提交 c0，并且已经占用了标签名 X
  const wt = mkdtempSync(join(tmpdir(), 'dmmc-tagcollide-wt-'))
  git(['clone', '-q', url, wt])
  put(wt, 'config/settings.yaml', 'old\n')
  git(['add', '-A'], wt)
  git(['commit', '-q', '-m', 'c0'], wt)
  const c0 = git(['rev-parse', 'HEAD'], wt)
  git(['push', '-q', 'origin', 'main'], wt)
  git(['tag', '-a', 'dsh-mm-config/main/v20200101-000000', '-m', 'taken', c0], wt)
  git(['push', '-q', 'origin', 'dsh-mm-config/main/v20200101-000000'], wt)
  rmSync(wt, { recursive: true, force: true })

  const D = device(home, url)
  t.after(() => D.h.dispose())
  await D.configure()
  put(home, 'settings.yaml', 'new\n')
  // 让插件这次恰好想用被占用的名字
  G.newTagName = () => 'dsh-mm-config/main/v20200101-000000'
  let r = await D.api('POST', P + '/sync/push')
  assert.equal(r.status, 200, r.text)
  assert.equal(r.json.tag, 'dsh-mm-config/main/v20200101-000000-2', '撞名 → 换 -2 后缀')
  const tags = await remoteTags(url)
  assert.deepEqual(tags.map((x) => [x.name, x.commit === c0 ? 'c0' : 'new']).sort(), [['dsh-mm-config/main/v20200101-000000', 'c0'], ['dsh-mm-config/main/v20200101-000000-2', 'new']])
  // 远端已经有指向它的标签 → 复用，不再新建
  r = await D.api('POST', P + '/sync/push')
  assert.equal(r.json.noChanges, true)
  assert.equal(r.json.tag, 'dsh-mm-config/main/v20200101-000000-2')
  assert.equal((await remoteTags(url)).length, 2)
  // 镜像里：撞名的那个本地标签仍指向 c0（没被动），新标签指向新提交
  assert.equal(git(['rev-parse', 'dsh-mm-config/main/v20200101-000000^{commit}'], join(home, 'dsh-mm-config', 'repo')), c0)
  assert.equal(git(['rev-parse', 'dsh-mm-config/main/v20200101-000000-2^{commit}'], join(home, 'dsh-mm-config', 'repo')), headOf(url))
  assert.deepEqual(git(['tag', '-l', 'dsh-mm-config/main/*'], join(home, 'dsh-mm-config', 'repo')).split(/\r?\n/).filter(Boolean).sort(), ['dsh-mm-config/main/v20200101-000000', 'dsh-mm-config/main/v20200101-000000-2'])
})

test('智能合并不可用时如实报告：宿主缺 tools 或 sessionController 服务（插件本身照常工作）', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-nomerge-home-'))
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(home, { recursive: true, force: true })
  })
  const noTools = makeCtx(makeCreds(), { without: ['tools'] })
  withHome(home, () => { plugin.apply(noTools.ctx, { config: {} }); return null })
  let r = await withHome(home, () => call(noTools.handler(), 'GET', P + '/status'))
  assert.equal(r.json.merge.supported, false)
  assert.match(r.json.merge.reason, /tools 服务/)
  assert.ok(r.json.instanceId, '插件本身照常工作（设置页还在）')
  // 工具不可用时不开合并会话（免得助手在里面没法应用 / 同步）
  r = await withHome(home, () => call(noTools.handler(), 'POST', P + '/merge/begin', { title: 'x' }))
  assert.equal(r.status, 400, r.text)
  assert.match(r.json.error, /无法发起智能合并：.*tools 服务/)
  const noSession = makeCtx(makeCreds(), { without: ['sessionController'] })
  withHome(home, () => { plugin.apply(noSession.ctx, { config: {} }); return null })
  r = await withHome(home, () => call(noSession.handler(), 'GET', P + '/status'))
  assert.equal(r.json.merge.supported, false)
  assert.match(r.json.merge.reason, /sessionController/)
  // 工具注册不了（宿主拒绝定义）也不能拖垮插件
  const badTools = makeCtx(makeCreds())
  badTools.tools.include = () => { throw new TypeError('tool "x" must declare output') }
  withHome(home, () => { plugin.apply(badTools.ctx, { config: {} }); return null })
  r = await withHome(home, () => call(badTools.handler(), 'GET', P + '/status'))
  assert.equal(r.json.merge.supported, false)
  assert.match(r.json.merge.reason, /注册合并工具失败/)

  // 旧版宿主（无 tools.include，仅 register(def, { when })）仍兼容
  const legacy = makeCtx(makeCreds(), { legacyTools: true, connection: { requestRejection: () => undefined } })
  withHome(home, () => { plugin.apply(legacy.ctx, { config: {} }); return null })
  assert.equal(legacy.tools.registered.length, 2)
  assert.equal(typeof legacy.tools.registered[0].options.when, 'function')
  r = await withHome(home, () => call(legacy.handler(), 'GET', P + '/status', undefined, NO_PEER))
  assert.equal(r.status, 200)
  legacy.dispose()
})

test('新版宿主（DSH >= 0.2.2-rc.2）路由准入与 volatile Config 解包：auth:required、owner Peer 放行、非 owner 403、admit 兜底', async (t) => {
  const prevHome = process.env.DSH_HOME
  delete process.env.DSH_HOME
  const home = mkdtempSync(join(tmpdir(), 'dmmc-auth-home-'))
  t.after(() => {
    if (prevHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = prevHome
    rmSync(home, { recursive: true, force: true })
  })
  let admitResult = { rejection: 401 }
  const h = makeCtx(makeCreds(), { connection: { admit: () => admitResult } })
  t.after(() => h.dispose())
  // volatile config.config 带 .get()：启动读取时自动解包
  withHome(home, () => {
    plugin.apply(h.ctx, { config: { get: () => ({ mode: 'url', repoUrl: 'https://example.com/team/cfg.git', branch: 'dev' }) } })
    return null
  })
  assert.equal(h.route().auth, 'required', '注册前缀路由时声明 auth: required')
  // owner Peer → 200，且解包了 volatile config.config
  let r = await withHome(home, () => call(h.handler(), 'GET', P + '/status', undefined, OWNER_PEER))
  assert.equal(r.status, 200)
  assert.equal(r.json.settings.mode, 'url')
  assert.equal(r.json.settings.branch, 'dev')
  // 非 owner Peer（如 LiveShare viewer）→ 403 + Cache-Control: no-store
  r = await withHome(home, () => call(h.handler(), 'GET', P + '/status', undefined, { principal: { kind: 'viewer' } }))
  assert.equal(r.status, 403)
  assert.equal(r.headers['cache-control'], 'no-store')
  // 无 peer 时通过 connection.admit 裁决：401 拒绝 / 非 owner 403 / owner 200
  admitResult = { rejection: 401 }
  r = await withHome(home, () => call(h.handler(), 'GET', P + '/status', undefined, NO_PEER))
  assert.equal(r.status, 401)
  admitResult = { peer: { principal: { kind: 'viewer' } } }
  r = await withHome(home, () => call(h.handler(), 'GET', P + '/status', undefined, NO_PEER))
  assert.equal(r.status, 403)
  admitResult = { peer: OWNER_PEER }
  r = await withHome(home, () => call(h.handler(), 'GET', P + '/status', undefined, NO_PEER))
  assert.equal(r.status, 200)
})
