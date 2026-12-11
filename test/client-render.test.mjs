/**
 * 客户端组件离线渲染冒烟测试。
 *
 * 用一个极简 hooks 运行时替代 react：useState 按「组件名:hook 序号」从 overrides 注入初始值，
 * useEffect 收集后执行一次（并执行其清理函数）。目的：让每个组件在各种状态分支（未登录 /
 * 设备码 / 已登录 / 仓库下拉各态 / 场景列表、新建展开、闸门、预览 / 标题行各状态）下都真正渲染一遍，
 * 捕获运行时错误（undefined 属性访问、非法节点、select value 无对应 option 等）。
 * mount() 在此之上模拟「同一实例重渲染」（保留 hook 状态、只换 props），覆盖挂载之后才变出来的状态。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// ── 极简 hooks 运行时 ──────────────────────────────────────────────────────

const Fragment = Symbol('Fragment')
/** 一个组件实例的 hook 槽位：hooks 跨渲染保留（mount 重渲染），cursor 是本次渲染读到的下标（每次渲染从 0 起）。 */
const newInst = (name, hooks = []) => ({ name, hooks, cursor: 0 })
let current = newInst('')
const overrides = {}
const effects = []

const FakeReact = {
  Fragment,
  createElement(type, props, ...kids) {
    return { type, props: props || {}, kids: kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false && k !== true) }
  },
  useState(init) {
    // setter 绑定到调用时的那个实例（而非模块变量 current）：事件回调在渲染之外调用时也要写回同一实例
    const inst = current
    const i = inst.cursor++
    const key = inst.name + ':' + i
    if (key in overrides) inst.hooks[i] = overrides[key]
    else if (!(i in inst.hooks)) inst.hooks[i] = typeof init === 'function' ? init() : init
    return [inst.hooks[i], (v) => { inst.hooks[i] = typeof v === 'function' ? v(inst.hooks[i]) : v }]
  },
  useEffect(fn, deps) {
    const inst = current
    const i = inst.cursor++
    const prev = inst.hooks[i]
    const changed = !prev || !deps || deps.some((d, j) => d !== prev.deps[j])
    // 依赖变了：先执行上一次的清理函数（等价于 React 在重跑 effect 之前做清理）
    if (changed && prev && typeof prev.cleanup === 'function') prev.cleanup()
    inst.hooks[i] = { deps, cleanup: changed ? null : prev.cleanup }
    if (changed) effects.push({ inst, i, fn })
  },
  useRef(v) {
    const i = current.cursor++
    if (!(i in current.hooks)) current.hooks[i] = { current: v }
    return current.hooks[i]
  },
  useMemo(fn) { return fn() },
  useCallback(fn) { return fn },
}

const src = readFileSync(new URL('../client/index.js', import.meta.url), 'utf8')
const fakeRequire = (id) => { if (id === 'react') return FakeReact; throw new Error('unexpected require: ' + id) }
/** 模块里的 window：组件只在事件回调里用 window.open；页面来源（location）由个别用例临时设上。 */
const fakeWindow = {}
const mod = { exports: {} }
new Function('require', 'module', 'exports', 'window', 'navigator', 'document', src)(fakeRequire, mod, mod.exports, fakeWindow, {}, {})

const C = mod.exports.__components
assert.ok(C && C.SettingsPage && C.SyncCard && C.RepoRow && C.ScenarioSection, '__components 应导出')

/** 渲染一个组件（含子函数组件），执行一次 effect（随后执行其清理函数），返回根节点。 */
function render(name, props, state = {}) {
  for (const k of Object.keys(overrides)) delete overrides[k]
  Object.assign(overrides, state)
  const { tree, cleanups } = paint(name, props, null)
  for (const c of cleanups) c()
  return tree
}

/**
 * 模拟 React 的重渲染：同一位置的组件实例（按「组件名 + key」的树内路径识别）跨渲染保留 hook 状态，只换 props。
 * useState 初值只在首次渲染生效——「挂载之后才变出来的状态」用单次 render 测不出来（例如先停在 GitHub、再切到 Gitee）。
 * effect 的清理函数像 React 一样留到「依赖变化后重跑之前」或 unmount() 才执行，所以 effect 里发起的异步请求
 * 可以在渲染之后回来更新状态。overrides 只作用于首次渲染。返回 { tree: 首次渲染结果, render(props?), unmount() }。
 */
