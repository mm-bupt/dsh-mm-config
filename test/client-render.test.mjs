/**
 * 客户端组件离线渲染冒烟测试。
 *
 * 用一个极简 hooks 运行时替代 react：useState 按「组件名:hook 序号」从 overrides 注入初始值，
 * useEffect 收集后执行一次（并执行其清理函数）。目的：让每个组件在各种状态分支（未登录 /
 * 设备码 / 已登录 / 仓库下拉各态 / 场景列表、新建展开、闸门、预览 / 标题行各状态）下都真正渲染一遍，
 * 捕获运行时错误（undefined 属性访问、非法节点、select value 无对应 option 等）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// ── 极简 hooks 运行时 ──────────────────────────────────────────────────────

const Fragment = Symbol('Fragment')
let current = { name: '', hooks: [] }
const overrides = {}
const effects = []

const FakeReact = {
  Fragment,
  createElement(type, props, ...kids) {
    return { type, props: props || {}, kids: kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false && k !== true) }
  },
  useState(init) {
    const i = current.hooks.length++
    const key = current.name + ':' + i
    if (key in overrides) current.hooks[i] = overrides[key]
    else if (!(i in current.hooks)) current.hooks[i] = typeof init === 'function' ? init() : init
    return [current.hooks[i], (v) => { current.hooks[i] = typeof v === 'function' ? v(current.hooks[i]) : v }]
  },
  useEffect(fn, deps) {
    const i = current.hooks.length++
    const prev = current.hooks[i]
    const changed = !prev || !deps || deps.some((d, j) => d !== prev.deps[j])
    current.hooks[i] = { deps }
    if (changed) effects.push(fn)
  },
  useRef(v) {
    const i = current.hooks.length++
    if (!(i in current.hooks)) current.hooks[i] = { current: v }
    return current.hooks[i]
  },
  useMemo(fn) { return fn() },
  useCallback(fn) { return fn },
}

const src = readFileSync(new URL('../client/index.js', import.meta.url), 'utf8')
const fakeRequire = (id) => { if (id === 'react') return FakeReact; throw new Error('unexpected require: ' + id) }
const mod = { exports: {} }
new Function('require', 'module', 'exports', 'window', 'navigator', 'document', src)(fakeRequire, mod, mod.exports, {}, {}, {})

const C = mod.exports.__components
assert.ok(C && C.SettingsPage && C.SyncCard && C.RepoRow && C.ScenarioSection, '__components 应导出')

/** 渲染一个组件（含子函数组件），执行一次 effect（含清理），返回根节点。 */
function render(name, props, state = {}) {
  for (const k of Object.keys(overrides)) delete overrides[k]
  Object.assign(overrides, state)
  effects.length = 0
  current = { name, hooks: [] }
  let node
  try { node = C[name](props) } finally { current = { name: '', hooks: [] } }
  const tree = expand(node)
  const cleanups = effects.map((fn) => fn()).filter((f) => typeof f === 'function')
  for (const c of cleanups) c()
  return tree
}

function expand(node) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map((n) => expand(n))
  if (typeof node.type === 'function') {
    const inst = { name: node.type.name, hooks: [] }
    const saved = current
    current = inst
    let inner
    try { inner = node.type({ ...(node.props || {}), children: node.kids }) } finally { current = saved }
    return { type: node.type.name, props: node.props, kids: [expand(inner)] }
  }
  return { type: node.type, props: node.props || {}, kids: (node.kids || []).map((k) => expand(k)) }
}

