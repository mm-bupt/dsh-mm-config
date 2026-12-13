/**
 * 客户端组件离线渲染冒烟测试。
 *
 * 用一个极简 hooks 运行时替代 react：useState 按「组件名:hook 序号」从 overrides 注入初始值，
 * useEffect 收集后执行一次（并执行其清理函数）。目的：让每个组件在各种状态分支（未登录 /
 * 设备码 / 已登录 / 仓库下拉各态 / 分支列表、新建展开、闸门、预览 / 标题行各状态）下都真正渲染一遍，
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
/** 模块里的 navigator / document：用例可按需替换（剪切板、下载、execCommand 等浏览器能力）。 */
const fakeNavigator = {}
const fakeDocumentEl = {}
const mod = { exports: {} }
new Function('require', 'module', 'exports', 'window', 'navigator', 'document', src)(fakeRequire, mod, mod.exports, fakeWindow, fakeNavigator, fakeDocumentEl)

const C = mod.exports.__components
assert.ok(C && C.SettingsPage && C.SyncCard && C.RepoRow && C.BranchSection, '__components 应导出')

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
const settings = (over = {}) => ({ mode: 'github', repoUrl: 'https://github.com/octocat/dsh-mm-config-repo.git', repoFullName: 'octocat/dsh-mm-config-repo', repoPrivate: true, branch: 'main', gitBinary: 'git', githubClientId: '', ...over })
const status = (over = {}) => ({
  instanceId: 'home-abcd1234',
  dshHome: '/tmp/x/.dsh',
  gitAvailable: true,
  repoDir: '/tmp/x/.dsh/dsh-mm-config/repo',
  repoExists: true,
  settings: settings(),
  branch: 'main',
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

test('SettingsPage：status 未加载 / 已加载；busy 时显示转圈提示；不含已移除的备份/导入/范围卡片', () => {
  assertClean(render('SettingsPage', { t }), 'SettingsPage(null)')
  const treeA = render('SettingsPage', { t }, { 'SettingsPage:0': status() })
  const a = assertClean(treeA, 'SettingsPage(status)')
  assert.ok(json(treeA).includes('dmmc-spin'), '样式应含转圈 keyframes')
  assert.equal(C.BackupCard, undefined)
  assert.equal(C.ImportCard, undefined)
  assert.equal(C.ScopeCard, undefined)
  const pageText = a.texts.join(' ')
  assert.ok(pageText.includes(ZH.overview) && pageText.includes(ZH.sync))
  for (const removed of ['备份与导出', '导入备份', '备份范围']) assert.ok(!pageText.includes(removed), `页面不应包含「${removed}」`)
  // 「在另一个设备应用」卡片位于概览与云同步之后，含导出 / 导入配置入口
  assert.ok(pageText.includes(ZH.transferTitle) && pageText.includes(ZH.transferExport) && pageText.includes(ZH.transferImportToggle), '概览与云同步下方应有「在另一个设备应用」卡片')
  assert.ok(pageText.indexOf(ZH.transferTitle) > pageText.indexOf(ZH.sync), '「在另一个设备应用」排在云同步卡片之后')
  const b = assertClean(render('SettingsPage', { t }, { 'SettingsPage:0': status(), 'SettingsPage:2': 'push' }), 'SettingsPage(busy)')
  const busyText = b.texts.join(' ')
  assert.ok(busyText.includes(ZH.busyPrefix) && busyText.includes(ZH.busyPush), 'busy 时应显示“正在执行：推送到云端”')
})

test('SyncBadge：未配置 / 检查中 / 已同步 / 未同步 / 尚未同步 / 失败', () => {
  const cases = [
    [{ ready: false }, ZH.stUnconfigured],
    [{ ready: true, sync: null }, ZH.stLoading],
    [{ ready: true, sync: { loading: true } }, ZH.stLoading],
    [{ ready: true, sync: { synced: true, branch: 'main', added: [], changed: [], removed: [] } }, ZH.stSynced.replace('{name}', 'main')],
    [{ ready: true, sync: { synced: false, neverPushed: true, branch: 'main', added: ['a'], changed: [], removed: [] } }, ZH.stNever],
    [{ ready: true, sync: { synced: false, neverPushed: false, branch: 'main', added: ['a'], changed: ['b'], removed: ['c'] } }, ZH.stDiff.replace('{n}', '3')],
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
  for (const k of [ZH.syncMode, ZH.modeOff, ZH.modeGithub, ZH.modeUrl, ZH.account, ZH.repo, ZH.branch]) assert.ok(textB.includes(k), `配置区应含「${k}」`)
  assert.ok(!textB.includes('应用场景'), '配置区不应再出现「应用场景」')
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
  const treeD = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: true, branch: 'main', added: [], changed: [], removed: [] }, 'SyncCard:3': { branch: 'main', total: 1, plan: [{ path: 'settings.yaml', action: 'overwrite', size: 1 }] } })
  assertClean(treeD, 'restore drawer')
  assert.ok(audit(treeD).texts.join(' ').includes(ZH.confirmPull))
  // URL 模式
  const u = status({ settings: settings({ mode: 'url', repoFullName: '', repoUrl: 'https://git.example.com/a/b.git' }) })
  assertClean(render('SyncCard', { ...base, status: u, eff: u.settings }, { 'SyncCard:0': true }), 'url mode config')
})

test('SyncCard：标题行第三个按钮是「智能合并」（在推送 / 恢复之后）——两侧都有改动才可点；已一致 / 云端未推送 / 宿主不支持时禁用并说明原因', () => {
  const s = status()
  // hooks: 0 open, 1 sync, 2 seq, 3 restorePlan
  const syncDiff = { synced: false, neverPushed: false, branch: 'main', added: ['a'], changed: ['b'], removed: [] }
  const treeDiff = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': syncDiff })
  const diff = assertClean(treeDiff, 'merge enabled')
  assert.deepEqual(diff.buttons.map((b) => b.join('')).slice(0, 5), [ZH.pushNow, ZH.pullNow, ZH.mergeNow, '⟳', '▸'], '顺序：推送 → 恢复 → 智能合并 → ⟳ → 配置开关')
  const on = buttonOf(treeDiff, ZH.mergeNow)
  assert.equal(on.props.disabled, false, '两侧都有改动时可点')
  assert.equal(on.props.title, ZH.mergeTitle)
  const block = (sync, over, expected) => {
    const st = status(over)
    const tree = render('SyncCard', { ...base, status: st, eff: st.settings }, { 'SyncCard:0': false, 'SyncCard:1': sync })
    assertClean(tree, 'merge blocked')
    const b = buttonOf(tree, ZH.mergeNow)
    assert.equal(b.props.disabled, true, `应禁用：${expected}`)
    assert.ok(String(b.props.title).includes(expected), `悬停应说明原因：${expected}（实际：${b.props.title}）`)
  }
  block({ synced: true, branch: 'main', added: [], changed: [], removed: [] }, {}, ZH.mergeSynced)
  block({ synced: false, neverPushed: true, branch: 'main', added: ['a'], changed: [], removed: [] }, {}, ZH.mergeNever)
  block({ loading: true }, {}, ZH.mergeTitle)
  block(syncDiff, { merge: { supported: false, reason: '宿主没有 tools 服务', sessions: 0 } }, '宿主没有 tools 服务')
  // 老版本宿主的 /status 没有 merge 字段：按可用处理
  const legacy = status({ merge: undefined })
  const treeLegacy = render('SyncCard', { ...base, status: legacy, eff: legacy.settings }, { 'SyncCard:0': false, 'SyncCard:1': syncDiff })
  assertClean(treeLegacy, 'legacy status')
  assert.equal(buttonOf(treeLegacy, ZH.mergeNow).props.disabled, false)
})