function mount(name, props, state = {}) {
  for (const k of Object.keys(overrides)) delete overrides[k]
  Object.assign(overrides, state)
  const cache = new Map()
  const api = {
    render: (next) => {
      const tree = paint(name, next || props, cache).tree
      for (const k of Object.keys(overrides)) delete overrides[k]
      return tree
    },
    // 卸载：执行仍挂着的清理函数（停掉轮询等）
    unmount: () => { for (const c of pendingCleanups(cache.values())) c() },
  }
  api.tree = api.render(props)
  return api
}

/** 一批组件实例上仍挂着的 effect 清理函数。 */
function pendingCleanups(instances) {
  const out = []
  for (const inst of instances) for (const slot of inst.hooks) if (slot && typeof slot.cleanup === 'function') out.push(slot.cleanup)
  return out
}

/**
 * 渲染一次并执行 effect。cache 为空 = 每个组件都是新实例（单次渲染）；否则按路径复用实例（重渲染）。
 * 返回 { tree, cleanups }：cleanups 是本次渲染之后仍挂着的清理函数（单次渲染 = 全部，mount 重渲染 = 尚未被执行的）。
 */
function paint(name, props, cache) {
  effects.length = 0
  const touched = new Set()
  let inst = cache && cache.get(name)
  if (!inst) { inst = newInst(name); if (cache) cache.set(name, inst) }
  touched.add(inst)
  current = inst
  inst.cursor = 0 // 重渲染：下标从头数，hooks 槽位沿用
  let node
  try { node = C[name](props) } finally { current = newInst('') }
  const tree = expand(node, cache, [name], touched)
  for (const e of effects) {
    const cleanup = e.fn()
    // 清理函数记回 hook 槽位：依赖变化后重跑之前、或卸载时执行
    e.inst.hooks[e.i] = { deps: e.inst.hooks[e.i].deps, cleanup: typeof cleanup === 'function' ? cleanup : null }
  }
  return { tree, cleanups: pendingCleanups(touched) }
}