/** 遍历树：收集文本、校验 <select value> 必须对应一个 option、按钮文字非空。 */
function audit(tree, out = { texts: [], selects: [], bad: [], buttons: [] }) {
  if (tree === null || tree === undefined) return out
  if (typeof tree !== 'object') { out.texts.push(String(tree)); return out }
  if (Array.isArray(tree)) { for (const n of tree) audit(n, out); return out }
  if (tree.type === undefined) out.bad.push('undefined element type')
  if (tree.type === 'style') return out
  if (tree.type === 'select') {
    const values = collectOptionValues(tree)
    out.selects.push({ value: tree.props.value, values })
    if (!values.includes(tree.props.value)) out.bad.push(`select value ${JSON.stringify(tree.props.value)} not in options ${JSON.stringify(values)}`)
  }
  if (tree.type === 'button') out.buttons.push(textsOf(tree))
  for (const k of tree.kids || []) audit(k, out)
  return out
}
function collectOptionValues(tree, acc = []) {
  if (!tree || typeof tree !== 'object') return acc
  if (Array.isArray(tree)) { for (const n of tree) collectOptionValues(n, acc); return acc }
  if (tree.type === 'option') acc.push(tree.props.value)
  for (const k of tree.kids || []) collectOptionValues(k, acc)
  return acc
}
function textsOf(tree, acc = []) {
  if (tree === null || tree === undefined) return acc
  if (typeof tree !== 'object') { acc.push(String(tree)); return acc }
  if (Array.isArray(tree)) { for (const n of tree) textsOf(n, acc); return acc }
  for (const k of tree.kids || []) textsOf(k, acc)
  return acc
}

// 用源码里真实的 ZH 文案表（含 {var} 占位符）做插值，贴近运行时行为
const zhBlock = src.match(/const ZH = (\{[\s\S]*?\n\})\n\nconst EN =/)
const ZH = new Function('return ' + zhBlock[1])()
const t = (key, vars) => {
  let out = ZH[key] ?? key
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
  return out
}
const noop = () => {}
const run = async () => null
const base = { t, busy: '', run, setNotice: noop, refresh: noop, bump: noop, seq: 0 }

const user = { login: 'octocat', name: 'The Octocat', avatar: '' }
const repo = (over = {}) => ({ name: 'dsh-mm-config-repo', fullName: 'octocat/dsh-mm-config-repo', owner: 'octocat', private: true, htmlUrl: '', cloneUrl: '', updatedAt: null, desc: '', ...over })
const settings = (over = {}) => ({ mode: 'github', repoUrl: 'https://github.com/octocat/dsh-mm-config-repo.git', repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true, scenario: 'main', branch: 'main', gitBinary: 'git', githubClientId: '', includeCredentials: false, extraIncludes: '', extraExcludes: '', ...over })
const status = (over = {}) => ({
  instanceId: 'home-abcd1234',
  dshHome: '/tmp/x/.dsh',
  gitAvailable: true,
  repoDir: '/tmp/x/.dsh/dsh-mm-config/repo',
  repoExists: true,
  settings: settings(),
  branch: 'main',
  scenario: { name: 'main', branch: 'main' },
  hasGitToken: false,
  github: { appConfigured: true, appSource: 'builtin', defaultRepoName: 'dsh-mm-config-repo', authorized: true, user, flow: { phase: 'idle' } },
  credentialsAvailable: true,
  lastPushAt: null, lastPullAt: null, lastResult: null, syncRunning: false, persist: {}, schemaKind: 'schemastery', provider: { kind: 'github' },
  ...over,
})

const assertClean = (tree, label) => {
  const a = audit(tree)
  assert.deepEqual(a.bad, [], label + ' 不应出现非法节点')
  return a
}
const json = (tree) => JSON.stringify(tree)

// ── 用例 ──────────────────────────────────────────────────────────────────

test('SettingsPage：status 未加载 / 已加载；busy 时显示转圈提示', () => {
  assertClean(render('SettingsPage', { t }), 'SettingsPage(null)')
  const treeA = render('SettingsPage', { t }, { 'SettingsPage:0': status() })
  assertClean(treeA, 'SettingsPage(status)')
  assert.ok(json(treeA).includes('dmmc-spin'), '样式应含转圈 keyframes')
  const b = assertClean(render('SettingsPage', { t }, { 'SettingsPage:0': status(), 'SettingsPage:2': 'push' }), 'SettingsPage(busy)')
  const busyText = b.texts.join(' ')
  assert.ok(busyText.includes(ZH.busyPrefix) && busyText.includes(ZH.busyPush), 'busy 时应显示“正在执行：推送到云端”')
})