test('智能合并：点按钮先弹窗确认「会新建会话」（取消不发起）→ POST /merge/begin（带会话标题）→ 跳转到宿主返回的会话；404 提示重启；409 原样说明；跳转不了时告诉用户去哪找', async () => {
  const f = stubFetch()
  const opened = []
  const confirms = []
  const origConfirm = globalThis.confirm
  const setOpen = mod.exports.__setOpenSessionImpl
  try {
    const s = status({ merge: { supported: true, reason: null, sessions: 0 } })
    const notices = []
    const labels = []
    f.respond['/sync/check'] = { synced: false, neverPushed: false, branch: 'main', added: ['settings.yaml'], changed: [], removed: ['skills/x/SKILL.md'] }
    // 0) 取消弹窗：不发起 /merge/begin
    f.respond['/merge/begin'] = { ok: true, sessionId: 'session-merge-9', branch: 'main' }
    setOpen(async (id) => { opened.push(id); return true })
    globalThis.confirm = (msg) => { confirms.push(msg); return false }
    const m0 = mount('SyncCard', { ...base, run: realRun(labels, (n) => notices.push(n)), setNotice: (n) => notices.push(n), status: s, eff: s.settings }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(m0.render(), ZH.mergeNow).props.onClick()
      assert.equal(confirms.length, 1, '点智能合并应弹窗确认')
      assert.ok(confirms[0].includes('新建') && confirms[0].includes('会话') && confirms[0].includes('main'), '弹窗应明确说明会新建会话与对应分支')
      assert.equal(f.calls.filter((c) => c.url === '/dsh-mm-config/api/merge/begin').length, 0, '取消确认时不应发起合并')
    } finally { m0.unmount() }
    // 1) 确认弹窗 → 成功：会话标题 = 合并配置 · 分支 · 月-日 时:分；跳转用到的是宿主返回的 sessionId
    globalThis.confirm = (msg) => { confirms.push(msg); return true }
    const m = mount('SyncCard', { ...base, run: realRun(labels, (n) => notices.push(n)), setNotice: (n) => notices.push(n), status: s, eff: s.settings }, { 'SyncCard:0': false })
    try {
      await tick(); await tick() // 等标题行的同步状态检查回来（之前按钮是禁用的）
      const click = buttonOf(m.render(), ZH.mergeNow)
      assert.equal(click.props.disabled, false)
      await click.props.onClick()
      const post = f.calls.find((c) => c.url === '/dsh-mm-config/api/merge/begin')
      assert.equal(post && post.method, 'POST')
      assert.match(post.body.title, /^合并配置 · main · \d{2}-\d{2} \d{2}:\d{2}$/, '会话标题：合并配置 · 分支 · 月-日 时:分')
      assert.deepEqual(labels, ['merge'], '执行期间 busy 标签是 merge（显示“正在执行：准备智能合并”）')
      assert.deepEqual(opened, ['session-merge-9'], '跳转到宿主创建的合并会话')
      assert.deepEqual(notices.map((n) => n.text), [ZH.mergeStarted])
    } finally { m.unmount() }
    // 2) 宿主是升级前的旧代码（没有这个接口 → 404）：提示重启 dsh，不跳转
    f.fail['/merge/begin'] = { status: 404, body: { error: 'not found' } }
    const n2 = []
    const m2 = mount('SyncCard', { ...base, run: realRun([], (n) => n2.push(n)), setNotice: (n) => n2.push(n), status: s, eff: s.settings }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(m2.render(), ZH.mergeNow).props.onClick()
      assert.deepEqual(n2.map((n) => [n.kind, n.text]), [['err', ZH.mergeNeedsRestart]])
      assert.equal(opened.length, 1, '404 时不跳转')
    } finally { m2.unmount() }
    // 3) 宿主判定无需合并（409）：原因（该点哪个按钮）原样显示
    f.fail['/merge/begin'] = { status: 409, body: { error: '云端自本机上次同步（v1）之后没有变化，无需合并：直接「推送」即可。', code: 'MERGE_NOT_NEEDED', reason: 'remote-unchanged' } }
    const n3 = []
    const m3 = mount('SyncCard', { ...base, run: realRun([], (n) => n3.push(n)), setNotice: (n) => n3.push(n), status: s, eff: s.settings }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(m3.render(), ZH.mergeNow).props.onClick()
      assert.deepEqual(n3.map((n) => [n.kind, n.text]), [['err', '云端自本机上次同步（v1）之后没有变化，无需合并：直接「推送」即可。']])
    } finally { m3.unmount() }
    // 4) 会话建好了但跳转不了（宿主没有 uiWorkspace 服务 / 列表里还找不到它）：告诉用户去「未分组」里找
    delete f.fail['/merge/begin']
    setOpen(async () => false)
    const n4 = []
    const m4 = mount('SyncCard', { ...base, run: realRun([], (n) => n4.push(n)), setNotice: (n) => n4.push(n), status: s, eff: s.settings }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(m4.render(), ZH.mergeNow).props.onClick()
      assert.deepEqual(n4.map((n) => [n.kind, n.text]), [['err', ZH.mergeOpenFailed.replace('{id}', 'session-merge-9')]])
    } finally { m4.unmount() }
  } finally { globalThis.confirm = origConfirm; setOpen(null); f.restore() }
})

test('智能合并的跳转（apply 接上宿主服务）：列表里还没有这个会话时拉一次列表再重试；一直找不到 / 没有服务 / 别的错误 → 如实返回失败', async () => {
  const f = stubFetch()
  const setOpen = mod.exports.__setOpenSessionImpl
  try {
    f.respond['/merge/begin'] = { ok: true, sessionId: 'session-merge-9' }
    f.respond['/sync/check'] = { synced: false, neverPushed: false, branch: 'main', added: ['settings.yaml'], changed: [], removed: [] }
    const s = status({ merge: { supported: true, reason: null, sessions: 0 } })
    /** 用假的客户端 Context 调真实的 apply()：uiWorkspace.openSession 前 failTimes 次报 unknown session。 */
    const wire = ({ failTimes = 0, error, withUi = true }) => {
      const calls = { open: 0, refresh: 0 }
      let left = failTimes
      mod.exports.apply({
        effect: (fn) => fn(),
        slots: { inject: (_key, factory) => factory(), register: () => () => {} },
        get: (name) => {
          if (name === 'uiWorkspace' && withUi) return { openSession: () => { calls.open++; if (left-- > 0) throw new Error(error || 'sessions.retain: unknown session session-merge-9') } }
          if (name === 'sessions') return { refresh: async () => { calls.refresh++ } }
          return null
        },
      })
      return calls
    }
    const click = async (calls) => {
      const notices = []
      const push = (n) => notices.push(n)
      const m = mount('SyncCard', { ...base, run: realRun([], push), setNotice: push, status: s, eff: s.settings }, { 'SyncCard:0': false })
      try {
        await tick(); await tick()
        await buttonOf(m.render(), ZH.mergeNow).props.onClick()
        return notices.map((n) => [n.kind, n.text])
      } finally { m.unmount() }
    }
    // 1) 前两次列表里还没有它：拉一次列表，第三次打开成功
    const c1 = wire({ failTimes: 2 })
    assert.deepEqual(await click(c1), [['ok', ZH.mergeStarted]])
    assert.deepEqual(c1, { open: 3, refresh: 1 }, '拉一次列表后重试，直到打开成功')
    // 2) 始终找不到：重试几次后放弃，如实告诉用户去「未分组」里找（不抛错）
    const c2 = wire({ failTimes: Infinity })
    assert.deepEqual(await click(c2), [['err', ZH.mergeOpenFailed.replace('{id}', 'session-merge-9')]])
    assert.equal(c2.open, 6)
    assert.equal(c2.refresh, 1)
    // 3) 别的错误（不是「还没找到」）：不重试，按跳转失败处理
    const c3 = wire({ failTimes: Infinity, error: 'layout is disposed' })
    assert.deepEqual((await click(c3))[0][0], 'err')
    assert.deepEqual(c3, { open: 1, refresh: 0 })
    // 4) 宿主没有 uiWorkspace 服务：一次都不试
    const c4 = wire({ withUi: false })
    assert.ok((await click(c4))[0][1].includes(ZH.mergeOpenFailed.split('{id}')[0]))
    assert.deepEqual(c4, { open: 0, refresh: 0 })
  } finally { setOpen(null); f.restore() }
})