function expand(node, cache = null, trail = [], touched = new Set()) {
  if (node === null || node === undefined || typeof node !== 'object') return node
  if (Array.isArray(node)) return node.map((n) => expand(n, cache, trail, touched))
  if (typeof node.type === 'function') {
    // 实例身份 = 树内路径（组件名 + key）：单次渲染每个节点各是一个新实例；mount 重渲染时同一位置复用、保留 hook
    const at = trail.concat(node.type.name + (node.props && node.props.key != null ? '#' + node.props.key : ''))
    const path = at.join('/')
    let inst = cache && cache.get(path)
    if (!inst) { inst = newInst(node.type.name); if (cache) cache.set(path, inst) }
    touched.add(inst)
    const saved = current
    current = inst
    inst.cursor = 0 // 重渲染：下标从头数，hooks 槽位沿用
    let inner
    try { inner = node.type({ ...(node.props || {}), children: node.kids }) } finally { current = saved }
    return { type: node.type.name, props: node.props, kids: [expand(inner, cache, at, touched)] }
  }
  // hidden 的元素不可见：内容按「未渲染」处理（收起的配置区仍挂载，但不该出现在可见文本里）
  if (node.props && node.props.hidden === true) return { type: node.type, props: node.props, kids: [] }
  return { type: node.type, props: node.props || {}, kids: (node.kids || []).map((k) => expand(k, cache, trail, touched)) }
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

test('切到 Gitee 时账号行是原地重渲染：还缺 Client Secret 就必须在红字下方给出填写面板；保存后收起为「应用凭据」开关，可再展开；Secret 失效时面板自己回来', () => {
  const gitee = (over = {}) => ({ appConfigured: true, appSource: 'builtin', defaultRepoName: 'dsh-mm-config-repo', authorized: false, secretConfigured: false, callbackUrl: 'http://127.0.0.1:53198/oauth/callback/gitee', flow: { phase: 'idle' }, ...over })
  const giteeStatus = (over) => status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: gitee(over) })
  const btn = (tree, label) => findNodes(tree, (n) => n.type === 'button' && textsOf(n).join('') === label)[0]
  // 先停在 GitHub（Client ID 内置，不需要应用凭据），再点分段开关切到 Gitee：
  // useState 初值只在首次渲染生效，之后「缺不缺配置」变了，面板必须跟着当前状态走
  const gh = status()
  const m = mount('SyncCard', { ...base, status: gh, eff: gh.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [repo()], 'ScenarioSection:0': [] })
  assert.ok(!audit(m.tree).texts.join(' ').includes(ZH.giteeSecret), 'GitHub 模式没有 Secret 输入')
  const missing = giteeStatus()
  const t2 = m.render({ ...base, status: missing, eff: missing.settings })
  const text2 = assertClean(t2, 'gitee: secret missing').texts.join(' ')
  assert.ok(text2.includes(ZH.secretMissing), '缺 Secret 时有红字提示')
  for (const k of [ZH.giteeSecret, ZH.saveSecret, ZH.giteeSecretHint, ZH.giteeCallback.split('{url}')[0], gitee().callbackUrl]) {
    assert.ok(text2.includes(k), `红字说「请在下方填写」，下方就必须有「${k}」`)
  }
  assert.equal(btn(t2, ZH.loginGitee).props.disabled, true, '没填 Secret 时「登录 Gitee」禁用')
  assert.equal(btn(t2, ZH.appCredentials), undefined, '缺配置时面板常开，没有「应用凭据」开关')
  // 保存成功 → 宿主报已配置：面板自动收起，留开关；「登录 Gitee」可用
  const saved = giteeStatus({ secretConfigured: true })
  const t3 = m.render({ ...base, status: saved, eff: saved.settings })
  const text3 = assertClean(t3, 'gitee: secret saved').texts.join(' ')
  assert.ok(!text3.includes(ZH.secretMissing) && !text3.includes(ZH.saveSecret), '保存后默认收起应用凭据')
  assert.equal(btn(t3, ZH.loginGitee).props.disabled, false, '填了 Secret 后「登录 Gitee」可用')
  assert.equal(btn(t3, ZH.appCredentials).props['aria-expanded'], false)
  // 点开关 → 展开（可重填覆盖，占位说明已保存）；再点 → 收起
  btn(t3, ZH.appCredentials).props.onClick()
  const t4 = m.render({ ...base, status: saved, eff: saved.settings })
  const text4 = assertClean(t4, 'gitee: reopened').texts.join(' ')
  for (const k of [ZH.giteeSecret, ZH.saveSecret]) assert.ok(text4.includes(k), `点开关后应展开并含「${k}」`)
  assert.ok(json(t4).includes(ZH.secretConfigured), '输入框占位应说明已保存')
  assert.equal(btn(t4, ZH.appCredentials).props['aria-expanded'], true)
  btn(t4, ZH.appCredentials).props.onClick()
  assert.ok(!assertClean(m.render({ ...base, status: saved, eff: saved.settings }), 'gitee: closed').texts.join(' ').includes(ZH.saveSecret), '再点开关收起')
  // 收起后 Secret 失效（凭据库记录被清 / 换了应用）：面板必须自己回来，而不是只剩红字
  const lost = giteeStatus()
  const text6 = assertClean(m.render({ ...base, status: lost, eff: lost.settings }), 'gitee: secret lost').texts.join(' ')
  assert.ok(text6.includes(ZH.secretMissing) && text6.includes(ZH.saveSecret), 'Secret 失效时填写面板重新出现')
})

test('切换托管方时配置区按托管方重新挂载：GitHub 下的仓库列表不沿用到 Gitee', () => {
  const gitee = (over = {}) => ({ appConfigured: true, appSource: 'builtin', defaultRepoName: 'dsh-mm-config-repo', authorized: true, secretConfigured: true, user: { login: 'gitee-user', name: 'Gitee User', avatar: '' }, callbackUrl: 'http://127.0.0.1:53198/oauth/callback/gitee', flow: { phase: 'idle' }, ...over })
  // 两边都已登录：GitHub 下仓库列表已加载并展开
  const gh = status({ settings: settings({ repoFullName: '' }) })
  const m = mount('SyncCard', { ...base, status: gh, eff: gh.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [repo()], 'RepoRow:3': true, 'ScenarioSection:0': [] })
  assert.ok(assertClean(m.tree, 'github repos').texts.join(' ').includes(repo().fullName), 'GitHub 下显示 GitHub 的仓库列表')
  // 切到 Gitee：仓库行属于另一个托管方，必须重新读取，而不是沿用 GitHub 的列表
  const gi = status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: gitee() })
  const t2 = m.render({ ...base, status: gi, eff: gi.settings })
  const text2 = assertClean(t2, 'gitee repos').texts.join(' ')
  assert.ok(text2.includes('Gitee User'), 'Gitee 已登录')
  assert.ok(text2.includes(ZH.loadingRepos), '切到 Gitee 后仓库列表重新加载')
  assert.ok(!text2.includes(repo().fullName), 'GitHub 的仓库不应出现在 Gitee 下')
})