test('SyncBadge：未配置 / 检查中 / 已同步 / 未同步 / 尚未同步 / 失败', () => {
  const cases = [
    [{ ready: false }, ZH.stUnconfigured],
    [{ ready: true, sync: null }, ZH.stLoading],
    [{ ready: true, sync: { loading: true } }, ZH.stLoading],
    [{ ready: true, sync: { synced: true, scenario: 'main', added: [], changed: [], removed: [] } }, ZH.stSynced.replace('{name}', 'main')],
    [{ ready: true, sync: { synced: false, neverPushed: true, scenario: 'main', added: ['a'], changed: [], removed: [] } }, ZH.stNever],
    [{ ready: true, sync: { synced: false, neverPushed: false, scenario: 'main', added: ['a'], changed: ['b'], removed: ['c'] } }, ZH.stDiff.replace('{n}', '3')],
    [{ ready: true, sync: { error: 'boom' } }, ZH.stCheckFailed],
  ]
  for (const [props, expected] of cases) {
    const a = assertClean(render('SyncBadge', { t, ...props }), 'SyncBadge ' + expected)
    assert.ok(a.texts.join(' ').includes(expected), `应显示 ${expected}`)
  }
})

test('SyncCard：标题行只展示当前模式徽标 + 状态 + 按钮 + 图形开关；模式选择在配置区', () => {
  const s = status()
  // hooks: 0 open, 1 sync, 2 seq, 3 restorePlan
  const treeA = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false })
  const a = assertClean(treeA, 'header collapsed')
  const text = a.texts.join(' ')
  for (const k of [ZH.sync, ZH.modeGithub, ZH.pushNow, ZH.pullNow]) assert.ok(text.includes(k), `标题行应含「${k}」`)
  for (const k of [ZH.modeOff, ZH.modeUrl, ZH.syncMode]) assert.ok(!text.includes(k), `标题行不应出现选择器项「${k}」`)
  assert.ok(!json(treeA).includes('dmmc-seg'), '标题行不应有分段开关')
  assert.ok(a.buttons.some((b) => b.length === 1 && b[0] === '▸'), '配置开关应为纯图标按钮')
  assert.ok(text.includes(ZH.stLoading), '就绪时应显示状态徽标')
  const treeB = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true })
  const b = assertClean(treeB, 'config open')
  const textB = b.texts.join(' ')
  for (const k of [ZH.syncMode, ZH.modeOff, ZH.modeGithub, ZH.modeUrl, ZH.account, ZH.repo, ZH.scenario]) assert.ok(textB.includes(k), `配置区应含「${k}」`)
  assert.ok(json(treeB).includes('dmmc-seg'), '模式选择应在配置区')
  // 未登录（已选仓库）→ 自动展开（open 初值 false 但 effect 置 true；此处直接验证未就绪时标题行徽标）
  const noAuth = status({ github: { ...status().github, authorized: false, flow: { phase: 'idle' } } })
  const c = assertClean(render('SyncCard', { ...base, status: noAuth, eff: noAuth.settings }, { 'SyncCard:0': true }), 'not authorized')
  assert.ok(c.texts.join(' ').includes(ZH.loginGithub), '未登录时应显示登录按钮')
  // 关闭模式：只显示「不启用」徽标，不显示同步状态徽标
  const off = status({ settings: settings({ mode: '', repoFullName: '', repoUrl: '' }) })
  const d = assertClean(render('SyncCard', { ...base, status: off, eff: off.settings }, { 'SyncCard:0': false }), 'mode off')
  const textD = d.texts.join(' ')
  assert.ok(textD.includes(ZH.modeOff) && !textD.includes(ZH.stUnconfigured) && !textD.includes(ZH.stLoading))
  // 恢复预览抽屉
  const treeD = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: true, scenario: 'main', added: [], changed: [], removed: [] }, 'SyncCard:3': { scenario: 'main', branch: 'main', total: 1, plan: [{ path: 'settings.yaml', action: 'overwrite', size: 1 }] } })
  assertClean(treeD, 'restore drawer')
  assert.ok(audit(treeD).texts.join(' ').includes(ZH.confirmPull))
  // URL 模式
  const u = status({ settings: settings({ mode: 'url', repoFullName: '', repoUrl: 'https://git.example.com/a/b.git' }) })
  assertClean(render('SyncCard', { ...base, status: u, eff: u.settings }, { 'SyncCard:0': true }), 'url mode config')
})