test('Overview：分别列出「同步版本」「版本时间」「最新版本时间」「刷新时间」；旧记录缺 versionAt 时从标签兜底；同步检查结果实时更新最新版本时间与刷新时间', () => {
  const versionAt = '2026-12-11T10:00:00.000Z'
  const latestAt = '2026-12-11T14:05:00.000Z'
  const refreshedAt = Date.parse('2026-12-11T14:39:20.000Z')
  const s = status({
    lastSync: { kind: 'pull', branch: 'main', repo: settings().repoUrl, commit: 'abc1234567', tag: 'dsh-mm-config/main/v20261211-100000', versionAt, at: '2026-12-11T11:00:00.000Z' },
    remoteLatestAt: latestAt,
    lastRefreshedAt: refreshedAt,
  })
  const tree = render('Overview', { ...base, status: s })
  const a = assertClean(tree, 'synced version')
  const text = a.texts.join(' ')
  assert.ok(text.includes(ZH.syncVersion) && text.includes('dsh-mm-config/main/v20261211-100000'), '应显示同步标签')
  assert.ok(text.includes(ZH.versionTime) && text.includes(new Date(versionAt).toLocaleString()), '应单独显示版本时间')
  assert.ok(text.includes(ZH.latestVersionTime) && text.includes(new Date(latestAt).toLocaleString()), '应单独显示最新版本时间')
  assert.ok(text.includes(ZH.refreshTime) && text.includes(new Date(refreshedAt).toLocaleString()), '应单独显示刷新时间')
  // 检查 <dd> 逐项对应：同步版本 / 版本时间 / 最新版本时间 / 刷新时间
  const dds = findNodes(tree, (n) => n.type === 'dd').map((n) => textsOf(n).join(''))
  assert.equal(dds[2], 'dsh-mm-config/main/v20261211-100000', '同步版本行只显示版本号')
  assert.equal(dds[3], new Date(versionAt).toLocaleString(), '版本时间行显示本机当前版本创建时间')
  assert.equal(dds[4], new Date(latestAt).toLocaleString(), '最新版本时间行显示远端最新版本时间')
  assert.equal(dds[5], new Date(refreshedAt).toLocaleString(), '刷新时间行显示从远端查询刷新的时间')
  // SyncCard 实时传入的新同步检查结果覆盖展示
  const newerLatest = '2026-12-11T15:00:00.000Z'
  const newerRefresh = Date.parse('2026-12-11T15:01:00.000Z')
  const liveDds = findNodes(render('Overview', { ...base, status: s, sync: { branch: 'main', synced: false, neverPushed: false, remoteHeadAt: newerLatest, refreshedAt: newerRefresh } }), (n) => n.type === 'dd').map((n) => textsOf(n).join(''))
  assert.equal(liveDds[4], new Date(newerLatest).toLocaleString(), '实时同步检查应更新最新版本时间')
  assert.equal(liveDds[5], new Date(newerRefresh).toLocaleString(), '实时同步检查应更新刷新时间')
  // 兼容旧 state.lastSync（没有 versionAt 字段）：从标签里的 UTC 时间戳兜底解析
  const legacy = status({ lastSync: { kind: 'push', branch: 'main', repo: settings().repoUrl, commit: 'abc1234567', tag: 'dsh-mm-config/main/v20261211-100000', at: '2026-12-11T11:00:00.000Z' } })
  const legacyDds = findNodes(render('Overview', { ...base, status: legacy }), (n) => n.type === 'dd').map((n) => textsOf(n).join(''))
  assert.equal(legacyDds[3], new Date(versionAt).toLocaleString(), '无 versionAt 时应从标签解析版本时间')
  assert.equal(legacyDds[4], '—', '未从远端查询到版本时最新版本时间为 —')
  assert.equal(legacyDds[5], ZH.never, '从未从远端刷新时刷新时间为「从未」')
  // 记录属于别的分支：不适用
  const other = status({ lastSync: { ...s.lastSync, branch: 'release/work' } })
  assert.ok(assertClean(render('Overview', { ...base, status: other }), 'other branch').texts.join(' ').includes(ZH.noSyncVersion))
  // 标签没打上：显示短提交号 + 原因，仍展示版本时间、最新版本时间与刷新时间
  const failed = status({ lastSync: { ...s.lastSync, tag: null, tagError: 'git push: boom' }, remoteLatestAt: latestAt, lastRefreshedAt: refreshedAt })
  const failedText = assertClean(render('Overview', { ...base, status: failed }), 'tag failed').texts.join(' ')
  assert.ok(failedText.includes('abc1234') && failedText.includes(ZH.syncTagFailed.replace('{err}', 'git push: boom')))
  assert.ok(failedText.includes(new Date(versionAt).toLocaleString()) && failedText.includes(new Date(latestAt).toLocaleString()) && failedText.includes(new Date(refreshedAt).toLocaleString()))
  // 从没同步过 / 没配置同步
  assert.ok(assertClean(render('Overview', { ...base, status: status() }), 'never').texts.join(' ').includes(ZH.noSyncVersion))
  const off = status({ settings: settings({ mode: '', repoFullName: '', repoUrl: '' }) })
  assert.ok(!assertClean(render('Overview', { ...base, status: off }), 'mode off').texts.join(' ').includes(ZH.noSyncVersion))
  // 智能合并的最近结果带阶段；找不到 git 时的路径输入行也能渲染（busy 由 props 传入）
  const merged = status({ lastResult: { kind: 'merge', phase: 'sync', ok: true, at: '2026-12-11T14:39:20.000Z', branch: 'main' }, gitAvailable: false })
  const mergedText = assertClean(render('Overview', { ...base, status: merged, busy: '' }), 'merge result').texts.join(' ')
  assert.ok(mergedText.includes('⇉') && mergedText.includes('同步'))
  assert.ok(mergedText.includes(ZH.gitPath), '找不到 git 时显示路径输入行')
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
  // 嵌套 hooks：RepoRow:0 repos；BranchSection:0 list
  const s = status()
  const tree = assertClean(render('GithubConfig', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': [], 'BranchSection:0': [] }), 'config authorized')
  const text = tree.texts.join(' ')
  for (const k of ['The Octocat', ZH.repo, ZH.branch]) assert.ok(text.includes(k), `应包含「${k}」`)
  assert.deepEqual(tree.buttons[tree.buttons.length - 1], [ZH.logout], '最后一个按钮应是退出登录（在仓库 / 分支之后）')
  assert.equal(tree.buttons.filter((b) => b.join(' ') === ZH.logout).length, 1, '退出登录只出现一次')
  assert.ok(!text.includes(ZH.appMissing) && !text.includes(ZH.clientId), '内置 Client ID 可用时不出现 OAuth 配置')
  const out = status({ github: { ...status().github, authorized: false, flow: { phase: 'idle' } } })
  const t2 = assertClean(render('GithubConfig', { ...base, status: out, eff: out.settings }), 'config signed out')
  assert.ok(!t2.texts.includes(ZH.logout) && !t2.buttons.some((b) => b.includes(ZH.logout)), '未登录时没有退出登录')
  assert.ok(t2.texts.join(' ').includes(ZH.stepLogin), '未选仓库时显示步骤引导')
})

test('RepoRow：不显示仓库数量；仓库信息都在同一行内；可输入筛选、列表末项恒为「＋ 新建」；已有仓库 → 使用', () => {
  // hooks: 0 repos, 1 pick, 2 isPrivate, 3 listOpen, 4 inputRef
  const s = status()
  const free = settings({ repoFullName: '' })
  const treeL = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': null })
  assertClean(treeL, 'loading')
  assert.ok(json(treeL).includes('dmmc-spin'), '加载中应转圈')

  const list = [repo(), repo({ fullName: 'octocat/public', name: 'public', private: false }), repo({ fullName: 'octocat/notes', name: 'notes' })]
  // 正常态（已选仓库）：输入框 + 私有徽标 + 使用该仓库按钮都在同一行（dmmc-repo-row），无第二行，且不显示「N 个仓库」
  const steadyTree = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': list })
  const steady = assertClean(steadyTree, 'steady single row')
  const steadyText = steady.texts.join(' ')
  assert.ok(!/\d+\s*个仓库/.test(steadyText), '不应显示「N 个仓库」')
  const repoRows = findNodes(steadyTree, (n) => n.type === 'div' && typeof n.props.className === 'string' && n.props.className.includes('dmmc-combo-row'))
  assert.equal(repoRows.length, 1, '应有单一仓库信息行')
  assert.equal(findNodes(steadyTree, (n) => n.type === 'div' && n.props.className === 'dmmc-col').length, 0, '正常态不应拆成两行')
  const rowText = audit(repoRows[0]).texts.join(' ')
  assert.ok(rowText.includes(ZH.privateBadge) && rowText.includes(ZH.useRepo), '私有徽标与使用按钮应与输入框在同一行')

  // 输入框文字 = 当前仓库；列表展开时显示全部（带私有 / 公开徽标），末项是「新建其它仓库…」（名字已存在，不提供同名新建）
  const openTree = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': list, 'RepoRow:3': true })
  const open = assertClean(openTree, 'list open')
  const openText = open.texts.join(' ')
  for (const k of ['octocat/dsh-mm-config-repo', 'octocat/public', 'octocat/notes', ZH.privateBadge, ZH.publicBadge, `＋ ${ZH.repoNewOther}`]) assert.ok(openText.includes(k), `应包含「${k}」`)
  assert.ok(!openText.includes(ZH.createAs.split('{name}')[0]), '名字已存在时末项不是同名新建')
  assert.ok(!/\d+\s*个仓库/.test(openText), '列表展开时也不显示仓库数量')
  const openJson = json(openTree)
  assert.ok(openJson.includes('"role":"listbox"') && openJson.includes('"aria-expanded":true'))
  assert.ok(open.buttons.some((b) => b.includes(ZH.useRepo)), '已有仓库应有「使用该仓库」（当前已配置 → 禁用）')
  assert.ok(openJson.includes('"disabled":true'), '当前同步仓库的「使用该仓库」应禁用')

  // 输入即筛选（不区分大小写、子串）：'CAT/PU' → 只剩 octocat/public，不显示「1 / 3 个仓库」
  const filtered = assertClean(render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'CAT/PU', 'RepoRow:3': true }), 'filtered')
  const fText = filtered.texts.join(' ')
  assert.ok(fText.includes('octocat/public') && !fText.includes('octocat/notes'), '应按输入过滤')
  assert.ok(!/\d+\s*个仓库/.test(fText), '筛选时也不显示仓库数量')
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
  // 已有仓库 → 徽标 + 可用的「使用该仓库」在同一行
  const useTree = render('RepoRow', { ...base, status: s, eff: free }, { 'RepoRow:0': list, 'RepoRow:1': 'octocat/public' })
  const use = assertClean(useTree, 'use public')
  assert.ok(use.texts.join(' ').includes(ZH.publicBadge) && use.buttons.some((b) => b.includes(ZH.useRepo)))
  assert.ok(!json(useTree).match(/"disabled":true[^}]*}|"className":"dmmc-btn dmmc-btn-primary"[^}]*"disabled":true/), '未配置时「使用该仓库」应可用')
  // 列表默认收起
  assert.ok(!json(useTree).includes('"role":"listbox"'), '未聚焦时列表应收起')
})

