#!/usr/bin/env node
/**
 * 真实运行时核对（可选，不进 npm test）：用「已安装的 DSH」里的真实模块核对 dsh-mm-config 的智能合并接入——
 * 测试里的 tools / sessionController 都是桩，这里换成真的：
 *
 *   1. 真实 ToolsService.include() + NativeToolRegistry 是否接受两个合并工具定义（且 output.schema 符合支持的 JSON Schema 子集）
 *   2. 真实 ToolStep.capture() 与按 Agent 隔离：合并会话解析得出这两个工具，别的会话解析不出；插件卸载后工具消失
 *   3. 工具会返回的值能否通过真实 validateJsonSchemaValue()
 *   4. WebServer 路由准入（auth:'required' + owner Peer 放行 / 非 owner 403 / 未认证 401）
 *   5. 发给 sessionController 的 create / rename / prompt 请求能否通过生成的严格 wire codec
 *
 * 只读加载 app.asar 里的模块：不启动任何服务、不连正在运行的 dsh、不碰 ~/.dsh（DSH_HOME 指向临时目录）。
 *
 *   npm run verify:runtime
 *
 * 普通命令行 Node 读不了 app.asar，所以本脚本会自动用 DSH 的 Electron（ELECTRON_RUN_AS_NODE=1）重新运行自己；
 * 可执行文件取 DSH_NODE_EXECUTABLE，没有就从 DSH_INSTALL_DIR 往上找。升级 dsh 之后值得再跑一次。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'

/** 包根：node_modules/@deepseek-ai（DSH_INSTALL_DIR 是其中的 dsh，所以取上一级）。 */
function locatePackages() {
  const guesses = [
    process.env.DSH_INSTALL_DIR ? dirname(process.env.DSH_INSTALL_DIR) : null,
    join(homedir(), '.local', 'lib', 'node_modules', '@deepseek-ai'),
  ]
  for (const g of guesses) if (g && existsSync(join(g, 'dsh-tools', 'package.json'))) return g.replace(/\\/g, '/')
  return null
}

/** DSH 桌面版的 Electron 可执行文件：优先 DSH_NODE_EXECUTABLE；否则从 <安装目录>/resources/app.asar/dsh/… 往上找。 */
function electronExecutable() {
  if (process.env.DSH_NODE_EXECUTABLE && existsSync(process.env.DSH_NODE_EXECUTABLE)) return process.env.DSH_NODE_EXECUTABLE
  const install = String(process.env.DSH_INSTALL_DIR || '').replace(/\\/g, '/')
  const at = install.indexOf('/app.asar/')
  if (at > 0) {
    const dir = dirname(install.slice(0, at)) // …/resources → …/<应用目录>
    for (const name of ['DeepSeek Harness.exe', 'deepseek-harness.exe', 'DeepSeek Harness', 'deepseek-harness']) {
      if (existsSync(join(dir, name))) return join(dir, name)
    }
  }
  return null
}

if (!process.versions.electron || !process.env.DSH_VERIFY_CHILD) {
  const exe = electronExecutable()
  if (!exe) {
    console.error('verify:runtime：找不到 DSH 的 Electron 可执行文件（设置 DSH_NODE_EXECUTABLE，或 DSH_INSTALL_DIR 指向 dsh 安装目录）')
    process.exit(2)
  }
  const r = spawnSync(exe, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', DSH_VERIFY_CHILD: '1' },
  })
  process.exit(r.status == null ? 1 : r.status)
}

// ── 以下在 DSH 的 Electron（as Node）里运行 ──────────────────────────────────
const NM = locatePackages()
if (!NM) {
  console.error('verify:runtime：找不到 DSH 的包目录（dsh-tools 所在的 node_modules/@deepseek-ai）')
  process.exit(2)
}
const u = (p) => pathToFileURL(NM + '/' + p).href
const results = []
const check = (label, ok, detail) => { results.push(ok === true); console.log(`${ok === true ? '✔' : '✖'} ${label}${ok === true ? '' : ' → ' + (detail ?? '')}`) }