test('GithubLogin：未配置 / 空闲 / 设备码等待（转圈）/ 出错 / 已登录', () => {
  // hooks: 0 showApp, 1 clientId, 2 copied
  const idle = status({ github: { ...status().github, appConfigured: false, authorized: false, flow: { phase: 'idle' } } })
  const a = assertClean(render('GithubLogin', { ...base, status: idle, eff: idle.settings }), 'login idle')
  assert.ok(a.texts.join(' ').includes(ZH.appMissing))
  const pending = status({ github: { ...status().github, authorized: false, flow: { phase: 'pending', userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 600000 } } })
  const treeB = render('GithubLogin', { ...base, status: pending, eff: pending.settings })
  const b = assertClean(treeB, 'login pending')
  assert.ok(b.texts.includes('ABCD-1234') && json(treeB).includes('dmmc-spin'), '设备码应显示且等待时转圈')
  const err = status({ github: { ...status().github, authorized: false, flow: { phase: 'error', error: 'Device Flow must be explicitly enabled' } } })
  assert.ok(assertClean(render('GithubLogin', { ...base, status: err, eff: err.settings }), 'login error').texts.join(' ').includes('Device Flow must be explicitly enabled'))
  const d = assertClean(render('GithubLogin', { ...base, status: status(), eff: status().settings }), 'login authorized')
  assert.ok(d.texts.join(' ').includes('The Octocat') && d.texts.join(' ').includes(ZH.logout))
})