test('BranchSection：与仓库行同款单行组合框——输入筛选、列表末项恒为「＋ 新建」；已有分支 → 使用该分支；不存在的名字可直接创建；闸门与预览', () => {
  // hooks: 0 list, 1 pick, 2 listOpen, 3 preview, 4 discard, 5 gate, 6 pendingAction, 7 from, 8 inputRef
  const s = status()
  const list = [
    { name: 'main', current: true, hasRemote: true },
    { name: 'work', current: false, hasRemote: false },
    { name: 'release/v1', current: false, hasRemote: true },
  ]
  // 加载中：单行内转圈
  const treeL = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': null })
  assertClean(treeL, 'loading')
  assert.ok(json(treeL).includes('dmmc-spin') && audit(treeL).texts.join(' ').includes(ZH.busyBranches))

  // 正常态（当前分支 main）：单行 dmmc-combo-row、无 dmmc-col、「使用该分支」禁用、列表默认收起
  const steadyTree = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list })
  const steady = assertClean(steadyTree, 'steady')
  const steadyText = steady.texts.join(' ')
  assert.ok(steadyText.includes(ZH.branch) && steadyText.includes(ZH.useBranch))
  assert.ok(!steadyText.includes('应用场景') && !steadyText.includes('当前场景'), '不应出现应用场景文案')
  assert.equal(findNodes(steadyTree, (n) => n.type === 'div' && typeof n.props.className === 'string' && n.props.className.includes('dmmc-combo-row')).length, 1, '应有单一分支信息行')
  assert.equal(findNodes(steadyTree, (n) => n.type === 'div' && n.props.className === 'dmmc-col').length, 0, '正常态不应拆成多行')
  assert.ok(!json(steadyTree).includes('"role":"listbox"'), '未聚焦时下拉应收起')
  assert.equal(buttonOf(steadyTree, ZH.useBranch).props.disabled, true, '已是当前分支时「使用该分支」应禁用')

  // 下拉展开：显示全部分支（含「当前」/「尚未推送」徽标），末项是「＋ 新建其它分支…」
  const openTree = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:2': true })
  const open = assertClean(openTree, 'list open')
  const openText = open.texts.join(' ')
  for (const k of ['main', 'work', 'release/v1', ZH.currentBadge, ZH.noRemote, `＋ ${ZH.branchNewOther}`]) assert.ok(openText.includes(k), `应包含「${k}」`)
  assert.ok(!openText.includes(ZH.createAs.split('{name}')[0]), '名字已存在时末项不是同名新建')
  assert.ok(json(openTree).includes('"role":"listbox"') && json(openTree).includes('"aria-expanded":true'))

  // 输入筛选（不区分大小写、子串）：'REL' → 只剩 release/v1，末项是「＋ 新建「REL」」，展开时不显示新建面板
  const filtered = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'REL', 'BranchSection:2': true }), 'filtered')
  const fText = filtered.texts.join(' ')
  assert.ok(fText.includes('release/v1') && !fText.includes('work'), '应按输入过滤')
  assert.ok(fText.includes(`＋ ${ZH.createAs.replace('{name}', 'REL')}`), '筛选后末项是「新建「输入的名字」」')
  assert.ok(!fText.includes(ZH.createBranchBtn), '下拉展开时不显示新建面板')

  // 输入不存在的合法分支名（含多段）→ 收起下拉后出现新建面板（基于分支默认当前）
  const createTree = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'feat/demo' })
  const cr = assertClean(createTree, 'create panel')
  const crText = cr.texts.join(' ')
  assert.ok(crText.includes(ZH.branchMissingHint.replace('{name}', 'feat/demo')) && crText.includes(ZH.inheritFrom) && crText.includes(ZH.branchInheritHint))
  assert.ok(cr.buttons.some((b) => b.includes(ZH.createBranchBtn)))
  const fromSel = cr.selects.find((x) => x.values.includes('main') && x.values.includes('work'))
  assert.equal(fromSel.value, 'main', '基于默认当前分支')

  // 输入非法分支名 → 不显示新建面板
  const badName = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'bad name' }), 'invalid name')
  assert.ok(!badName.texts.join(' ').includes(ZH.createBranchBtn), '非法分支名不应出现新建面板')

  // 选中已有非当前分支（work，尚未推送）→ 单行内显示「尚未推送」徽标与可用的「使用该分支」
  const pickWork = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'work' })
  const pw = assertClean(pickWork, 'pick work')
  assert.ok(pw.texts.join(' ').includes(ZH.noRemote))
  assert.equal(buttonOf(pickWork, ZH.useBranch).props.disabled, false, '选中非当前分支时「使用该分支」应可用')
  assert.equal(findNodes(pickWork, (n) => n.type === 'div' && n.props.className === 'dmmc-col').length, 0, '选中已有分支仍保持单行')

  // 闸门 / 预览（有/无配置、放弃）/ 加载失败
  const sync = { synced: false, neverPushed: false, added: ['a'], removed: [], changed: ['b'], localCount: 2, remoteCount: 1 }
  const g = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'work', 'BranchSection:5': { sync } }), 'gate')
  assert.ok(g.texts.join(' ').includes(ZH.unsyncedTitle) && g.buttons.some((x) => x.includes(ZH.gateSync)))
  const preview = { branch: 'work', same: false, unsynced: { ...sync, synced: true }, hasTarget: true, hasBackup: true, total: 2, plan: [{ path: 'settings.yaml', action: 'overwrite', size: 1, warn: null }] }
  const p = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'work', 'BranchSection:3': preview }), 'preview')
  assert.ok(p.texts.join(' ').includes(ZH.confirmSwitch) && p.texts.join(' ').includes(ZH.applyFromBranch.split('{b}')[0]))
  const nb = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'work', 'BranchSection:3': { ...preview, hasBackup: false, plan: null, total: 0 } }), 'preview no backup')
  assert.ok(nb.texts.join(' ').includes(ZH.targetNoBackup))
  assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': list, 'BranchSection:1': 'work', 'BranchSection:3': preview, 'BranchSection:4': true }), 'preview discard')
  const e = assertClean(render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': { error: 'boom' } }), 'list error')
  assert.ok(e.texts.join(' ').includes('boom'))
})

