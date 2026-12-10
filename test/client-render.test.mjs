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
  // hidden 的元素不可见：内容按「未渲染」处理（收起的配置区仍挂载，但不该出现在可见文本里）
  if (node.props && node.props.hidden === true) return { type: node.type, props: node.props, kids: [] }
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
  // 收起 = 隐藏而非卸载：配置区节点仍挂载（子组件状态保留，展开时不会再触发读取），只是 hidden
  const cfgA = findNodes(treeA, (n) => n.type === 'div' && n.props.className === 'dmmc-cfg')
  assert.equal(cfgA.length, 1, '收起时配置区节点仍应挂载')
  assert.equal(cfgA[0].props.hidden, true)
  assert.deepEqual(cfgA[0].kids, [], '收起时不应有可见内容')
  assert.ok(text.includes(ZH.stLoading), '就绪时应显示状态徽标')
  const treeB = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true })
  const b = assertClean(treeB, 'config open')
  const textB = b.texts.join(' ')
  for (const k of [ZH.syncMode, ZH.modeOff, ZH.modeGithub, ZH.modeUrl, ZH.account, ZH.repo, ZH.scenario]) assert.ok(textB.includes(k), `配置区应含「${k}」`)
  assert.ok(json(treeB).includes('dmmc-seg'), '模式选择应在配置区')
  assert.notEqual(findNodes(treeB, (n) => n.type === 'div' && n.props.className === 'dmmc-cfg')[0].props.hidden, true, '展开时不应带 hidden')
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

test('GithubLogin：账号行只放登录状态——仅完全没配 Client ID 时出现填写入口；空闲 / 设备码等待（转圈）/ 出错 / 已登录；不含 OAuth 高级设置、来源提示与退出登录', () => {
  // hooks: 0 clientId, 1 copied
  const idle = status({ github: { ...status().github, appConfigured: false, authorized: false, flow: { phase: 'idle' } } })
  const a = assertClean(render('GithubLogin', { ...base, status: idle, eff: idle.settings }), 'login idle')
  const idleText = a.texts.join(' ')
  assert.ok(idleText.includes(ZH.appMissing) && idleText.includes(ZH.clientId) && idleText.includes(ZH.saveApp), '没有 Client ID 时给出填写入口，否则无处可登')
  const idleOk = status({ github: { ...status().github, authorized: false, flow: { phase: 'idle' } } })
  const a2 = assertClean(render('GithubLogin', { ...base, status: idleOk, eff: idleOk.settings }), 'login idle configured')
  assert.ok(a2.texts.join(' ').includes(ZH.oauthScopeNote) && !a2.texts.join(' ').includes(ZH.clientId), '内置 Client ID 可用时不出现 OAuth 配置')
  const pending = status({ github: { ...status().github, authorized: false, flow: { phase: 'pending', userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 600000 } } })
  const treeB = render('GithubLogin', { ...base, status: pending, eff: pending.settings })
  const b = assertClean(treeB, 'login pending')
  assert.ok(b.texts.includes('ABCD-1234') && json(treeB).includes('dmmc-spin'), '设备码应显示且等待时转圈')
  const err = status({ github: { ...status().github, authorized: false, flow: { phase: 'error', error: 'Device Flow must be explicitly enabled' } } })
  assert.ok(assertClean(render('GithubLogin', { ...base, status: err, eff: err.settings }), 'login error').texts.join(' ').includes('Device Flow must be explicitly enabled'))
  const d = assertClean(render('GithubLogin', { ...base, status: status(), eff: status().settings }), 'login authorized')
  const dText = d.texts.join(' ')
  assert.ok(dText.includes('The Octocat'), '已登录应显示账号')
  assert.equal(d.buttons.length, 0, '账号行（已登录）不放任何按钮')
  for (const k of [ZH.logout, ZH.appMissing]) assert.ok(!dText.includes(k), `账号行不应出现「${k}」`)
  // 有刷新令牌 → 显示「令牌自动续期」徽标（悬停说明）；旧版不过期令牌不显示
  const renew = status({ github: { ...status().github, refreshable: true, tokenExpiresAt: Date.now() + 28800e3 } })
  const treeE = render('GithubLogin', { ...base, status: renew, eff: renew.settings })
  const e = assertClean(treeE, 'login auto-renew')
  assert.ok(e.texts.join(' ').includes(ZH.tokenAutoRenew), '应显示自动续期徽标')
  assert.ok(json(treeE).includes(ZH.tokenAutoRenewHint), '徽标悬停应说明续期机制')
  assert.ok(!d.texts.join(' ').includes(ZH.tokenAutoRenew), '没有刷新令牌时不应显示自动续期徽标')
})