test('RepoRow：下拉含默认仓库（缺失时标注）与「＋ 新建其它仓库」；选中缺失仓库 → 新建面板；公开创建警告；已有仓库 → 使用', () => {
  // hooks: 0 repos, 1 pick, 2 newName, 3 newOwner, 4 isPrivate
  const s = status()
  const treeL = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': null })
  assertClean(treeL, 'loading')
  assert.ok(json(treeL).includes('dmmc-spin'), '加载中应转圈')
  const list = [repo(), repo({ fullName: 'octocat/public', name: 'public', private: false })]
  const hasDefault = assertClean(render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/dsh-mm-config-repo' }), 'has default')
  const sel = hasDefault.selects[0]
  assert.ok(sel.values.includes('octocat/dsh-mm-config-repo') && sel.values.includes('__new__') && sel.values.includes('octocat/public'))
  assert.equal(sel.values.filter((v) => v === 'octocat/dsh-mm-config-repo').length, 1, '默认仓库存在时不重复列出')
  assert.equal(sel.value, 'octocat/dsh-mm-config-repo')
  // 账号下没有默认仓库 → 选项标注“不存在，可新建”，选中即出现新建面板
  const noDefault = assertClean(render('RepoRow', { ...base, status: s, eff: settings({ repoFullName: '' }) }, { 'RepoRow:0': [repo({ fullName: 'octocat/other', name: 'other' })], 'RepoRow:1': 'octocat/dsh-mm-config-repo' }), 'missing default')
  assert.ok(noDefault.texts.join(' ').includes(ZH.repoMissingHint.split('{name}')[0]))
  assert.ok(noDefault.buttons.some((b) => b.includes(ZH.createRepoBtn)))
  // 公开创建 → 强提醒
  const pub = assertClean(render('RepoRow', { ...base, status: s, eff: settings({ repoFullName: '' }) }, { 'RepoRow:0': [], 'RepoRow:1': 'octocat/dsh-mm-config-repo', 'RepoRow:4': false }), 'public create')
  assert.ok(pub.texts.join(' ').includes(ZH.createPublicWarn))
  // ＋ 新建其它仓库 → 名称输入 + 所有者
  const other = assertClean(render('RepoRow', { ...base, status: s, eff: settings({ repoFullName: '' }) }, { 'RepoRow:0': [repo()], 'RepoRow:1': '__new__', 'RepoRow:2': 'my-config' }), 'new other')
  assert.ok(other.texts.join(' ').includes(ZH.repoOwner))
  // 已有仓库 → 徽标 + 使用按钮（当前仓库时禁用）
  const use = assertClean(render('RepoRow', { ...base, status: s, eff: settings({ repoFullName: '' }) }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/public' }), 'use public')
  assert.ok(use.texts.join(' ').includes(ZH.publicBadge) && use.buttons.some((b) => b.includes(ZH.useRepo)))
})

test('ScenarioSection：列表末尾「＋ 新建场景」按钮；点击后展开表单（继承自默认当前）；闸门；预览（有/无备份、放弃）', () => {
  // hooks: 0 list, 1 listSeq, 2 creating, 3 pick, 4 preview, 5 discard, 6 gate, 7 pendingAction, 8 newName, 9 from
  const s = status()
  const list = [
    { name: 'main', branch: 'main', current: true, hasRemote: true },
    { name: 'work', branch: 'release/work', current: false, hasRemote: false },
  ]
  const a = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list }), 'list')
  const text = a.texts.join(' ')
  assert.ok(text.includes('release/work') && text.includes(ZH.noRemote) && text.includes(ZH.currentBadge))
  assert.ok(a.buttons.some((b) => b.includes(ZH.newScenarioBtn)), '列表末尾应有“＋ 新建场景”按钮')
  assert.ok(!text.includes(ZH.inheritFrom), '未点击新建时不应展开表单')
  const b = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:2': true }), 'creating')
  assert.ok(b.texts.join(' ').includes(ZH.inheritFrom) && b.texts.join(' ').includes(ZH.scenarioInheritHint.split('：')[0]))
  const fromSel = b.selects.find((x) => x.values.includes('main') && x.values.includes('work'))
  assert.equal(fromSel.value, 'main', '继承自默认当前场景')
  const sync = { synced: false, neverPushed: false, added: ['a'], removed: [], changed: ['b'], localCount: 2, remoteCount: 1 }
  const g = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:6': { sync } }), 'gate')
  assert.ok(g.texts.join(' ').includes(ZH.unsyncedTitle) && g.buttons.some((x) => x.includes(ZH.gateSync)))
  const preview = { scenario: 'work', branch: 'release/work', same: false, unsynced: { ...sync, synced: true }, hasTarget: true, hasBackup: true, total: 2, plan: [{ path: 'settings.yaml', action: 'overwrite', size: 1, warn: null }] }
  const p = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:4': preview }), 'preview')
  assert.ok(p.texts.join(' ').includes(ZH.confirmSwitch) && p.texts.join(' ').includes(ZH.applyFromScenario.split('{s}')[0]))
  const nb = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:4': { ...preview, hasBackup: false, plan: null, total: 0 } }), 'preview no backup')
  assert.ok(nb.texts.join(' ').includes(ZH.targetNoBackup))
  assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:4': preview, 'ScenarioSection:5': true }), 'preview discard')
  const e = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': { error: 'boom' } }), 'list error')
  assert.ok(e.texts.join(' ').includes('boom'))
})

test('其余卡片：URL 模式 / 备份 / 导入 / 范围', () => {
  const s = status({ settings: settings({ mode: 'url', repoFullName: '', repoUrl: 'https://git.example.com/a/b.git' }) })
  assertClean(render('UrlSync', { ...base, status: s, eff: s.settings }), 'UrlSync')
  assertClean(render('BackupCard', base, { 'BackupCard:0': [{ name: 'a.zip', size: 10, createdAt: null }] }), 'BackupCard')
  assertClean(render('ImportCard', base, { 'ImportCard:1': { buf: new ArrayBuffer(1), manifest: { includeCredentials: true, createdAt: null }, plan: [{ path: 'x', action: 'new', size: 1 }], name: 'a.zip' } }), 'ImportCard')
  assertClean(render('ScopeCard', { ...base, eff: status().settings }, { 'ScopeCard:0': true, 'ScopeCard:3': { total: 1, bytes: 1, files: [{ path: 'x', size: 1 }], skipped: [] } }), 'ScopeCard')
})