test('其余卡片：URL 模式', () => {
  const s = status({ settings: settings({ mode: 'url', repoFullName: '', repoUrl: 'https://git.example.com/a/b.git' }) })
  assertClean(render('UrlSync', { ...base, status: s, eff: s.settings }), 'UrlSync')
})

test('RefreshPolicy：行名为「刷新」——下拉手动 / 自动刷新（默认自动）；自动时跟「30 分钟刷新」输入框与 ⊗；同行带「更新提醒」复选框（默认不勾选）', async () => {
  // hooks: 0 mins
  assert.equal(ZH.refreshPolicy, '刷新', '行名应为「刷新」')
  const treeOn = render('RefreshPolicy', { ...base, eff: status().settings })
  const on = assertClean(treeOn, 'refresh auto')
  const onText = on.texts.join(' ')
  for (const k of [ZH.refreshPolicy, ZH.refreshManual, ZH.refreshAuto, ZH.refreshEveryMinutes, ZH.notifyRemoteUpdate]) assert.ok(onText.includes(k), `应包含「${k}」`)
  assert.equal(on.selects.length, 1)
  assert.deepEqual(on.selects[0], { value: 'auto', values: ['manual', 'auto'] })
  assert.ok(json(treeOn).includes('"value":"30"'), '间隔输入框默认 30')
  const cbOff = findNodes(treeOn, (n) => n.type === 'input' && n.props.type === 'checkbox')
  assert.equal(cbOff.length, 1, '刷新行应包含「更新提醒」复选框')
  assert.equal(cbOff[0].props.checked, false, '更新提醒默认不勾选')
  const reset = JSON.parse(JSON.stringify(treeOn, (k, v) => (typeof v === 'function' ? undefined : v)))
  const resetBtn = findNodes(reset, (n) => n.type === 'button' && n.props.className === 'dmmc-input-reset')
  assert.equal(resetBtn.length, 1, '输入框内应有一个恢复默认按钮')
  assert.equal(resetBtn[0].props.disabled, true, '已是默认值时 ⊗ 置灰')
  assert.equal(resetBtn[0].props.title, ZH.resetDefault.replace('{n}', '30'))
  const custom = status({ settings: settings({ autoRefresh: true, refreshIntervalMin: 45, notifyRemoteUpdate: true }) })
  const tree45 = render('RefreshPolicy', { ...base, eff: custom.settings })
  assertClean(tree45, 'refresh 45')
  assert.ok(json(tree45).includes('"value":"45"'), '显示已保存的间隔')
  assert.equal(findNodes(tree45, (n) => n.type === 'input' && n.props.type === 'checkbox')[0].props.checked, true, '开启后复选框为勾选状态')
  const r45 = findNodes(JSON.parse(JSON.stringify(tree45, (k, v) => (typeof v === 'function' ? undefined : v))), (n) => n.type === 'button' && n.props.className === 'dmmc-input-reset')
  assert.equal(r45[0].props.disabled, false, '非默认值时 ⊗ 可点')
  const off = status({ settings: settings({ autoRefresh: false, refreshIntervalMin: 10 }) })
  const treeOff = render('RefreshPolicy', { ...base, eff: off.settings })
  const o = assertClean(treeOff, 'refresh manual')
  assert.equal(o.selects[0].value, 'manual')
  assert.ok(!json(treeOff).includes('dmmc-inputwrap'), '手动刷新时不显示间隔输入框')
  assert.ok(!o.texts.join(' ').includes(ZH.refreshEveryMinutes))
  assert.ok(o.texts.join(' ').includes(ZH.notifyRemoteUpdate), '手动刷新时也保留「更新提醒」复选框')
  // 勾选「更新提醒」→ PUT /settings { notifyRemoteUpdate: true } 并同步给全局浮层总线；宿主未重启返回 nothing:true 时明确提示重启
  const f = stubFetch()
  const bus = mod.exports.__updateNoticeBus
  try {
    f.respond['/settings'] = { ok: true }
    bus.sync(false, null)
    const notices = []
    const m = mount('RefreshPolicy', { ...base, run: realRun([], (n) => notices.push(n)), setNotice: (n) => notices.push(n), eff: status().settings })
    try {
      const cb = findNodes(m.tree, (n) => n.type === 'input' && n.props.type === 'checkbox')[0]
      await cb.props.onChange({ target: { checked: true } })
      const put = f.calls.find((c) => c.url === '/dsh-mm-config/api/settings' && c.method === 'PUT')
      assert.deepEqual(put && put.body, { notifyRemoteUpdate: true })
      assert.equal(bus.enabled, true)
      // 宿主尚未重启（旧代码不认 notifyRemoteUpdate → ok:false, nothing:true）→ 提示重启而不是静默无反应
      f.respond['/settings'] = { ok: false, nothing: true, ignored: [] }
      bus.sync(false, null)
      notices.length = 0
      await cb.props.onChange({ target: { checked: true } })
      assert.deepEqual(notices.map((n) => [n.kind, n.text]), [['err', ZH.settingNeedsRestart]])
      assert.equal(bus.enabled, false)
    } finally { m.unmount(); bus.sync(false, null) }
  } finally { f.restore() }
  // 配置区展开时该行出现在模式配置之后
  const cfgTree = render('SyncCard', { ...base, status: status(), eff: status().settings }, { 'SyncCard:0': true, 'RepoRow:0': [], 'BranchSection:0': [] })
  const cfg = assertClean(cfgTree, 'sync config with refresh policy')
  assert.ok(cfg.texts.includes(ZH.refreshPolicy), '配置区应包含刷新行')
})