const home = mkdtempSync(join(tmpdir(), 'dmmc-verify-home-'))
process.env.DSH_HOME = home
// 预置一个已绑定的合并会话（工作目录存在才会被恢复成有效绑定）
mkdirSync(join(home, 'dsh-mm-config', 'merge', 'm-verify1-000000'), { recursive: true })
writeFileSync(join(home, 'dsh-mm-config', 'state.json'), JSON.stringify({
  instanceId: 'home-verify',
  mergeSessions: { 'session-merge': { mergeId: 'm-verify1-000000', repo: 'https://example.com/r.git', branch: 'main', remoteHead: null, at: new Date().toISOString() } },
}))

try {
  const { Context, Service } = await import(u('cordis/lib/index.js'))
  const { ToolsService, assertSupportedJsonSchema, projectToolSchema, validateJsonSchemaValue } = await import(u('dsh-tools/lib/index.js'))
  const { NativeToolRegistry, ToolStep } = await import(u('dsh-tools/lib/pipeline.js'))
  const { TYPERT } = await import(u('dsh-api-session-controller/lib/typert.host.js'))
  console.log(`DSH 包目录：${NM}`)

  class FakeSystemPrompt extends Service {
    constructor(ctx) { super(ctx, 'systemPrompt') }
    tools() { return () => {} }
  }
  const root = new Context()
  root.plugin(FakeSystemPrompt)
  root.plugin(ToolsService)
  if (typeof root.start === 'function') await root.start()
  await new Promise((r) => setTimeout(r, 300))
  const tools = root.tools
  check('真实 ToolsService 可用', typeof tools?.include === 'function' && typeof tools?.setRoot === 'function')
  const disposeRoot = tools.setRoot(new NativeToolRegistry())

  // 用真实 tools 服务跑插件 apply：其余宿主服务仍是桩
  const plugin = createRequire(import.meta.url)('../src/index.js')
  const disposers = []
  let registeredRoute = null
  plugin.apply({
    logger: { info() {}, warn(m) { console.log('  (warn) ' + m) }, error() {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d) },
    get: (n) => (n === 'tools' ? tools : undefined),
    webServer: { register: (o) => { registeredRoute = o; return () => {} } },
    settings: { describe: () => [], update: async () => {}, mutate: async () => {}, documentPath: null },
    connection: { admit: () => ({ rejection: 401 }) },
  }, { config: {} })
  await new Promise((r) => setImmediate(r))
  check('HTTP 路由声明 auth: required', registeredRoute?.auth === 'required', `auth=${registeredRoute?.auth}`)
  const callApi = async (peer) => {
    const req = new EventEmitter()
    req.method = 'GET'; req.url = '/dsh-mm-config/api/status'; req.headers = {}
    const res = { status: 0, headers: {}, chunks: [], writeHead(s, h) { this.status = s; this.headers = h || {} }, end(buf) { if (buf) this.chunks.push(Buffer.from(buf)) } }
    const p = registeredRoute.handler(req, res, peer)
    await new Promise((r) => setImmediate(r)); req.emit('end'); await p
    const text = Buffer.concat(res.chunks).toString('utf8')
    let json = null
    try { json = JSON.parse(text) } catch { /* non-json */ }
    return { status: res.status, headers: res.headers, json }
  }
  const deniedViewer = await callApi({ principal: { kind: 'viewer' } })
  check('非 owner Peer 访问 HTTP API 返回 403', deniedViewer.status === 403 && deniedViewer.headers['cache-control'] === 'no-store', `status=${deniedViewer.status}`)
  const deniedAnon = await callApi(undefined)
  check('无 Peer 且未通过 admit 返回 401', deniedAnon.status === 401, `status=${deniedAnon.status}`)
  const okResp = await callApi({ principal: { kind: 'owner' } })
  check('owner Peer 访问 /status 返回 200', okResp.status === 200 && !!okResp.json, `status=${okResp.status}`)
  const status = okResp.json
  check('真实 include() 接受合并工具注册表', status.merge.reason !== '宿主没有 tools 服务' && !/注册合并工具失败/.test(status.merge.reason || ''), status.merge.reason)
  check('重启后从 state 恢复合并会话绑定', status.merge.sessions === 1, `sessions=${status.merge.sessions}`)

  const names = ['dsh_mm_config_merge_apply', 'dsh_mm_config_merge_sync']
  const samples = {
    dsh_mm_config_merge_apply: [
      { ok: true, committed: true, noChanges: false, commit: 'abc1234', fileCount: 4, branch: 'main' },
      { ok: true, committed: false, noChanges: true, commit: '', fileCount: 4, branch: 'main' },
    ],
    dsh_mm_config_merge_sync: [
      { ok: true, pushed: true, commit: 'abc1234', tag: 'dsh-mm-config/main/v20261211-143920', branch: 'main', fileCount: 4, appliedFiles: 3, safetySnapshot: 'pre-merge.zip', applyError: '' },
      { ok: true, pushed: true, commit: '', tag: null, branch: 'main', fileCount: 0, appliedFiles: 0, safetySnapshot: '', applyError: 'boom' },
    ],
  }
  for (const name of names) {
    const def = tools.get(name)
    check(`${name} 在无作用域视图可发现（供 restrict/目录识别）`, !!def)
    if (!def) continue
    let schemaValid = true
    try { assertSupportedJsonSchema(def.output.schema) } catch { schemaValid = false }
    check(`${name} 的 output.schema 通过真实支持子集校验`, schemaValid)
    check(`${name} 声明 host: independent`, def.host === 'independent', `host=${def.host}`)
    const otherAgent = { id: 'session-other' }
    const mergeAgent = { id: 'session-merge' }
    const otherStep = ToolStep.capture(tools, otherAgent)
    const mergeStep = ToolStep.capture(tools, mergeAgent)
    check(`${name} 别的会话解析不出`, tools.get(name, otherAgent) === undefined && otherStep.declarations.every((d) => d.name !== name))
    check(`${name} 合并会话解析得出`, tools.get(name, mergeAgent) === def && mergeStep.declares(def))
    const projected = projectToolSchema(def, false)
    check(`${name} 模型看到的 schema 带参数与说明`, !!projected && projected.parameters?.type === 'object' && typeof projected.description === 'string' && projected.description.length > 0)
    for (const [i, value] of samples[name].entries()) {
      const violations = validateJsonSchemaValue(def.output.schema, value)
      check(`${name} 返回值样本 ${i + 1} 通过真实校验器`, violations.length === 0, violations.join('; '))
    }
  }
  for (const d of disposers.reverse()) d()
  check('插件卸载后两个工具都已移除', names.every((n) => tools.get(n) === undefined && tools.get(n, { id: 'session-merge' }) === undefined))
  disposeRoot()

  // 严格 wire codec：进程内直接调用不走它，但请求形状应当与线上契约一致
  const descOf = (id) => TYPERT.invocations.find((e) => e.id === id || `${e.namespace}/${e.method}` === id)
  const strict = (id, request) => {
    const d = descOf(id)
    if (!d) return `找不到描述符 ${id}`
    const r = d.parameters[0].strictCodec.create().safeParse(request)
    return r.success ? true : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
  }
  const sessionId = 'session-merge-9'
  check('session/create 请求通过严格 codec', strict('session/create', { cwd: 'C:\\Users\\u\\.dsh\\dsh-mm-config\\merge\\m-abc-123456', agentPreset: 'cordis' }) === true)
  check('session/create 拒绝契约外字段（确认 codec 确实是严格的）', strict('session/create', { cwd: 'C:\\tmp', agentPreset: 'cordis', foo: 1 }) !== true)
  check('session/rename 请求通过严格 codec', strict('session/rename', { sessionId, title: '合并配置 · main · 12-11 23:50' }) === true)
  check('session/prompt 请求通过严格 codec', strict('session/prompt', {
    requestId: 'dsh-mm-config-merge-3b24b1a0-5f0e-4c3a-9a51-7d2c0f1e8a11', sessionId, mode: 'queue',
    content: [{ type: 'text', text: '请帮我合并两份配置…' }],
  }) === true)
} catch (e) {
  check('运行未抛出异常', false, (e && e.stack) || String(e))
} finally {
  rmSync(home, { recursive: true, force: true })
}
const failed = results.filter((ok) => !ok).length
console.log(failed === 0 ? `\n真实运行时核对全部通过（${results.length} 项）` : `\n有 ${failed}/${results.length} 项未通过`)
process.exit(failed === 0 ? 0 : 1)