/** 可执行的 run（与 SettingsPage 的 run 同约定）：记下 busy 标签，真正跑 job，失败时把原因交给 setNotice 并返回 null。 */
function realRun(labels, setNotice = noop) {
  return async (label, job) => { labels.push(label); try { return await job() } catch (e) { setNotice({ kind: 'err', text: String(e && e.message || e) }); return null } }
}
/** fetch 桩：记录请求，按 URL 给出最小可用的响应（只覆盖登录相关的几个接口）；fail 里登记的接口片段按给定状态 / 响应失败。 */
function stubFetch() {
  const orig = globalThis.fetch
  const calls = []
  const f = {
    calls,
    fail: {}, // { [url 片段]: { status, body } }
    restore: () => { globalThis.fetch = orig },
  }
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url)
    calls.push({ url: u, method: opts.method || 'GET', body: typeof opts.body === 'string' && /json/.test(String((opts.headers || {})['content-type'] || '')) ? JSON.parse(opts.body) : undefined })
    const key = Object.keys(f.fail).find((k) => u.includes(k))
    if (key) return { ok: false, status: f.fail[key].status, headers: { get: () => null }, json: async () => f.fail[key].body }
    let body = {}
    if (u.includes('/oauth/begin')) body = { ok: true, authorizeUrl: 'https://gitee.com/oauth/authorize?client_id=x&state=s-1' }
    if (u.includes('/oauth/status')) body = { authorized: false, flow: { phase: 'pending' } }
    if (u.includes('/oauth/callback')) body = { ok: true, provider: 'gitee', phase: 'authorized' }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => body }
  }
  return f
}
const tick = () => new Promise((r) => setImmediate(r))
const buttonOf = (tree, label) => findNodes(tree, (n) => n.type === 'button' && textsOf(n).join('') === label)[0]
const pendingGitee = () => status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: { appConfigured: true, appSource: 'builtin', defaultRepoName: 'dsh-mm-config-repo', authorized: false, secretConfigured: true, callbackUrl: 'http://127.0.0.1:53198/oauth/callback/gitee', flow: { phase: 'pending' } } })
const PASTED = 'http://127.0.0.1:53198/oauth/callback/gitee?code=c-1&state=s-1'