test('UpdateNoticeOverlay：未开启或无远端更新时不渲染；开启且有更新时显示全局浮层提醒，点「知道了」关闭并通知宿主忽略该提交', async () => {
  const f = stubFetch()
  const bus = mod.exports.__updateNoticeBus
  try {
    f.respond['/status'] = status()
    f.respond['/update-notice/dismiss'] = { ok: true }
    bus.sync(false, null)
    // 关闭或无更新 → null
    assert.equal(render('UpdateNoticeOverlay', { t }, { 'UpdateNoticeOverlay:0': { enabled: false, notice: { repo: 'o/r', branch: 'main', commit: 'abc1234567', total: 2 } } }), null)
    assert.equal(render('UpdateNoticeOverlay', { t }, { 'UpdateNoticeOverlay:0': { enabled: true, notice: null } }), null)
    // 开启且有更新 → 显示标题、分支、短提交号、差异数与「知道了」按钮
    const notice = { repo: 'octocat/dsh-mm-config-repo', branch: 'main', commit: 'abc123456789', total: 3 }
    const tree = render('UpdateNoticeOverlay', { t }, { 'UpdateNoticeOverlay:0': { enabled: true, notice } })
    const a = assertClean(tree, 'update overlay')
    const text = a.texts.join(' ')
    assert.ok(text.includes(ZH.remoteUpdateTitle) && text.includes('main') && text.includes('abc1234') && text.includes('3'))
    // 点击「知道了」→ 立即清总线并 POST /update-notice/dismiss
    bus.sync(true, notice)
    buttonOf(tree, ZH.dismiss).props.onClick()
    await tick()
    assert.equal(bus.notice, null)
    const post = f.calls.find((c) => c.url === '/dsh-mm-config/api/update-notice/dismiss' && c.method === 'POST')
    assert.deepEqual(post && post.body, { repo: notice.repo, branch: 'main', commit: 'abc123456789' })
    // apply() 应向 shell.overlay 注册浮层槽位
    const slots = []
    mod.exports.apply({
      effect: (fn) => fn(),
      slots: { inject: (key, factory) => { slots.push(key); return factory() }, register: () => () => {} },
      get: () => null,
    })
    assert.ok(slots.includes('shell.overlay'), 'apply 应注册 shell.overlay 浮层槽位')
  } finally { bus.sync(false, null); f.restore() }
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
  const ok = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: true, branch: 'main', added: [], changed: [], removed: [], cachedAt: at } })
  assertClean(ok, 'sync cached')
  assert.ok(json(ok).includes(ZH.lastRefresh.replace('{time}', time)), '标题行 ⟳ 悬停应有上次刷新时间')
  assert.ok(json(ok).includes(ZH.recheck), '悬停仍提示这是重新检查')
  assert.ok(!json(ok).includes('dmmc-note'), '刷新成功时不显示失败提示')
  const bad = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': false, 'SyncCard:1': { synced: false, neverPushed: false, branch: 'main', added: ['a'], changed: [], removed: [], cachedAt: at, refreshError: 'boom' } })
  assertClean(bad, 'sync stale')
  assert.ok(json(bad).includes(ZH.lastRefreshFailed.replace('{time}', time).replace('{err}', 'boom')), '刷新失败时应说明显示的是更早的结果')
  // 仓库行 / 分支行不再各有 ⟳：整张卡片只有标题行那一个，点它同时刷新三者
  const repoTree = render('RepoRow', { ...base, status: s, eff: s.settings }, { 'RepoRow:0': [repo()], 'RepoRow:1': 'octocat/dsh-mm-config-repo' })
  assertClean(repoTree, 'repo row')
  assert.ok(!json(repoTree).includes('⟳'), '仓库行不应再有 ⟳')
  const sc = render('BranchSection', { ...base, status: s, eff: s.settings }, { 'BranchSection:0': [{ name: 'main', current: true, hasRemote: true }] })
  assertClean(sc, 'branches row')
  assert.ok(!json(sc).includes('⟳'), '分支行不应再有 ⟳')
  const whole = render('SyncCard', { ...base, status: s, eff: s.settings }, { 'SyncCard:0': true, 'SyncCard:1': { synced: true, branch: 'main', added: [], changed: [], removed: [], cachedAt: at }, 'RepoRow:0': [repo()], 'BranchSection:0': [] })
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
  const tin = render('SyncCard', { ...base, status: inS, eff: inS.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [], 'BranchSection:0': [] })
  const tinA = assertClean(tin, 'gitee in')
  const tinText = tinA.texts.join(' ')
  for (const k of ['The Octocat', ZH.tokenAutoRenew, ZH.logout, ZH.repo, ZH.branch, ZH.refreshPolicy]) assert.ok(tinText.includes(k), `应包含「${k}」`)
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
  const m = mount('SyncCard', { ...base, status: gh, eff: gh.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [repo()], 'BranchSection:0': [] })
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
  const m = mount('SyncCard', { ...base, status: gh, eff: gh.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [repo()], 'RepoRow:3': true, 'BranchSection:0': [] })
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
/** fetch 桩：记录请求，按 URL 给出最小可用的响应（只覆盖登录相关的几个接口）；fail 里登记的接口片段按给定状态 / 响应失败，respond 里登记的按给定 body 成功。 */
function stubFetch() {
  const orig = globalThis.fetch
  const calls = []
  const f = {
    calls,
    fail: {}, // { [url 片段]: { status, body } }
    respond: {}, // { [url 片段]: body }
    restore: () => { globalThis.fetch = orig },
  }
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url)
    calls.push({ url: u, method: opts.method || 'GET', body: typeof opts.body === 'string' && /json/.test(String((opts.headers || {})['content-type'] || '')) ? JSON.parse(opts.body) : undefined })
    const key = Object.keys(f.fail).find((k) => u.includes(k))
    if (key) return { ok: false, status: f.fail[key].status, headers: { get: () => null }, json: async () => f.fail[key].body }
    let body = {}
    const hit = Object.keys(f.respond).find((k) => u.includes(k))
    if (hit) body = f.respond[hit]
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

