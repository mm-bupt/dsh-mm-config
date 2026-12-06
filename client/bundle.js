/* Generated from client/index.js by scripts/build-client.mjs — do not edit by hand.
 * Regenerate with: npm run build:client
 */
window.__ModuleLoader__.load({
  id: "dsh-mm-config",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" })
    var React = require("react")
    /**
     * dsh-mm-config — Browser half.
     *
     * 单一入口：设置面板里的「配置管理」页（settings.section）。
     *  - 全部样式走宿主 --dsw-alias-* 主题 token，明暗主题自动跟随
     *  - 控件为插件自绘（不 require 宿主 UI 包）
     *  - 文案走 locale 注册表（zh / en）
     *  - 与 Host 的交互全部是同源 fetch('/dsh-mm-config/api/...')；
     *    token / secret 只写不回读（状态接口只给 hasToken / appConfigured）
     */

    let __React = null
    try { __React = require('react') } catch { /* plain node (syntax check / tests) */ }
    if (!__React || typeof __React.createElement !== 'function') {
      __React = {
        createElement(type, props, ...kids) {
          return { type, props: props || {}, kids: kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false && k !== true) }
        },
        useState(init) { const v = [typeof init === 'function' ? init() : init]; return [v[0], () => {}] },
        useEffect() {}, useMemo(fn) { return fn() }, useRef(v = null) { return { current: v } },
        useCallback(fn) { return fn },
      }
    }
    const { createElement: h, useState, useEffect, useMemo, useRef } = __React

    // ── Locale ─────────────────────────────────────────────────────────────────

    const NS = 'dshMmConfig'

    const ZH = {
      title: '配置管理',
      overview: '概览',
      instance: '本机实例',
      gitOk: 'git 可用',
      gitMissing: '找不到 git',
      lastResult: '最近结果',
      never: '从未',
      // 备份
      backup: '备份与导出',
      backupDesc: '把配置类文件（settings.yaml、各 profile 的插件清单与配置、skills 等）打成 zip。',
      snapshotNow: '立即快照',
      snapshotRunning: '快照中…',
      exportZip: '导出备份（下载 zip）',
      snapshots: '本地快照',
      noSnapshots: '还没有快照',
      restore: '恢复',
      download: '下载',
      deleteIt: '删除',
      restoreConfirm: '恢复前会自动为当前配置拍一份安全快照。确定恢复快照「{name}」吗？（恢复后需重启生效）',
      deleteConfirm: '确定删除快照「{name}」？该操作不可撤销。',
      restored: '已恢复 {n} 个文件（安全快照：{snap}）。重启后生效。',
      deleted: '已删除',
      // 导入
      importTitle: '导入备份',
      importDesc: '选择本插件导出的 zip 备份包，先预览文件清单与影响，确认后写入（写入前自动拍安全快照）。',
      pickFile: '选择备份包…',
      importPlan: '导入预览',
      importApply: '确认导入',
      importCancel: '取消',
      imported: '已导入 {n} 个文件（安全快照：{snap}）。重启后生效。',
      planNew: '新增',
      planOverwrite: '覆盖',
      planSame: '相同',
      files: '个文件',
      // 同步
      sync: '云同步',
      syncDesc: '同步到私有 Git 仓库：备份写在 backup/<本机实例ID>/ 下，各机实例目录互不覆盖；恢复前一律自动拍安全快照。',
      syncMode: '同步方式',
      configureFirst: '请先在上方完成连接配置',
      noInstances: '云端还没有任何实例备份，先推送一次',
      modeOff: '不启用',
      modeUrl: '普通 Git 仓库（URL）',
      modeGithub: 'GitHub（OAuth 登录）',
      modeGitee: 'Gitee（OAuth 登录）',
      repoUrl: '仓库地址（https 或 file://）',
      branch: '分支',
      token: '访问令牌（Token）',
      tokenSaved: '已保存（重新填写可覆盖）',
      tokenEmpty: '未设置',
      clearToken: '清除令牌',
      tokenCleared: '令牌已清除',
      gitPath: 'git 可执行文件路径',
      username: '用户名（可选）',
      usernameHint: '留空按托管方默认：GitHub 用 x-access-token，其它用 oauth2',
      riskUnknown: '该托管方无法校验仓库私有性。配置备份含机器配置，推送到公共仓库会泄露。请确保仓库为私有。',
      riskAccept: '我已了解风险，仓库确实是私有的',
      testAndSave: '测试并保存',
      saved: '已保存',
      disconnect: '断开',
      // OAuth
      oauthApp: 'OAuth 应用凭据',
      oauthAppHint: '在 {provider} 开发者设置里创建 OAuth 应用，回调地址填：',
      oauthScopeNote: '授权范围：repo（读写你的仓库，用于推送与拉取备份）。凭据只存本机凭据库。',
      oauthCancel: '取消登录',
      oauthOpenHint: '浏览器没有弹出授权页？点这里打开',
      clientId: 'Client ID',
      clientSecret: 'Client Secret',
      saveApp: '保存应用凭据',
      appSaved: '应用凭据已保存',
      login: '登录 {provider}',
      loggingIn: '等待浏览器授权…',
      loggedAs: '已登录：{user}',
      logout: '退出登录',
      logoutConfirm: '退出登录会删除本机保存的 {provider} 令牌，并断开同步配置。确定退出？',
      loadRepos: '加载我的仓库',
      loadingRepos: '加载仓库中…',
      pickRepo: '选择仓库（公开仓库不可选）',
      createRepo: '新建私有仓库',
      createRepoBtn: '创建并使用',
      useRepo: '使用该仓库',
      repoInUse: '同步仓库：{name}',
      privateBadge: '私有',
      publicBadge: '公开（不可选）',
      // 同步动作
      pushNow: '立即推送（本机 → 云端）',
      pushing: '推送中…',
      pushDone: '推送完成（{n} 个文件）',
      pushNoChanges: '配置无变化，无需推送',
      pullTitle: '从云端恢复',
      loadInstances: '查看云端实例',
      previewPull: '预览影响',
      pullApply: '确认恢复',
      pullConfirm: '将从云端实例「{id}」恢复配置，恢复前自动拍安全快照。确定继续？（恢复后需重启生效）',
      pulled: '已从 {id} 恢复 {n} 个文件（安全快照：{snap}）。重启后生效。',
      selfBadge: '本机',
      // 范围
      scope: '备份范围',
      includeCred: '包含凭据库（.credentials.yaml）',
      includeCredWarn: '开启后备份包/云端会包含各服务商令牌。仓库必须是私有的，请谨慎开启。',
      extraIncludes: '额外包含（glob，一行一个）',
      extraExcludes: '额外排除（glob，一行一个）',
      saveScope: '保存范围设置',
      viewFiles: '查看当前备份文件清单',
      hideFiles: '收起清单',
      skippedFiles: '已跳过',
      // 通用
      refresh: '刷新',
      retry: '重试',
      error: '出错了',
      dismiss: '知道了',
    }

    const EN = {
      title: 'Config manager',
      overview: 'Overview',
      instance: 'Instance',
      gitOk: 'git available',
      gitMissing: 'git not found',
      lastResult: 'Last result',
      never: 'never',
      backup: 'Backup & export',
      backupDesc: 'Packs config-class files (settings.yaml, per-profile plugin manifests and config, skills, …) into a zip.',
      snapshotNow: 'Snapshot now',
      snapshotRunning: 'Snapshotting…',
      exportZip: 'Export backup (download zip)',
      snapshots: 'Local snapshots',
      noSnapshots: 'No snapshots yet',
      restore: 'Restore',
      download: 'Download',
      deleteIt: 'Delete',
      restoreConfirm: 'A safety snapshot of the current config is taken first. Restore snapshot "{name}"? (Restart required.)',
      deleteConfirm: 'Delete snapshot "{name}"? This cannot be undone.',
      restored: 'Restored {n} files (safety snapshot: {snap}). Restart to take effect.',
      deleted: 'Deleted',
      importTitle: 'Import backup',
      importDesc: 'Pick a zip produced by this plugin, preview its files and impact, then confirm to write (a safety snapshot is taken first).',
      pickFile: 'Choose backup…',
      importPlan: 'Import preview',
      importApply: 'Apply import',
      importCancel: 'Cancel',
      imported: 'Imported {n} files (safety snapshot: {snap}). Restart to take effect.',
      planNew: 'new',
      planOverwrite: 'overwrite',
      planSame: 'same',
      files: 'files',
      sync: 'Cloud sync',
      syncMode: 'Sync mode',
      modeOff: 'Off',
      modeUrl: 'Plain Git repo (URL)',
      modeGithub: 'GitHub (OAuth sign-in)',
      modeGitee: 'Gitee (OAuth sign-in)',
      repoUrl: 'Repository URL (https)',
      branch: 'Branch',
      token: 'Access token',
      tokenSaved: 'saved (type to replace)',
      tokenEmpty: 'not set',
      username: 'Username (optional)',
      usernameHint: 'Empty = provider default: x-access-token for GitHub, oauth2 otherwise',
      riskUnknown: 'Repo privacy cannot be verified for this host. Config backups carry machine settings; pushing to a public repo leaks them. Make sure the repo is private.',
      riskAccept: 'I understand the risk; the repo is private',
      testAndSave: 'Test & save',
      saved: 'Saved',
      disconnected: 'Disconnected',
      disconnect: 'Disconnect',
      oauthApp: 'OAuth app credentials',
      oauthAppHint: 'Create an OAuth app in your {provider} developer settings with callback URL:',
      clientId: 'Client ID',
      clientSecret: 'Client Secret',
      saveApp: 'Save app credentials',
      appSaved: 'App credentials saved',
      login: 'Sign in with {provider}',
      loggingIn: 'Waiting for browser authorization…',
      loggedAs: 'Signed in as {user}',
      logout: 'Sign out',
      logoutConfirm: 'Signing out removes the stored {provider} token on this machine and disconnects sync. Continue?',
      loadRepos: 'Load my repositories',
      loadingRepos: 'Loading repositories…',
      pickRepo: 'Pick a repository (private only)',
      createRepo: 'New private repository',
      createRepoBtn: 'Create & use',
      useRepo: 'Use this repo',
      repoInUse: 'Sync repo: {name}',
      privateBadge: 'private',
      publicBadge: 'public (not allowed)',
      pushNow: 'Push now (local → cloud)',
      pushing: 'Pushing…',
      pushDone: 'Pushed ({n} files)',
      pushNoChanges: 'No config changes to push',
      pullTitle: 'Restore from cloud',
      loadInstances: 'List cloud instances',
      previewPull: 'Preview impact',
      pullApply: 'Confirm restore',
      pullConfirm: 'Config will be restored from cloud instance "{id}"; a safety snapshot is taken first. Continue? (Restart required.)',
      pulled: 'Restored {n} files from {id} (safety snapshot: {snap}). Restart to take effect.',
      selfBadge: 'this machine',
      scope: 'Backup scope',
      includeCred: 'Include credential store (.credentials.yaml)',
      includeCredWarn: 'When on, backups and the cloud copy contain provider tokens. The repo must be private; enable with care.',
      extraIncludes: 'Extra includes (globs, one per line)',
      extraExcludes: 'Extra excludes (globs, one per line)',
      saveScope: 'Save scope',
      viewFiles: 'Show current backup file list',
      hideFiles: 'Hide list',
      skippedFiles: 'Skipped',
      refresh: 'Refresh',
      retry: 'Retry',
      error: 'Something went wrong',
      dismiss: 'OK',
    }

    // ── API ────────────────────────────────────────────────────────────────────

    const API = '/dsh-mm-config/api'

    async function apiJson(res) {
      let body = null
      try { body = await res.json() } catch { /* non-json */ }
      if (!res.ok) throw new Error((body && body.error) || `HTTP ${res.status}`)
      if (body && body.error) throw new Error(body.error)
      return body
    }

    const api = {
      get: (path) => fetch(API + path).then(apiJson),
      post: (path, body) => fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(apiJson),
      put: (path, body) => fetch(API + path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(apiJson),
      upload: (path, buf) => fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: buf }).then(apiJson),
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      setTimeout(() => { URL.revokeObjectURL(url); a.remove() }, 1000)
    }

    // ── 样式 ───────────────────────────────────────────────────────────────────

    const STYLE_TEXT = `
    .dmmc-root { display: flex; flex-direction: column; gap: 16px; max-width: 760px; font-size: 13px; color: var(--dsw-alias-label-primary); }
    .dmmc-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
    .dmmc-card h3 { margin: 0; font-size: 14px; font-weight: 600; }
    .dmmc-desc { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
    .dmmc-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .dmmc-row label { color: var(--dsw-alias-label-secondary); min-width: 0; }
    .dmmc-spacer { flex: 1; }
    .dmmc-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 4px 12px; font-size: 12px; cursor: pointer; line-height: 20px; }
    .dmmc-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
    .dmmc-btn:disabled { opacity: 0.5; cursor: default; }
    .dmmc-btn-primary { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); border-color: transparent; color: var(--dsw-alias-bg-base); }
    .dmmc-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary)); border-color: transparent; }
    .dmmc-btn:focus-visible, .dmmc-input:focus-visible, .dmmc-select:focus-visible, .dmmc-textarea:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 1px; }
    .dmmc-card a { color: var(--dsw-alias-brand-primary); }
    .dmmc-btn-danger:hover:not(:disabled) { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
    .dmmc-input, .dmmc-select, .dmmc-textarea { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 4px 8px; font-size: 12px; line-height: 20px; min-width: 0; }
    .dmmc-input { flex: 1; }
    .dmmc-input:focus, .dmmc-select:focus, .dmmc-textarea:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
    .dmmc-textarea { width: 100%; min-height: 64px; resize: vertical; font-family: inherit; box-sizing: border-box; }
    .dmmc-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; word-break: break-all; }
    .dmmc-badge { display: inline-block; border-radius: 999px; padding: 0 8px; font-size: 11px; line-height: 18px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
    .dmmc-badge-ok { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
    .dmmc-badge-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
    .dmmc-badge-err { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
    .dmmc-note { border: 1px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-2); border-radius: 6px; padding: 8px 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
    .dmmc-error { border-left-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
    .dmmc-ok { border-left-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
    .dmmc-list { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow: hidden; }
    .dmmc-li { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-top: 1px solid var(--dsw-alias-border-l1); }
    .dmmc-li:first-child { border-top: none; }
    .dmmc-li:nth-child(odd) { background: var(--dsw-alias-bg-layer-2); }
    .dmmc-files { max-height: 260px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 6px 10px; background: var(--dsw-alias-bg-base); }
    .dmmc-mode { display: flex; gap: 6px; flex-wrap: wrap; }
    .dmmc-mode .dmmc-btn-active { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
    .dmmc-check { display: flex; align-items: flex-start; gap: 8px; cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
    .dmmc-check input { margin-top: 2px; }
    .dmmc-kv { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; font-size: 12px; }
    .dmmc-kv dt { color: var(--dsw-alias-label-secondary); margin: 0; }
    .dmmc-kv dd { margin: 0; word-break: break-all; }
    `

    // ── 小控件 ─────────────────────────────────────────────────────────────────

    function Card({ title, desc, children }) {
      return h('section', { className: 'dmmc-card' },
        h('h3', null, title),
        desc ? h('p', { className: 'dmmc-desc' }, desc) : null,
        children)
    }

    function Btn({ children, primary, danger, ...rest }) {
      const cls = 'dmmc-btn' + (primary ? ' dmmc-btn-primary' : '') + (danger ? ' dmmc-btn-danger' : '')
      return h('button', { type: 'button', className: cls, ...rest }, children)
    }

    function Badge({ tone, children }) {
      return h('span', { className: 'dmmc-badge' + (tone ? ' dmmc-badge-' + tone : '') }, children)
    }

    function fmtBytes(n) {
      if (n == null) return '-'
      if (n < 1024) return n + ' B'
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
      return (n / 1024 / 1024).toFixed(2) + ' MB'
    }

    function fmtTime(iso, never) {
      if (!iso) return never
      try { return new Date(iso).toLocaleString() } catch { return iso }
    }

    // ── 主页面 ─────────────────────────────────────────────────────────────────

    function SettingsPage({ t }) {
      const [status, setStatus] = useState(null)
      const [statusError, setStatusError] = useState(null)
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null) // {kind:'ok'|'err', text}

      const refresh = async () => {
        try {
          const s = await api.get('/status')
          setStatus(s)
          setStatusError(null)
        } catch (e) { setStatusError(String(e && e.message || e)) }
      }
      useEffect(() => { void refresh() }, [])

      const run = async (label, job) => {
        if (busy) return
        setBusy(label)
        setNotice(null)
        try {
          const result = await job()
          await refresh()
          return result
        } catch (e) {
          setNotice({ kind: 'err', text: String(e && e.message || e) })
          return null
        } finally { setBusy('') }
      }

      const eff = status && status.settings || {}

      return h('div', { className: 'dmmc-root' },
        h('style', null, STYLE_TEXT),
        statusError && h('div', { className: 'dmmc-note dmmc-error' }, `${t('error')}: ${statusError} `, h(Btn, { onClick: refresh }, t('retry'))),
        notice && h('div', { className: 'dmmc-note ' + (notice.kind === 'ok' ? 'dmmc-ok' : 'dmmc-error') },
          h('div', { className: 'dmmc-row' }, h('span', { style: { flex: 1 } }, notice.text), h(Btn, { onClick: () => setNotice(null) }, t('dismiss')))),

        h(Overview, { t, status, refresh, busy, run, setNotice }),
        h(SyncCard, { t, status, eff, busy, run, setNotice, refresh }),
        h(BackupCard, { t, busy, run, setNotice }),
        h(ImportCard, { t, busy, run, setNotice }),
        h(ScopeCard, { t, eff, busy, run, setNotice }))
    }

    function Overview({ t, status, refresh, run, setNotice }) {
      const last = status && status.lastResult
      const [gitBinary, setGitBinary] = useState('')
      const gitMissing = status && status.gitAvailable === false
      return h(Card, { title: t('overview') },
        h('dl', { className: 'dmmc-kv' },
          h('dt', null, t('instance')), h('dd', { className: 'dmmc-mono' }, status ? status.instanceId : '…'),
          h('dt', null, 'git'), h('dd', null, status ? (status.gitAvailable ? h(Badge, { tone: 'ok' }, t('gitOk')) : h(Badge, { tone: 'err' }, t('gitMissing'))) : '…'),
          h('dt', null, t('lastResult')),
          h('dd', null, last
            ? `${last.kind === 'push' ? '⬆' : '⬇'} ${last.ok ? '✓' : '✗'} ${fmtTime(last.at, t('never'))}${last.error ? ' — ' + last.error : ''}`
            : t('never'))),
        gitMissing && h('div', { className: 'dmmc-row' },
          h('label', null, t('gitPath')),
          h('input', { className: 'dmmc-input', value: gitBinary, placeholder: String.raw`C:\Program Files\Git\bin\git.exe`, onChange: (e) => setGitBinary(e.target.value) }),
          h(Btn, {
            disabled: !!busy || !gitBinary.trim(),
            onClick: async () => {
              const r = await run('git-binary', () => api.put('/settings', { gitBinary: gitBinary.trim() }))
              if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
            },
          }, t('saveScope'))),
        h('div', { className: 'dmmc-row' }, h('div', { className: 'dmmc-spacer' }), h(Btn, { onClick: refresh }, t('refresh'))))
    }

    // ── 云同步 ─────────────────────────────────────────────────────────────────

    function SyncCard({ t, status, eff, busy, run, setNotice, refresh }) {
      const mode = eff.mode || ''
      // 切换方式：已有连接配置时先断开（清 repoUrl/repoFullName），避免残留地址被新模式误用
      const selectMode = (m) => run('mode-' + (m || 'off'), async () => {
        if (eff.repoUrl || eff.repoFullName) await api.post('/repo/disconnect')
        if (m) await api.put('/settings', { mode: m })
        return {}
      })
      const modeBtn = (m, key) => h(Btn, { onClick: () => selectMode(m) },
        h('span', { className: mode === m ? 'dmmc-btn-active' : undefined }, t(key)))
      return h(Card, { title: t('sync'), desc: t('syncDesc') },
        h('div', { className: 'dmmc-row' },
          h('label', null, t('syncMode')),
          h('div', { className: 'dmmc-mode' },
            modeBtn('', 'modeOff'),
            modeBtn('url', 'modeUrl'),
            modeBtn('github', 'modeGithub'),
            modeBtn('gitee', 'modeGitee'))),
        mode === 'url' && h(UrlSync, { t, status, eff, busy, run, setNotice }),
        (mode === 'github' || mode === 'gitee') && h(OauthSync, { t, status, eff, busy, run, setNotice, refresh, provider: mode }),
        mode && status && h(SyncActions, { t, status, eff, busy, run, setNotice, refresh }))
    }

    /** 客户端侧的托管方识别（与 src/git.js parseRepoUrl 同规则，用于正在输入的 URL） */
    function hostKindOf(url) {
      const raw = String(url || '').trim()
      if (!raw) return null
      if (/^file:\/\//i.test(raw)) return 'file'
      let host = ''
      try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : raw.replace(/^git@([^:]+):/, 'https://$1/'))
        host = u.hostname.toLowerCase()
      } catch { return null }
      if (/(^|\.)github\.com$/.test(host)) return 'github'
      if (/(^|\.)gitee\.com$/.test(host)) return 'gitee'
      return 'generic'
    }

    function UrlSync({ t, status, eff, busy, run, setNotice }) {
      const [repoUrl, setRepoUrl] = useState(eff.repoUrl || '')
      const [branch, setBranch] = useState(eff.branch || 'main')
      const [token, setToken] = useState('')
      const [username, setUsername] = useState(eff.gitUsername || '')
      const [risk, setRisk] = useState(eff.allowUnverifiedHost === true)
      useEffect(() => {
        setRepoUrl(eff.repoUrl || '')
        setBranch(eff.branch || 'main')
        setUsername(eff.gitUsername || '')
        setRisk(eff.allowUnverifiedHost === true)
      }, [eff.repoUrl, eff.branch, eff.gitUsername, eff.allowUnverifiedHost])
      // B1：按正在输入的地址判定，未保存前也能出现风险勾选框
      const unknownHost = hostKindOf(repoUrl) === 'generic'
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        h('div', { className: 'dmmc-row' }, h('label', null, t('repoUrl')), h('input', { className: 'dmmc-input', value: repoUrl, placeholder: 'https://example.com/owner/repo.git', onChange: (e) => setRepoUrl(e.target.value) })),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('branch')), h('input', { className: 'dmmc-input', style: { maxWidth: 160 }, value: branch, onChange: (e) => setBranch(e.target.value) }),
          h('label', null, t('username')), h('input', { className: 'dmmc-input', style: { maxWidth: 200 }, value: username, placeholder: 'oauth2', onChange: (e) => setUsername(e.target.value) })),
        h('p', { className: 'dmmc-desc' }, t('usernameHint')),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('token')),
          h('input', { className: 'dmmc-input', type: 'password', value: token, placeholder: status && status.hasGitToken ? t('tokenSaved') : t('tokenEmpty'), onChange: (e) => setToken(e.target.value) }),
          status && status.hasGitToken && h(Btn, {
            danger: true, disabled: !!busy,
            onClick: async () => {
              const r = await run('clear-token', () => api.post('/repo/token/clear'))
              if (r && r.ok) setNotice({ kind: 'ok', text: t('tokenCleared') })
            },
          }, t('clearToken'))),
        unknownHost && h('div', { className: 'dmmc-note' }, t('riskUnknown')),
        unknownHost && h('label', { className: 'dmmc-check' }, h('input', { type: 'checkbox', checked: risk, onChange: (e) => setRisk(e.target.checked) }), h('span', null, t('riskAccept'))),
        h('div', { className: 'dmmc-row' },
          h(Btn, {
            primary: true, disabled: !!busy || !repoUrl || (unknownHost && !risk),
            onClick: async () => {
              const r = await run('connect', () => api.post('/repo/connect', { repoUrl, branch, token: token || undefined, username: username || undefined, allowUnverifiedHost: risk }))
              if (r && r.ok) { setToken(''); setNotice({ kind: 'ok', text: t('saved') }) }
            },
          }, busy === 'connect' ? '…' : t('testAndSave')),
          eff.repoUrl && h(Btn, { danger: true, disabled: !!busy, onClick: () => run('disconnect', () => api.post('/repo/disconnect')) }, t('disconnect'))))
    }

    function OauthSync({ t, status, eff, busy, run, setNotice, refresh, provider }) {
      const label = provider === 'github' ? 'GitHub' : 'Gitee'
      const devUrl = provider === 'github' ? 'https://github.com/settings/developers' : 'https://gitee.com/oauth/applications'
      const o = status && status.oauth && status.oauth[provider] || {}
      const [clientId, setClientId] = useState('')
      const [clientSecret, setClientSecret] = useState('')
      const [repos, setRepos] = useState(null)
      const [repoPick, setRepoPick] = useState('')
      const [newRepo, setNewRepo] = useState('')
      const [authUrl, setAuthUrl] = useState('')
      const redirectUri = `http://127.0.0.1:${eff.oauthPort || 53198}/oauth/callback/${provider}`
      const pollRef = useRef(null)
      const pending = !!(o.flow && o.flow.phase === 'pending')

      // 授权进行中的轮询
      useEffect(() => {
        if (!pending) { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } return }
        if (pollRef.current) return
        pollRef.current = setInterval(async () => {
          try {
            const s = await api.get(`/oauth/status?provider=${provider}`)
            if (s.authorized || (s.flow && s.flow.phase === 'error')) {
              clearInterval(pollRef.current); pollRef.current = null
              setAuthUrl('')
              await refresh()
              if (s.flow && s.flow.phase === 'error') setNotice({ kind: 'err', text: s.flow.error || 'oauth failed' })
            }
          } catch { /* keep polling */ }
        }, 1500)
        return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } }
      }, [pending, provider])

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        // 应用凭据
        h('p', { className: 'dmmc-desc' },
          t('oauthAppHint', { provider: label }), ' ', h('code', { className: 'dmmc-mono' }, redirectUri), ' ',
          h('a', { href: devUrl, target: '_blank', rel: 'noopener noreferrer' }, devUrl)),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('clientId')), h('input', { className: 'dmmc-input', value: clientId, placeholder: o.appConfigured ? t('tokenSaved') : '', onChange: (e) => setClientId(e.target.value) }),
          h('label', null, t('clientSecret')), h('input', { className: 'dmmc-input', type: 'password', value: clientSecret, placeholder: o.appConfigured ? t('tokenSaved') : '', onChange: (e) => setClientSecret(e.target.value) }),
          h(Btn, {
            disabled: !!busy || (!clientId && !clientSecret),
            onClick: async () => {
              const r = await run('save-app', () => api.put('/oauth/app', { provider, clientId: clientId || undefined, clientSecret: clientSecret || undefined }))
              if (r && r.ok) { setClientId(''); setClientSecret(''); setNotice({ kind: 'ok', text: t('appSaved') }) }
            },
          }, t('saveApp'))),
        h('p', { className: 'dmmc-desc' }, t('oauthScopeNote')),
        // 登录
        h('div', { className: 'dmmc-row' },
          o.authorized
            ? h(__React.Fragment, null,
                h(Badge, { tone: 'ok' }, t('loggedAs', { user: (o.user && (o.user.name || o.user.login)) || '?' })),
                h(Btn, { danger: true, disabled: !!busy, onClick: () => { if (confirm(t('logoutConfirm', { provider: label }))) { setRepos(null); run('logout', () => api.post('/oauth/logout', { provider })) } } }, t('logout')))
            : h(__React.Fragment, null,
                h(Btn, {
                  primary: true, disabled: !!busy || !o.appConfigured || pending,
                  onClick: async () => {
                    const r = await run('oauth-begin', () => api.post('/oauth/begin', { provider }))
                    if (r && r.authorizeUrl) { setAuthUrl(r.authorizeUrl); window.open(r.authorizeUrl, '_blank', 'noopener') }
                  },
                }, pending ? t('loggingIn') : t('login', { provider: label })),
                pending && h(Btn, {
                  danger: true, disabled: !!busy,
                  onClick: () => { setAuthUrl(''); run('oauth-cancel', () => api.post('/oauth/cancel', { provider })) },
                }, t('oauthCancel')))),
        pending && authUrl && h('p', { className: 'dmmc-desc' },
          h('a', { href: authUrl, target: '_blank', rel: 'noopener noreferrer' }, t('oauthOpenHint'))),
        o.flow && o.flow.phase === 'error' && h('div', { className: 'dmmc-note dmmc-error' }, o.flow.error),
        // 仓库选择
        o.authorized && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              disabled: !!busy,
              onClick: async () => {
                const r = await run('repos', () => api.get(`/oauth/repos?provider=${provider}`))
                if (r && r.repos) { setRepos(r.repos); setRepoPick('') }
              },
            }, busy === 'repos' ? t('loadingRepos') : t('loadRepos')),
            eff.repoFullName && h('span', null, h(Badge, { tone: 'ok' }, t('repoInUse', { name: eff.repoFullName })))),
          repos && h('div', { className: 'dmmc-row' },
            h('select', { className: 'dmmc-select', style: { flex: 1 }, value: repoPick, onChange: (e) => setRepoPick(e.target.value) },
              h('option', { value: '' }, t('pickRepo')),
              repos.map((r) => h('option', { key: r.fullName, value: r.fullName, disabled: !r.private }, `${r.fullName} — ${r.private ? t('privateBadge') : t('publicBadge')}`))),
            h(Btn, {
              primary: true, disabled: !!busy || !repoPick,
              onClick: async () => {
                const r = await run('select', () => api.post('/repo/select', { provider, fullName: repoPick }))
                if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
              },
            }, t('useRepo'))),
          h('div', { className: 'dmmc-row' },
            h('label', null, t('createRepo')),
            h('input', { className: 'dmmc-input', value: newRepo, placeholder: 'dsh-config-backup', onChange: (e) => setNewRepo(e.target.value) }),
            h(Btn, {
              disabled: !!busy || !newRepo.trim(),
              onClick: async () => {
                const r = await run('create-repo', async () => {
                  const created = await api.post('/oauth/repos/create', { provider, name: newRepo.trim() })
                  if (created && created.repo) return api.post('/repo/select', { provider, fullName: created.repo.fullName })
                  return null
                })
                if (r && r.ok) { setNewRepo(''); setNotice({ kind: 'ok', text: t('saved') }) }
              },
            }, t('createRepoBtn')))))
    }

    function SyncActions({ t, status, eff, busy, run, setNotice, refresh }) {
      const [instances, setInstances] = useState(null)
      const [instance, setInstance] = useState('')
      const [plan, setPlan] = useState(null)
      // OAuth 模式必须已选仓库；url 模式必须已保存地址
      const ready = eff.mode === 'url' ? !!eff.repoUrl : !!eff.repoFullName
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        h('div', { className: 'dmmc-row' },
          h(Btn, {
            primary: true, disabled: !!busy || !ready || (status && status.syncRunning),
            onClick: async () => {
              const r = await run('push', () => api.post('/sync/push'))
              if (r && r.ok) setNotice({ kind: 'ok', text: r.noChanges ? t('pushNoChanges') : t('pushDone', { n: r.fileCount }) })
            },
          }, busy === 'push' ? t('pushing') : t('pushNow')),
          !ready && h('span', { className: 'dmmc-desc' }, t('configureFirst'))),
        ready && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('div', { className: 'dmmc-row' },
            h('label', null, t('pullTitle')),
            h(Btn, {
              disabled: !!busy,
              onClick: async () => {
                const r = await run('instances', () => api.get('/sync/instances'))
                if (r && r.instances) {
                  setInstances(r.instances)
                  setPlan(null)
                  // 默认选中本机实例；本机尚未推送过则置空（避免选中不存在的实例）
                  setInstance(r.instances.some((i) => i.instanceId === r.self) ? r.self : '')
                }
              },
            }, t('loadInstances'))),
          instances && instances.length === 0 && h('p', { className: 'dmmc-desc' }, t('noInstances')),
          instances && instances.length > 0 && h('div', { className: 'dmmc-row' },
            h('select', { className: 'dmmc-select', value: instance, onChange: (e) => { setInstance(e.target.value); setPlan(null) } },
              h('option', { value: '' }, '—'),
              instances.map((i) => h('option', { key: i.instanceId, value: i.instanceId },
                `${i.instanceId}${i.instanceId === (status && status.instanceId) ? '（' + t('selfBadge') + '）' : ''} · ${i.fileCount} ${t('files')} · ${fmtTime(i.updatedAt, '-')}`))),
            h(Btn, {
              disabled: !!busy || !instance,
              onClick: async () => {
                const r = await run('preview', () => api.get(`/sync/preview?instance=${encodeURIComponent(instance)}`))
                if (r && r.plan) setPlan(r.plan)
              },
            }, t('previewPull')),
            plan && h(Btn, {
              primary: true, disabled: !!busy,
              onClick: async () => {
                if (!confirm(t('pullConfirm', { id: instance }))) return
                const r = await run('pull', () => api.post('/sync/pull', { instance }))
                if (r && r.ok) { setPlan(null); setNotice({ kind: 'ok', text: t('pulled', { id: instance, n: r.written.length, snap: r.safetySnapshot || '-' }) }) }
              },
            }, t('pullApply'))),
          plan && h(PlanList, { t, plan })))
    }

    // ── 备份 / 快照 ────────────────────────────────────────────────────────────

    function BackupCard({ t, busy, run, setNotice }) {
      const [snapshots, setSnapshots] = useState(null)
      const [restorePlan, setRestorePlan] = useState(null) // {name, plan}
      const load = async () => {
        try {
          const r = await api.get('/snapshots')
          setSnapshots(r.snapshots || [])
        } catch (e) { setNotice({ kind: 'err', text: String(e && e.message || e) }) }
      }
      useEffect(() => { void load() }, [])
      return h(Card, { title: t('backup'), desc: t('backupDesc') },
        h('div', { className: 'dmmc-row' },
          h(Btn, {
            primary: true, disabled: !!busy,
            onClick: async () => {
              const r = await run('snapshot', () => api.post('/snapshot', {}))
              if (r && r.ok) { setNotice({ kind: 'ok', text: `${r.name}（${r.count} ${t('files')} · ${fmtBytes(r.bytes)}）` }); await load() }
            },
          }, busy === 'snapshot' ? t('snapshotRunning') : t('snapshotNow')),
          h(Btn, {
            disabled: !!busy,
            onClick: async () => {
              await run('export', async () => {
                const res = await fetch(API + '/export')
                if (!res.ok) { let b = null; try { b = await res.json() } catch { /* ignore */ } throw new Error((b && b.error) || `HTTP ${res.status}`) }
                const disposition = res.headers.get('content-disposition') || ''
                const m = disposition.match(/filename="([^"]+)"/)
                downloadBlob(await res.blob(), m ? m[1] : 'dsh-mm-config-backup.zip')
                return {}
              })
            },
          }, t('exportZip'))),
        h('div', { className: 'dmmc-row' }, h('label', null, t('snapshots')), h('div', { className: 'dmmc-spacer' }), h(Btn, { onClick: load }, t('refresh'))),
        snapshots && snapshots.length === 0 && h('p', { className: 'dmmc-desc' }, t('noSnapshots')),
        snapshots && snapshots.length > 0 && h('div', { className: 'dmmc-list' },
          snapshots.map((s) => h('div', { className: 'dmmc-li', key: s.name },
            h('span', { className: 'dmmc-mono', style: { flex: 1 }, title: s.name }, s.name),
            h('span', { className: 'dmmc-desc' }, `${fmtTime(s.createdAt, '-')} · ${fmtBytes(s.size)}`),
            h(Btn, {
              disabled: !!busy,
              onClick: async () => {
                const r = await run('restore-preview', () => api.post('/snapshots/preview', { name: s.name }))
                if (r && r.plan) setRestorePlan({ name: s.name, plan: r.plan })
              },
            }, t('restore')),
            h(Btn, {
              disabled: !!busy,
              onClick: async () => {
                await run('download-snap', async () => {
                  const res = await fetch(API + '/snapshots/download?name=' + encodeURIComponent(s.name))
                  if (!res.ok) throw new Error(`HTTP ${res.status}`)
                  downloadBlob(await res.blob(), s.name)
                  return {}
                })
              },
            }, t('download')),
            h(Btn, {
              danger: true, disabled: !!busy,
              onClick: async () => {
                if (!confirm(t('deleteConfirm', { name: s.name }))) return
                const r = await run('delete-snap', () => api.post('/snapshots/delete', { name: s.name }))
                if (r && r.ok) await load()
              },
            }, t('deleteIt'))))),
        restorePlan && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h(PlanList, { t, plan: restorePlan.plan }),
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              primary: true, disabled: !!busy,
              onClick: async () => {
                if (!confirm(t('restoreConfirm', { name: restorePlan.name }))) return
                const r = await run('restore', () => api.post('/snapshots/restore', { name: restorePlan.name }))
                if (r && r.ok) { setRestorePlan(null); setNotice({ kind: 'ok', text: t('restored', { n: r.written.length, snap: r.safetySnapshot || '-' }) }); await load() }
              },
            }, t('pullApply')),
            h(Btn, { disabled: !!busy, onClick: () => setRestorePlan(null) }, t('importCancel')))))
    }

    // ── 导入 ───────────────────────────────────────────────────────────────────

    function ImportCard({ t, busy, run, setNotice }) {
      const fileRef = useRef(null)
      const [pending, setPending] = useState(null) // {buf, manifest, plan, name}
      return h(Card, { title: t('importTitle'), desc: t('importDesc') },
        h('input', {
          ref: fileRef, type: 'file', accept: '.zip,application/zip', style: { display: 'none' },
          onChange: async (e) => {
            const file = e.target.files && e.target.files[0]
            e.target.value = ''
            if (!file) return
            await run('import-preview', async () => {
              const buf = await file.arrayBuffer()
              const r = await api.upload('/import/preview', buf)
              if (r && r.plan) { setPending({ buf, manifest: r.manifest, plan: r.plan, name: file.name }) }
              return {}
            })
          },
        }),
        h('div', { className: 'dmmc-row' },
          h(Btn, { disabled: !!busy, onClick: () => fileRef.current && fileRef.current.click() }, t('pickFile'))),
        pending && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('div', { className: 'dmmc-row' },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, pending.name),
            h(Badge, null, `${pending.plan.length} ${t('files')}`),
            pending.manifest && pending.manifest.includeCredentials === true && h(Badge, { tone: 'warn' }, '.credentials.yaml')),
          pending.manifest && pending.manifest.createdAt && h('p', { className: 'dmmc-desc' }, `${t('importPlan')} · ${fmtTime(pending.manifest.createdAt, '-')}${pending.manifest.host ? ' · ' + pending.manifest.host : ''}`),
          h(PlanList, { t, plan: pending.plan }),
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              primary: true, disabled: !!busy,
              onClick: async () => {
                const r = await run('import-apply', () => api.upload('/import/apply', pending.buf))
                if (r && r.ok) { setPending(null); setNotice({ kind: 'ok', text: t('imported', { n: r.written.length, snap: r.safetySnapshot || '-' }) }) }
              },
            }, t('importApply')),
            h(Btn, { disabled: !!busy, onClick: () => setPending(null) }, t('importCancel')))))
    }

    function PlanList({ t, plan }) {
      const tone = { new: 'ok', overwrite: 'warn', same: undefined }
      return h('div', { className: 'dmmc-files' },
        plan.map((p) => h('div', { key: p.path, className: 'dmmc-row', style: { padding: '2px 0' } },
          h('span', { className: 'dmmc-mono', style: { flex: 1 } }, p.path),
          p.warn && h(Badge, { tone: 'warn' }, h('span', { title: p.warn }, '⚠')),
          h(Badge, { tone: tone[p.action] }, t('plan' + p.action[0].toUpperCase() + p.action.slice(1))))))
    }

    // ── 范围 ───────────────────────────────────────────────────────────────────

    function ScopeCard({ t, eff, busy, run, setNotice }) {
      const [includeCredentials, setIncludeCredentials] = useState(eff.includeCredentials === true)
      const [extraIncludes, setExtraIncludes] = useState(eff.extraIncludes || '')
      const [extraExcludes, setExtraExcludes] = useState(eff.extraExcludes || '')
      const [list, setList] = useState(null)
      useEffect(() => {
        setIncludeCredentials(eff.includeCredentials === true)
        setExtraIncludes(eff.extraIncludes || '')
        setExtraExcludes(eff.extraExcludes || '')
      }, [eff.includeCredentials, eff.extraIncludes, eff.extraExcludes])
      return h(Card, { title: t('scope') },
        h('label', { className: 'dmmc-check' },
          h('input', { type: 'checkbox', checked: includeCredentials, onChange: (e) => setIncludeCredentials(e.target.checked) }),
          h('span', null, t('includeCred'))),
        includeCredentials && h('div', { className: 'dmmc-note' }, t('includeCredWarn')),
        h('label', null, t('extraIncludes')),
        h('textarea', { className: 'dmmc-textarea', value: extraIncludes, placeholder: 'pet.json\nwsl-workspaces.json', onChange: (e) => setExtraIncludes(e.target.value) }),
        h('label', null, t('extraExcludes')),
        h('textarea', { className: 'dmmc-textarea', value: extraExcludes, onChange: (e) => setExtraExcludes(e.target.value) }),
        h('div', { className: 'dmmc-row' },
          h(Btn, {
            primary: true, disabled: !!busy,
            onClick: async () => {
              const r = await run('save-scope', () => api.put('/settings', { includeCredentials, extraIncludes, extraExcludes }))
              if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
            },
          }, t('saveScope')),
          h(Btn, {
            disabled: !!busy,
            onClick: async () => {
              if (list) { setList(null); return }
              const r = await run('files', () => api.get('/files'))
              if (r) setList(r)
            },
          }, list ? t('hideFiles') : t('viewFiles'))),
        list && h('p', { className: 'dmmc-desc' }, `${list.total} ${t('files')} · ${fmtBytes(list.bytes)}${list.skipped && list.skipped.length ? ` · ${t('skippedFiles')} ${list.skipped.length}` : ''}`),
        list && h('div', { className: 'dmmc-files' },
          list.files.map((f) => h('div', { key: f.path, className: 'dmmc-row', style: { padding: '2px 0' } },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, f.path),
            h('span', { className: 'dmmc-desc' }, fmtBytes(f.size))))))
    }

    // ── 注册 ───────────────────────────────────────────────────────────────────

    module.exports = {
      inject: ['slots'],
      apply(ctx) {
        let t = (key, vars) => {
          let out = ZH[key] ?? key
          if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
          return out
        }
        try {
          if (ctx.locale && typeof ctx.locale.register === 'function') {
            ctx.locale.register(NS, 'zh', ZH)
            ctx.locale.register(NS, 'en', EN)
            const bound = typeof ctx.locale.bind === 'function' ? ctx.locale.bind(NS) : null
            if (bound) {
              t = (key, vars) => {
                let out = bound(key) || key
                if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
                return out
              }
            }
          }
        } catch (e) { try { console.error('[dsh-mm-config] locale init:', e) } catch { /* ignore */ } }
        ctx.effect(() => {
          try {
            return ctx.slots.inject('settings.section', () => ctx.slots.register({
              name: 'settings.section',
              id: 'dsh-mm-config',
              order: 96,
              locale: NS,
              label: () => t('title'),
              inject: () => ({}),
            }, function DshMmConfigSettingsSection() {
              return h(SettingsPage, { t })
            }))
          } catch (e) {
            ;(globalThis.__dmmcErrors = globalThis.__dmmcErrors || []).push('settings:' + (e && e.message))
            throw e
          }
        }, 'dsh-mm-config: settings section')
        // 设置导航图标（id 与 section 对应）
        ctx.effect(() => {
          try {
            return ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
              name: 'settings.section.icon',
              id: 'dsh-mm-config',
              order: 96,
              label: () => t('title'),
              inject: () => ({}),
            }, function DshMmConfigSettingsIcon() {
              return h('svg', { viewBox: '0 0 36 36', width: 16, height: 16, 'aria-hidden': true },
                h('path', { fill: 'currentColor', d: 'M10.2 22.4h13.6a4.6 4.6 0 0 0 .9-9.1 7.2 7.2 0 0 0-13.9-2.1 5.2 5.2 0 0 0-.6 11.2z', opacity: 0.9 }),
                h('circle', { cx: 24.5, cy: 24.5, r: 4.6, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2 }))
            }))
          } catch { /* 图标槽位缺席不影响主页面 */ }
        }, 'dsh-mm-config: settings icon')
      },
    }

    return module.exports
  }
})