test('GithubConfig：退出登录在整个 GitHub 配置区的最底部（仅已登录时出现一次）；不出现 OAuth 配置', () => {
  // 嵌套 hooks：RepoRow:0 repos；ScenarioSection:0 list
  const s = status()
  const tree = assertClean(render('GithubConfig', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': [], 'ScenarioSection:0': [] }), 'config authorized')
  const text = tree.texts.join(' ')
  for (const k of ['The Octocat', ZH.repo, ZH.scenario]) assert.ok(text.includes(k), `应包含「${k}」`)
  assert.deepEqual(tree.buttons[tree.buttons.length - 1], [ZH.logout], '最后一个按钮应是退出登录（在仓库 / 场景之后）')
  assert.equal(tree.buttons.filter((b) => b.join(' ') === ZH.logout).length, 1, '退出登录只出现一次')
  assert.ok(!text.includes(ZH.appMissing) && !text.includes(ZH.clientId), '内置 Client ID 可用时不出现 OAuth 配置')
  const out = status({ github: { ...status().github, authorized: false, flow: { phase: 'idle' } } })
  const t2 = assertClean(render('GithubConfig', { ...base, status: out, eff: out.settings }), 'config signed out')
  assert.ok(!t2.texts.includes(ZH.logout) && !t2.buttons.some((b) => b.includes(ZH.logout)), '未登录时没有退出登录')
  assert.ok(t2.texts.join(' ').includes(ZH.stepLogin), '未选仓库时显示步骤引导')
})

test('RepoRow：可输入筛选的组合框——输入即过滤、列表末项恒为「＋ 新建」；不存在的名字可直接新建；已有仓库 → 使用', () => {
  // hooks: 0 repos, 1 pick, 2 isPrivate, 3 reposMeta, 4 reposRefreshing, 5 listOpen, 6 inputRef
  const s = status()
  const free = settings({ repoFullName: '' })
  const treeL = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': null })
  assertClean(treeL, 'loading')
  assert.ok(json(treeL).includes('dmmc-spin'), '加载中应转圈')

  const list = [repo(), repo({ fullName: 'octocat/public', name: 'public', private: false }), repo({ fullName: 'octocat/notes', name: 'notes' })]
  // 输入框文字 = 当前仓库；列表展开时显示全部（带私有 / 公开徽标），末项是「新建其它仓库…」（名字已存在，不提供同名新建）
  const open = assertClean(render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': list, 'RepoRow:3': true }), 'list open')
  const openText = open.texts.join(' ')
  for (const k of ['octocat/dsh-mm-config-repo', 'octocat/public', 'octocat/notes', ZH.privateBadge, ZH.publicBadge, `＋ ${ZH.repoNewOther}`]) assert.ok(openText.includes(k), `应包含「${k}」`)
  assert.ok(!openText.includes(ZH.createAs.split('{name}')[0]), '名字已存在时末项不是同名新建')
  const openJson = json(render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': list, 'RepoRow:3': true }))
  assert.ok(openJson.includes('"role":"listbox"') && openJson.includes('"aria-expanded":true'))
  assert.ok(open.buttons.some((b) => b.includes(ZH.useRepo)), '已有仓库应有「使用该仓库」（当前已配置 → 禁用）')
  assert.ok(openJson.includes('"disabled":true'), '当前同步仓库的「使用该仓库」应禁用')
  assert.ok(openText.includes(ZH.repoCount.replace('{n}', '3')))

  // 输入即筛选（不区分大小写、子串）：'CAT/PU' → 只剩 octocat/public，状态显示 n / total
  const filtered = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'CAT/PU', 'RepoRow:3': true }), 'filtered')
  const fText = filtered.texts.join(' ')
  assert.ok(fText.includes('octocat/public') && !fText.includes('octocat/notes'), '应按输入过滤')
  assert.ok(fText.includes(ZH.repoCountFiltered.replace('{n}', '1').replace('{total}', '3')), fText)
  assert.ok(fText.includes(`＋ ${ZH.createAs.replace('{name}', 'CAT/PU')}`), '筛选后末项是「新建「输入的名字」」')
  assert.ok(!fText.includes(ZH.createRepoBtn), '输入过程中（列表展开）不显示新建面板')

  // 账号下没有默认仓库 → 列表收起后出现新建面板（默认私有）
  const noDefault = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': [repo({ fullName: 'octocat/other', name: 'other' })], 'RepoRow:1': 'octocat/dsh-mm-config-repo' }), 'no default')
  const ndText = noDefault.texts.join(' ')
  assert.ok(ndText.includes(ZH.repoMissingHint.split('{name}')[0]) && ndText.includes('octocat/dsh-mm-config-repo'))
  assert.ok(noDefault.buttons.some((b) => b.includes(ZH.createRepoBtn)))
  // 只打名字 → 落在登录用户名下
  const bare = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': [repo()], 'RepoRow:1': 'my-config' }), 'bare name')
  assert.ok(bare.texts.join(' ').includes('octocat/my-config'), '只打名字时应建在登录用户名下')
  // 公开创建 → 强提醒
  const pub = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': [], 'RepoRow:1': 'octocat/dsh-mm-config-repo', 'RepoRow:2': false }), 'public create')
  assert.ok(pub.texts.join(' ').includes(ZH.createPublicWarn))
  // 已有仓库 → 徽标 + 可用的「使用该仓库」
  const use = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/public' }), 'use public')
  assert.ok(use.texts.join(' ').includes(ZH.publicBadge) && use.buttons.some((b) => b.includes(ZH.useRepo)))
  assert.ok(!json(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/public' })).match(/"disabled":true[^}]*}|"className":"dmmc-btn dmmc-btn-primary"[^}]*"disabled":true/), '未配置时「使用该仓库」应可用')
  // 列表默认收起
  assert.ok(!json(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/public' })).includes('"role":"listbox"'), '未聚焦时列表应收起')
})

test('ScenarioSection：列表末尾「＋ 新建场景」按钮；点击后展开表单（继承自默认当前）；闸门；预览（有/无备份、放弃）', () => {
  // hooks: 0 list, 1 creating, 2 pick, 3 preview, 4 discard, 5 gate, 6 pendingAction, 7 newName, 8 from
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
  const b = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:1': true }), 'creating')
  assert.ok(b.texts.join(' ').includes(ZH.inheritFrom) && b.texts.join(' ').includes(ZH.scenarioInheritHint.split('：')[0]))
  const fromSel = b.selects.find((x) => x.values.includes('main') && x.values.includes('work'))
  assert.equal(fromSel.value, 'main', '继承自默认当前场景')
  const sync = { synced: false, neverPushed: false, added: ['a'], removed: [], changed: ['b'], localCount: 2, remoteCount: 1 }
  const g = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:5': { sync } }), 'gate')
  assert.ok(g.texts.join(' ').includes(ZH.unsyncedTitle) && g.buttons.some((x) => x.includes(ZH.gateSync)))
  const preview = { scenario: 'work', branch: 'release/work', same: false, unsynced: { ...sync, synced: true }, hasTarget: true, hasBackup: true, total: 2, plan: [{ path: 'settings.yaml', action: 'overwrite', size: 1, warn: null }] }
  const p = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:3': preview }), 'preview')
  assert.ok(p.texts.join(' ').includes(ZH.confirmSwitch) && p.texts.join(' ').includes(ZH.applyFromScenario.split('{s}')[0]))
  const nb = assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:3': { ...preview, hasBackup: false, plan: null, total: 0 } }), 'preview no backup')
  assert.ok(nb.texts.join(' ').includes(ZH.targetNoBackup))
  assertClean(render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': list, 'ScenarioSection:3': preview, 'ScenarioSection:4': true }), 'preview discard')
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

test('RefreshPolicy：行式布局——下拉手动 / 自动刷新（默认自动）；自动时跟「30 分钟刷新」输入框，框内 ⊗ 恢复默认；手动时没有输入框', () => {
  // hooks: 0 mins
  const treeOn = render('RefreshPolicy', { ...base, eff: status().settings })
  const on = assertClean(treeOn, 'refresh auto')
  const onText = on.texts.join(' ')
  for (const k of [ZH.refreshPolicy, ZH.refreshManual, ZH.refreshAuto, ZH.refreshEveryMinutes]) assert.ok(onText.includes(k), `应包含「${k}」`)
  assert.equal(on.selects.length, 1)
  assert.deepEqual(on.selects[0], { value: 'auto', values: ['manual', 'auto'] })
  assert.ok(json(treeOn).includes('"value":"30"'), '间隔输入框默认 30')
  const reset = JSON.parse(JSON.stringify(treeOn, (k, v) => (typeof v === 'function' ? undefined : v)))
  const resetBtn = findNodes(reset, (n) => n.type === 'button' && n.props.className === 'dmmc-input-reset')
  assert.equal(resetBtn.length, 1, '输入框内应有一个恢复默认按钮')
  assert.equal(resetBtn[0].props.disabled, true, '已是默认值时 ⊗ 置灰')
  assert.equal(resetBtn[0].props.title, ZH.resetDefault.replace('{n}', '30'))
  const custom = status({ settings: settings({ autoRefresh: true, refreshIntervalMin: 45 }) })
  const tree45 = render('RefreshPolicy', { ...base, eff: custom.settings })
  assertClean(tree45, 'refresh 45')
  assert.ok(json(tree45).includes('"value":"45"'), '显示已保存的间隔')
  const r45 = findNodes(JSON.parse(JSON.stringify(tree45, (k, v) => (typeof v === 'function' ? undefined : v))), (n) => n.type === 'button' && n.props.className === 'dmmc-input-reset')
  assert.equal(r45[0].props.disabled, false, '非默认值时 ⊗ 可点')
  const off = status({ settings: settings({ autoRefresh: false, refreshIntervalMin: 10 }) })
  const treeOff = render('RefreshPolicy', { ...base, eff: off.settings })
  const o = assertClean(treeOff, 'refresh manual')
  assert.equal(o.selects[0].value, 'manual')
  assert.ok(!json(treeOff).includes('dmmc-inputwrap'), '手动刷新时不显示间隔输入框')
  assert.ok(!o.texts.join(' ').includes(ZH.refreshEveryMinutes))
  // 配置区展开时该行出现在模式配置之后
  const cfgTree = render('SyncCard', { ...base, status: status(), eff: status().settings }, { 'SyncCard:0': true, 'RepoRow:0': [], 'ScenarioSection:0': [] })
  const cfg = assertClean(cfgTree, 'sync config with refresh policy')
  assert.ok(cfg.texts.includes(ZH.refreshPolicy), '配置区应包含刷新配置行')
})

/** 深度优先收集满足谓词的节点。 */
function findNodes(tree, pred, acc = []) {
  if (!tree || typeof tree !== 'object') return acc
  if (Array.isArray(tree)) { for (const n of tree) findNodes(n, pred, acc); return acc }
  if (pred(tree)) acc.push(tree)
  for (const k of tree.kids || []) findNodes(k, pred, acc)
  return acc
}

test('⟳ 刷新按钮悬停显示上次刷新时间；刷新失败时说明显示的是更早的结果', () => {
  const s = status()
  const at = Date.now() - 60000
  const time = new Date(at).toLocaleString()
  const ok = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: true, scenario: 'main', added: [], changed: [], removed: [], cachedAt: at } })
  assertClean(ok, 'sync cached')
  assert.ok(json(ok).includes(ZH.lastRefresh.replace('{time}', time)), '标题行 ⟳ 悬停应有上次刷新时间')
  assert.ok(json(ok).includes(ZH.recheck), '悬停仍提示这是重新检查')
  assert.ok(!json(ok).includes('dmmc-note'), '刷新成功时不显示失败提示')
  const bad = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: false, neverPushed: false, scenario: 'main', added: ['a'], changed: [], removed: [], cachedAt: at, refreshError: 'boom' } })
  assertClean(bad, 'sync stale')
  assert.ok(json(bad).includes(ZH.lastRefreshFailed.replace('{time}', time).replace('{err}', 'boom')), '刷新失败时应说明显示的是更早的结果')
  // 仓库行 / 场景行不再各有 ⟳：整张卡片只有标题行那一个，点它同时刷新三者
  const repoTree = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': [repo()], 'RepoRow:1': 'octocat/dsh-mm-config-repo' })
  assertClean(repoTree, 'repo row')
  assert.ok(!json(repoTree).includes('⟳'), '仓库行不应再有 ⟳')
  const sc = render('ScenarioSection', { ...base, status: s, eff: s.settings }, { 'ScenarioSection:0': [{ name: 'main', branch: 'main', current: true, hasRemote: true }] })
  assertClean(sc, 'scenarios row')
  assert.ok(!json(sc).includes('⟳'), '场景行不应再有 ⟳')
  const whole = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': { synced: true, scenario: 'main', added: [], changed: [], removed: [], cachedAt: at }, 'RepoRow:0': [repo()], 'ScenarioSection:0': [] })
  const w = assertClean(whole, 'sync card open')
  assert.equal(w.buttons.filter((b) => b.length === 1 && b[0] === '⟳').length, 1, '整张云同步卡片只应有一个 ⟳')
  assert.ok(json(whole).includes(ZH.lastRefresh.replace('{time}', time)), '标题行 ⟳ 悬停显示上次刷新时间')
})

test('outcomeText：按回写结果里的 hmr 字段给出剩余步骤（热生效 / 部分文件需重启 / 待重启模块 / 需重启 / 失败 / HMR 未启用）', () => {
  const o = C.outcomeText
  assert.equal(o(t, undefined), ZH.restartRequired)
  assert.equal(o(t, { state: 'none' }), ZH.restartRequired)
  assert.equal(o(t, { state: 'live', coversAll: true }), ZH.hmrLive)
  assert.equal(o(t, { state: 'live', coversAll: false }), ZH.hmrLivePartialFiles)
  assert.equal(o(t, { state: 'partial', detail: '2' }), ZH.hmrPending.replace('{n}', '2'))
  assert.equal(o(t, { state: 'restart', detail: 'module-comparison' }), ZH.hmrRestartReason.replace('{reason}', 'module-comparison'))
  assert.equal(o(t, { state: 'failed', detail: 'boom' }), ZH.hmrFailed.replace('{err}', 'boom'))
  assert.equal(o(t, { state: 'unavailable' }), ZH.hmrUnavailable)
})

test('PlanList：按文件标注「热生效 / 需重启」并在顶上汇总；旧版响应（无 effect）不显示', () => {
  const mk = (plan) => assertClean(render('PlanList', { t, plan }), 'plan')
  const mixed = mk([{ path: 'profiles/web/cordis.patch.yml', action: 'overwrite', effect: 'live' }, { path: 'settings.yaml', action: 'overwrite', effect: 'restart' }, { path: 'x', action: 'same', effect: 'none' }])
  const text = mixed.texts.join(' ')
  for (const k of [ZH.effectLive, ZH.effectRestart, ZH.effectSummary.replace('{live}', '1').replace('{restart}', '1')]) assert.ok(text.includes(k), `应包含「${k}」`)
  assert.ok(!mixed.texts.includes(ZH.effectRestart + '') || mixed.texts.filter((x) => x === ZH.effectLive).length === 1, '相同文件不标生效方式')
  assert.ok(mk([{ path: 'profiles/web/cordis.yml', action: 'new', effect: 'live' }]).texts.join(' ').includes(ZH.effectSummaryAllLive.replace('{live}', '1')))
  assert.ok(mk([{ path: 'settings.yaml', action: 'overwrite', effect: 'restart' }]).texts.join(' ').includes(ZH.effectSummaryAllRestart.replace('{restart}', '1')))
  const legacyTree = render('PlanList', { t, plan: [{ path: 'settings.yaml', action: 'overwrite' }] })
  const legacy = assertClean(legacyTree, 'legacy plan')
  assert.ok(!legacy.texts.join(' ').includes(ZH.effectRestart) && !json(legacyTree).includes('dmmc-note'), '旧版响应没有 effect 时不显示徽标与汇总')
})

test('Gitee 模式：分段开关含 Gitee；未登录显示「登录 Gitee」+ Client Secret 填写入口与回调地址提示；已登录显示账号 / 自动续期 / 仓库 / 退出；GitHub 不受影响', () => {
  const gitee = (over) => ({ appConfigured: true, appSource: 'builtin', defaultRepoName: 'dsh-mm-config-repo', authorized: false, secretConfigured: false, callbackUrl: 'http://127.0.0.1:53198/oauth/callback/gitee', flow: { phase: 'idle' }, ...over })
  const s = status({ settings: settings({ mode: 'gitee' }), gitee: gitee() })
  const seg = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
  assertClean(seg, 'gitee seg')
  assert.ok(json(seg).includes(ZH.modeGitee) && json(seg).includes(ZH.modeGithub) && json(seg).includes(ZH.modeUrl), '分段开关含 Gitee / GitHub / URL')
  const tree = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
  const a = assertClean(tree, 'gitee login')
  const text = a.texts.join(' ')
  for (const k of [ZH.loginGitee, ZH.giteeSecret, ZH.secretMissing, ZH.giteeCallback.split('{url}')[0], 'http://127.0.0.1:53198/oauth/callback/gitee', ZH.oauthScopeNoteGitee.split('：')[0]]) assert.ok(text.includes(k), `应包含「${k}」`)
  assert.ok(!text.includes(ZH.loginGithub), 'Gitee 模式不显示登录 GitHub')
  const inS = status({ settings: settings({ mode: 'gitee' }), gitee: gitee({ authorized: true, secretConfigured: true, refreshable: true, user }) })
  const tin = render('SyncCard', { ...base, status: inS, eff: inS.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [], 'ScenarioSection:0': [] })
  const tinA = assertClean(tin, 'gitee in')
  const tinText = tinA.texts.join(' ')
  for (const k of ['The Octocat', ZH.tokenAutoRenew, ZH.logout, ZH.repo, ZH.scenario, ZH.refreshPolicy]) assert.ok(tinText.includes(k), `应包含「${k}」`)
  assert.ok(!tinText.includes(ZH.secretMissing) && !tinText.includes(ZH.giteeSecret + ''), 'Secret 已配置时默认收起应用凭据')
  const gh = assertClean(render('SyncCard', { ...base, status: status({ github: { ...status().github, authorized: false, flow: { phase: 'idle' } } }), eff: status().settings }, { 'SyncCard:0': true }), 'github idle')
  assert.ok(gh.texts.join(' ').includes(ZH.loginGithub) && !gh.texts.join(' ').includes(ZH.loginGitee), 'GitHub 模式仍显示登录 GitHub')
})