test('Gitee 中转单点登录模式（connect）：不显示固定 IP、自动探测并在不可连时提示「应用服务器不可连」；缺 Token 时展示填写面板与「?」邮箱提示；保存后收起', async () => {
  const giteeConn = (over = {}) => ({
    authMode: 'connect',
    connectConfigured: true,
    connectUrlSource: 'builtin',
    connectTokenConfigured: false,
    connectReachable: true,
    connectProbeError: null,
    appConfigured: true,
    secretConfigured: false,
    defaultRepoName: 'dsh-mm-config-repo',
    authorized: false,
    flow: { phase: 'idle', mode: 'connect' },
    ...over,
  })
  const sMissing = status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: giteeConn() })
  const t1 = render('SyncCard', { ...base, status: sMissing, eff: sMissing.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
  const text1 = assertClean(t1, 'gitee connect missing token').texts.join(' ')
  for (const k of [ZH.loginGitee, ZH.connectTokenMissing, ZH.giteeModeConnect, ZH.giteeModeDirect, ZH.connectServer, ZH.connectReachable, ZH.connectReprobe, ZH.giteeConnectToken, ZH.saveConnectToken, ZH.testConnect]) {
    assert.ok(text1.includes(k), `中转缺 Token 时应包含「${k}」`)
  }
  assert.ok(!json(t1).includes('39.96.114.109'), '界面不显示固定 IP 39.96.114.109')
  assert.ok(!text1.includes('由中转服务端统一保存与调用'), '不再显示旧的中转凭据描述')
  assert.ok(text1.includes('Device Flow') && text1.includes('服务器不会保存') && text1.includes('mm-bupt/dsh-mm-config-connect-server'), '应显示中转流转提醒与自建服务端仓库链接')
  assert.ok(json(t1).includes('https://github.com/mm-bupt/dsh-mm-config-connect-server'), '自建服务端仓库应为可点击链接')
  assert.ok(!text1.includes(ZH.saveSecret) && !text1.includes('127.0.0.1:53198'), '中转模式不展示 Client Secret 保存表单与 53198 回环提示')
  assert.equal(buttonOf(t1, ZH.loginGitee).props.disabled, true, '没填鉴权 Token 时「登录 Gitee」禁用')
  // 申请邮箱直接合在下方提醒条中（不再单放「?」按钮），含可点击 mailto 链接与复制邮箱按钮
  assert.equal(buttonOf(t1, '?'), undefined, '不再单独放置「?」按钮')
  assert.ok(text1.includes('dsh_mm_config@163.com') && text1.includes(ZH.copyEmail), '下方提醒条应直接包含申请邮箱与复制邮箱按钮')
  assert.ok(json(t1).includes('mailto:dsh_mm_config@163.com'), '申请邮箱应为 mailto 链接')

  // Token 已保存且服务可达：凭据已配置完成，默认折叠为「应用凭据 ▾」，点击可下拉展开、再点上缩收起
  const fReady = stubFetch()
  fReady.respond['/oauth/gitee/connect/probe'] = { ok: true, reachable: true, error: null }
  try {
    const sReady = status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: giteeConn({ connectTokenConfigured: true, connectReachable: true }) })
    const mReady = mount('SyncCard', { ...base, status: sReady, eff: sReady.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    try {
      const text2 = assertClean(mReady.tree, 'gitee connect ready').texts.join(' ')
      assert.ok(!text2.includes(ZH.connectTokenMissing) && !text2.includes(ZH.saveConnectToken), '已配置完成时默认折叠应用凭据')
      assert.equal(buttonOf(mReady.tree, ZH.loginGitee).props.disabled, false, '有鉴权 Token 且可达时「登录 Gitee」可用')
      const toggleClosed = buttonOf(mReady.tree, ZH.appCredentials)
      assert.ok(toggleClosed && toggleClosed.props['aria-expanded'] === false, '默认折叠态「应用凭据」开关')
      assert.equal(toggleClosed.props.title, ZH.showAppCredentials)
      assert.ok(json(toggleClosed).includes('dmmc-chevron-ud') && !json(toggleClosed).includes('dmmc-chevron-up'), '折叠态应显示下拉箭头')
      toggleClosed.props.onClick()
      const opened = mReady.render()
      assert.ok(assertClean(opened, 'gitee connect opened').texts.join(' ').includes(ZH.saveConnectToken), '点击「应用凭据」下拉展开面板')
      const toggleOpen = buttonOf(opened, ZH.appCredentials)
      assert.equal(toggleOpen.props['aria-expanded'], true)
      assert.equal(toggleOpen.props.title, ZH.hideAppCredentials)
      assert.ok(json(toggleOpen).includes('dmmc-chevron-up'), '展开态应显示上缩箭头')
      toggleOpen.props.onClick()
      const collapsedAgain = mReady.render()
      assert.ok(!assertClean(collapsedAgain, 'gitee connect collapsed again').texts.join(' ').includes(ZH.saveConnectToken), '再次点击「应用凭据」上缩收起')
    } finally { mReady.unmount() }
  } finally { fReady.restore() }

  // 已登录状态且凭据已配置完成：同样默认折叠为「应用凭据 ▾」，点开可查看/修改
  const sAuthed = status({ settings: settings({ mode: 'gitee', repoFullName: 'octo/cfg' }), gitee: giteeConn({ authorized: true, connectTokenConfigured: true, connectReachable: true, user }) })
  const tAuthed = render('SyncCard', { ...base, status: sAuthed, eff: sAuthed.settings }, { 'SyncCard:0': true, 'SyncCard:1': null, 'RepoRow:0': [], 'BranchSection:0': [] })
  const textAuthed = assertClean(tAuthed, 'gitee connect authed').texts.join(' ')
  assert.ok(textAuthed.includes('The Octocat') && !textAuthed.includes(ZH.saveConnectToken), '已登录且凭据就绪时默认折叠')
  assert.equal(buttonOf(tAuthed, ZH.appCredentials).props['aria-expanded'], false)

  // 首次进入（哪怕上次为不可连）不立即显示「应用服务器不可连」，先转圈探测；满超时失败后显示不可连；点「重新探测」立刻再转圈，失败后再显示不可连
  const origFetch = globalThis.fetch
  const probeCalls = []
  let resolveProbe = null
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.includes('/oauth/gitee/connect/probe')) {
      probeCalls.push(u)
      return new Promise((resolve) => {
        resolveProbe = (body) => resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => body })
      })
    }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}) }
  }
  try {
    const sDown = status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: giteeConn({ connectTokenConfigured: true, connectReachable: false, connectProbeError: '应用服务器不可连' }) })
    const m = mount('SyncCard', { ...base, status: sDown, eff: sDown.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
    try {
      // 首次渲染：探测尚未超时，显示转圈，不立即显示「应用服务器不可连」
      const firstText = assertClean(m.tree, 'gitee connect probing first').texts.join(' ')
      assert.ok(firstText.includes(ZH.connectProbing) && json(m.tree).includes('dmmc-spin'), '首次进入应先转圈探测')
      assert.ok(!firstText.includes(ZH.connectUnreachable), '首次不可连前不立即显示「应用服务器不可连」')
      assert.equal(buttonOf(m.tree, ZH.loginGitee).props.disabled, true, '探测中禁用登录')
      assert.deepEqual(probeCalls, ['/dsh-mm-config/api/oauth/gitee/connect/probe'])

      // 首次探测 6 秒超时返回不可连 → 显示「应用服务器不可连」与「重新探测」
      resolveProbe({ ok: true, reachable: false, error: '应用服务器不可连' })
      await tick(); await tick()
      const afterFail = m.render()
      const downText = assertClean(afterFail, 'gitee connect unreachable').texts.join(' ')
      assert.ok(downText.includes(ZH.connectUnreachable) && downText.includes(ZH.connectReprobe), '探测超时后应明确提示「应用服务器不可连」并给重新探测按钮')
      assert.equal(buttonOf(afterFail, ZH.loginGitee).props.disabled, true, '应用服务器不可连时「登录 Gitee」禁用')

      // 点击「重新探测」→ 立即隐藏不可连、切回转圈；待新一轮超时后再显示不可连
      buttonOf(afterFail, ZH.connectReprobe).props.onClick()
      const reprobing = m.render()
      const reprobingText = assertClean(reprobing, 'gitee connect reprobing').texts.join(' ')
      assert.ok(reprobingText.includes(ZH.connectProbing) && json(reprobing).includes('dmmc-spin'), '重新探测时应先转圈')
      assert.ok(!reprobingText.includes(ZH.connectUnreachable), '重新探测转圈期间不显示「应用服务器不可连」')
      assert.deepEqual(probeCalls, ['/dsh-mm-config/api/oauth/gitee/connect/probe', '/dsh-mm-config/api/oauth/gitee/connect/probe?refresh=1'])

      resolveProbe({ ok: true, reachable: false, error: '应用服务器不可连' })
      await tick(); await tick()
      const afterReprobe = m.render()
      assert.ok(assertClean(afterReprobe, 'gitee connect still unreachable').texts.join(' ').includes(ZH.connectUnreachable), '重新探测超时后才再次显示「应用服务器不可连」')
    } finally { m.unmount() }
  } finally { globalThis.fetch = origFetch }

  // 等待态：简洁单点登录提示，没有回环端口告警也没有手动粘贴框
  const sPending = status({ settings: settings({ mode: 'gitee', repoFullName: '' }), gitee: giteeConn({ connectTokenConfigured: true, flow: { phase: 'pending', mode: 'connect' } }) })
  const t3 = render('SyncCard', { ...base, status: sPending, eff: sPending.settings }, { 'SyncCard:0': true, 'SyncCard:1': null })
  const text3 = assertClean(t3, 'gitee connect pending').texts.join(' ')
  assert.ok(text3.includes(ZH.connectPendingHint) && text3.includes(ZH.loggingIn))
  assert.ok(!text3.includes(ZH.manualCallbackHint) && !text3.includes(ZH.loopbackHint), '中转等待态不出现手动粘贴与 53198 回环提示')
})