test('Gitee 等待态：浏览器到不了回调地址（dsh 在另一台机器、经反向代理访问）——说明回调页「无法访问」是正常的，并可把回调地址粘贴回来点「完成登录」/ 回车提交到 POST /oauth/callback', async () => {
  const f = stubFetch()
  try {
    const s = pendingGitee()
    // 本机（回环地址）打开：绿色提示 + 手动完成入口（还没粘贴内容时按钮禁用）
    const local = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    const localText = assertClean(local, 'gitee pending (local)').texts.join(' ')
    for (const k of [ZH.loggingIn, ZH.loopbackHint, ZH.manualCallbackHint, ZH.completeLogin]) assert.ok(localText.includes(k), `等待态应包含「${k}」`)
    assert.ok(!localText.includes(ZH.loopbackHintRemote), '本机打开时不按「远程」提示')
    assert.equal(buttonOf(local, ZH.completeLogin).props.disabled, true, '还没粘贴内容时「完成登录」禁用')
    assert.ok(json(local).includes(ZH.manualCallbackPlaceholder))

    // 经域名 / 反向代理打开：明确说明回调地址指向的是浏览器那台电脑、「无法访问」是正常的
    fakeWindow.location = { hostname: 'dsh.example.com', origin: 'https://dsh.example.com' }
    const remote = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    const remoteText = assertClean(remote, 'gitee pending (remote)').texts.join(' ')
    assert.ok(remoteText.includes(ZH.loopbackHintRemote.replace('{origin}', 'https://dsh.example.com')), '远程打开时应说明回调地址到不了 dsh')
    assert.ok(!remoteText.includes(ZH.loopbackHint), '远程打开时不再说「已在本机等待…会自动登录」')
    for (const k of [ZH.manualCallbackHint, ZH.completeLogin]) assert.ok(remoteText.includes(k), `远程打开时更要有手动完成入口「${k}」`)
    delete fakeWindow.location

    // 粘贴回调地址 → 点「完成登录」/ 在输入框回车 → POST /oauth/callback?provider=gitee，body 里是粘贴的原文
    const labels = []
    const m = mount('SyncCard', { ...base, run: realRun(labels), status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'OAuthLogin:5': PASTED })
    try {
      const click = buttonOf(m.tree, ZH.completeLogin)
      assert.equal(click.props.disabled, false, '粘贴后可点')
      let from = f.calls.length
      click.props.onClick()
      await tick(); await tick()
      const post = f.calls.slice(from).find((c) => c.url.includes('/oauth/callback'))
      assert.deepEqual(post && [post.method, post.url, post.body], ['POST', '/dsh-mm-config/api/oauth/callback?provider=gitee', { callback: PASTED }], '点击后把粘贴的回调地址交给宿主')
      assert.deepEqual(labels, ['oauth-complete'])
      // 回车同样提交；其它按键不提交
      const input = findNodes(m.tree, (n) => n.type === 'input' && n.props.placeholder === ZH.manualCallbackPlaceholder)[0]
      from = f.calls.length
      input.props.onKeyDown({ key: 'Enter', preventDefault() {} })
      await tick(); await tick()
      assert.equal(f.calls.slice(from).filter((c) => c.url.includes('/oauth/callback')).length, 1, '回车也会提交')
      input.props.onKeyDown({ key: 'a', preventDefault() {} })
      await tick()
      assert.equal(f.calls.filter((c) => c.url.includes('/oauth/callback')).length, 2, '其它按键不提交')
      // 宿主完成登录 → 输入框清空（账号行随后由 run 里的 refresh 切到「已登录」）
      assert.equal(buttonOf(m.render(), ZH.completeLogin).props.disabled, true)
    } finally { m.unmount() }

    // 宿主拒绝（比如 state 不一致）：原因显示在提示条上，等待态与输入内容都保留——换新的回调地址即可重试
    f.fail['/oauth/callback'] = { status: 400, body: { error: '这个回调不属于当前这次登录（state 不一致）' } }
    const notices = []
    const m2 = mount('SyncCard', { ...base, run: realRun([], (n) => notices.push(n)), status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'OAuthLogin:5': PASTED })
    try {
      buttonOf(m2.tree, ZH.completeLogin).props.onClick()
      await tick(); await tick()
      assert.deepEqual(notices.map((n) => `${n.kind}:${n.text}`), ['err:这个回调不属于当前这次登录（state 不一致）'], '宿主拒绝的原因显示在提示条上')
      const again = m2.render()
      const againText = assertClean(again, 'gitee pending after rejected').texts.join(' ')
      assert.ok(againText.includes(ZH.loggingIn) && againText.includes(ZH.completeLogin), '仍处于等待态，可换新的回调地址重试')
      assert.equal(buttonOf(again, ZH.completeLogin).props.disabled, false, '输入的内容保留')
      // 宿主还是升级前加载的旧代码（没有这个接口 → 404）：说清楚要重启 dsh，而不是一句「not found」
      f.fail['/oauth/callback'] = { status: 404, body: { error: 'not found' } }
      buttonOf(again, ZH.completeLogin).props.onClick()
      await tick(); await tick()
      assert.equal(notices.length, 2)
      assert.deepEqual([notices[1].kind, notices[1].text], ['err', ZH.manualCallbackNeedsRestart])
    } finally { m2.unmount() }
  } finally { delete fakeWindow.location; f.restore() }
})

test('Gitee 等待态（页面刷新后授权页地址会丢）：向宿主取回授权页地址，「打开 Gitee 授权页」按钮恢复；GitHub 走设备码不需要', async () => {
  const f = stubFetch()
  try {
    const s = pendingGitee()
    const m = mount('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    try {
      const resume = f.calls.find((c) => c.url === '/dsh-mm-config/api/oauth/begin?provider=gitee&resume=1')
      assert.deepEqual(resume && [resume.method, resume.body], ['POST', {}], '进行中时向宿主取回授权页地址（resume 不发起新流程）')
      assert.equal(buttonOf(m.tree, ZH.openGitee), undefined, '取回前没有「打开授权页」按钮')
      await tick()
      assert.ok(buttonOf(m.render(), ZH.openGitee), '取回后按钮出现')
      assert.equal(f.calls.filter((c) => c.url.includes('/oauth/begin')).length, 1, '重渲染不重复请求')
    } finally { m.unmount() }
    // GitHub 等待态：设备码就在状态里，不走这条恢复路径
    const ghPending = status({ github: { ...status().github, authorized: false, flow: { phase: 'pending', userCode: 'ABCD-1234', verificationUri: 'https://github.com/login/device', expiresAt: Date.now() + 600000 } } })
    const m2 = mount('SyncCard', { ...base, status: ghPending, eff: ghPending.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    try {
      assert.ok(assertClean(m2.tree, 'github pending').texts.join(' ').includes('ABCD-1234'))
      assert.equal(f.calls.filter((c) => c.url.includes('resume=1')).length, 1, '只有 Gitee 需要取回授权页地址')
    } finally { m2.unmount() }
  } finally { f.restore() }
})