test('在另一个设备应用：点导出生成加密文本并自动复制提示「已复制到剪切板」；支持复制 / 保存为 txt；读取 txt 或粘贴后可导入', async () => {
  const f = stubFetch()
  const EXPORTED = 'DSHMMC1:Q2lwaGVydGV4dA=='
  f.respond['/config/export'] = { ok: true, text: EXPORTED, schemaVersion: 1, wireVersion: 1, fileName: 'dsh-mm-config-v1-20261213-063000.txt', config: {} }
  f.respond['/config/import'] = { ok: true, schemaVersion: 1, settings: {} }
  // 浏览器能力桩：剪切板、Blob URL 下载、execCommand 兜底
  const copiedTexts = []
  const downloads = []
  let execCommandCalls = 0
  const makeEl = (tag) => {
    if (tag === 'a') {
      const el = { href: '', download: '', style: {}, click() { downloads.push({ href: el.href, download: el.download }) }, remove() {} }
      return el
    }
    if (tag === 'textarea') return { value: '', style: {}, select() {}, remove() {} }
    return { style: {} }
  }
  fakeNavigator.clipboard = { writeText: async (text) => { copiedTexts.push(text) } }
  fakeDocumentEl.createElement = (tag) => makeEl(tag)
  fakeDocumentEl.body = { appendChild() {}, removeChild() {} }
  fakeDocumentEl.execCommand = () => { execCommandCalls += 1; return true }
  const origUrl = globalThis.URL
  globalThis.URL = { createObjectURL: () => 'blob:mock', revokeObjectURL() {} }
  try {
    const notices = []
    const labels = []
    const m = mount('DeviceTransferCard', { ...base, run: realRun(labels), setNotice: (n) => notices.push(n) })
    try {
      // 初始态：有导出与导入配置按钮，未展开导入区（占位符是属性而非文本，按 json 检查）
      const t0 = assertClean(m.tree, 'transfer idle').texts.join(' ')
      assert.ok(t0.includes(ZH.transferExport) && t0.includes(ZH.transferImportToggle), '应有导出与导入配置按钮')
      assert.ok(json(m.tree).includes(ZH.transferPassphrasePlaceholder), '密钥输入框占位说明默认密钥')
      assert.ok(!t0.includes(ZH.transferImportApply), '导入区默认收起')

      // 点「导出」→ POST /config/export → 自动复制到剪切板并提示
      let from = f.calls.length
      await buttonOf(m.tree, ZH.transferExport).props.onClick()
      await tick(); await tick()
      const exp = f.calls.slice(from).find((c) => c.url === '/dsh-mm-config/api/config/export')
      assert.deepEqual(exp && [exp.method, exp.body], ['POST', {}], '空密钥时不传 passphrase（使用默认密钥）')
      assert.deepEqual(copiedTexts, [EXPORTED], '导出后自动复制加密文本到剪切板')
      assert.deepEqual(labels, ['config-export'])
      assert.ok(notices.some((n) => n.kind === 'ok' && n.text === ZH.transferExportCopied), '提示已复制到剪切板')
      const afterExport = m.render()
      const expText = assertClean(afterExport, 'transfer exported').texts.join(' ')
      const expJson = json(afterExport)
      assert.ok(expJson.includes(EXPORTED) && expJson.includes('"readOnly":true'), '以只读文本域展示导出的加密文本')
      assert.ok(expText.includes('v1'), '展示配置版本号')
      for (const k of [ZH.transferCopy, ZH.transferSaveTxt, ZH.transferClose]) assert.ok(expText.includes(k), `导出后应有「${k}」按钮`)
      assert.ok(notices.some((n) => n.kind === 'ok' && n.text === ZH.transferExportCopied), '提示已复制到剪切板')

      // 「复制」再次复制；「保存为 txt」触发下载（文件名 = 导出端返回的 txt 名，内容 = 加密文本）
      await buttonOf(afterExport, ZH.transferCopy).props.onClick()
      await tick()
      assert.deepEqual(copiedTexts, [EXPORTED, EXPORTED], '复制按钮再次复制')
      assert.ok(notices.some((n) => n.text === ZH.transferCopied))
      buttonOf(afterExport, ZH.transferSaveTxt).props.onClick()
      assert.equal(downloads.length, 1, '保存为 txt 应触发一次下载')
      assert.equal(downloads[0].download, 'dsh-mm-config-v1-20261213-063000.txt')
      assert.ok(String(downloads[0].href).startsWith('blob:'), '通过 Blob URL 下载')
      assert.ok(notices.some((n) => n.text === ZH.transferSavedTxt.replace('{file}', 'dsh-mm-config-v1-20261213-063000.txt')))

      // 剪切板不可用时回退 execCommand('copy') 仍能复制成功
      fakeNavigator.clipboard = undefined
      await buttonOf(afterExport, ZH.transferCopy).props.onClick()
      await tick()
      assert.equal(execCommandCalls, 1, '无 navigator.clipboard 时回退 execCommand')
      assert.deepEqual(copiedTexts, [EXPORTED, EXPORTED])
      fakeNavigator.clipboard = { writeText: async (text) => { copiedTexts.push(text) } }

      // 展开「导入配置」→ 粘贴文本 → 应用导入
      buttonOf(afterExport, ZH.transferImportToggle).props.onClick()
      const importOpenTree = m.render()
      assert.ok(json(importOpenTree).includes('dmmc-textarea'))
      assert.ok(assertClean(importOpenTree, 'transfer import open').texts.join(' ').includes(ZH.transferImportApply))
      assert.equal(buttonOf(importOpenTree, ZH.transferImportApply).props.disabled, true, '未粘贴内容时应用导入禁用')
      const ta = findNodes(importOpenTree, (n) => n.type === 'textarea')[1]
      ta.props.onChange({ target: { value: EXPORTED } })
      const withText = m.render()
      assert.equal(buttonOf(withText, ZH.transferImportApply).props.disabled, false)
      from = f.calls.length
      await buttonOf(withText, ZH.transferImportApply).props.onClick()
      await tick(); await tick()
      const imp = f.calls.slice(from).find((c) => c.url === '/dsh-mm-config/api/config/import')
      assert.deepEqual(imp && [imp.method, imp.body], ['POST', { text: EXPORTED }], '导入提交粘贴的文本')
      assert.deepEqual(labels, ['config-export', 'config-import'])
      assert.ok(notices.some((n) => n.kind === 'ok' && n.text === ZH.transferImported.replace('{v}', '1')), '导入成功提示按版本号展示')
    } finally { m.unmount() }
  } finally {
    delete fakeNavigator.clipboard
    delete fakeDocumentEl.createElement
    delete fakeDocumentEl.body
    delete fakeDocumentEl.execCommand
    globalThis.URL = origUrl
    f.restore()
  }
})

test('新版 Client 适配：locale 注册随卸载清理、设置导航图标跟随 size、更新浮层带 data-window-drag-exclude、智能合并打开会话后调用 close()', async () => {
  const disposers = []
  const localeDisposed = []
  const registered = new Map()
  mod.exports.apply({
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    locale: {
      register(_ns, lang) { return () => { localeDisposed.push(lang) } },
      bind: () => (k) => ZH[k] ?? k,
    },
    slots: {
      inject: (_key, factory) => factory(),
      register: (meta, Comp) => { registered.set(meta.name, Comp); return () => {} },
    },
    get: () => null,
  })
  // 1) settings.section.icon 跟随宿主传入的 size
  const IconComp = registered.get('settings.section.icon')
  assert.ok(IconComp, '应注册 settings.section.icon')
  const icon20 = IconComp({ size: 20, active: true })
  assert.equal(icon20.props.width, 20)
  assert.equal(icon20.props.height, 20)
  const iconDefault = IconComp({})
  assert.equal(iconDefault.props.width, 16)
  // 2) shell.overlay 浮层带 data-window-drag-exclude（macOS Desktop 窗口拖动排除）
  const bus = mod.exports.__updateNoticeBus
  bus.sync(true, { repo: 'octo/cfg', branch: 'main', commit: 'abc1234', total: 2 })
  try {
    const overlay = render('UpdateNoticeOverlay', { t: base.t })
    assert.equal(overlay.props['data-window-drag-exclude'], '')
  } finally {
    bus.sync(false, null)
  }
  // 3) 卸载时清理 locale 注册，防止 HMR 重载冲突
  for (const d of disposers) d()
  assert.deepEqual(localeDisposed.sort(), ['en', 'zh'])
  // 4) 智能合并跳转成功后调用 close()（关闭设置弹窗或离开插件配置视图），失败时不调用
  const f = stubFetch()
  const origConfirm = globalThis.confirm
  const setOpen = mod.exports.__setOpenSessionImpl
  try {
    globalThis.confirm = () => true
    f.respond['/sync/check'] = { synced: false, neverPushed: false, branch: 'main', added: ['a'], changed: [], removed: [] }
    f.respond['/merge/begin'] = { ok: true, sessionId: 'session-merge-close' }
    const s = status({ merge: { supported: true, reason: null, sessions: 0 } })
    let closed = 0
    setOpen(async () => true)
    const mOk = mount('SyncCard', { ...base, run: realRun([], () => {}), setNotice: () => {}, status: s, eff: s.settings, close: () => { closed++ } }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(mOk.render(), ZH.mergeNow).props.onClick()
      assert.equal(closed, 1, '打开合并会话成功后应调用 close()')
    } finally { mOk.unmount() }
    setOpen(async () => false)
    const mFail = mount('SyncCard', { ...base, run: realRun([], () => {}), setNotice: () => {}, status: s, eff: s.settings, close: () => { closed++ } }, { 'SyncCard:0': false })
    try {
      await tick(); await tick()
      await buttonOf(mFail.render(), ZH.mergeNow).props.onClick()
      assert.equal(closed, 1, '打开合并会话失败时不应调用 close()')
    } finally { mFail.unmount() }
  } finally { globalThis.confirm = origConfirm; setOpen(null); f.restore() }
})
