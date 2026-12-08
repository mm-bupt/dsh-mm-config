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
     *    token 只写不回读（状态接口只给 authorized / hasGitToken）
     *  - 云同步卡片布局：标题行 = 同步方式 + 同步状态 + 同步按钮 + 「配置」折叠开关；
     *    配置区默认收起，展开后按「登录 → 仓库 → 场景」排列，可随时修改。
     *    任何执行中的操作都在标题行下方显示转圈 + 正在做什么。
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
    const Fragment = __React.Fragment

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
      exportZip: '导出备份（下载 zip）',
      snapshots: '本地快照',
      noSnapshots: '还没有快照',
      restore: '恢复',
      download: '下载',
      deleteIt: '删除',
      restoreConfirm: '恢复前会自动为当前配置拍一份安全快照。确定恢复快照「{name}」吗？（恢复后需重启生效）',
      deleteConfirm: '确定删除快照「{name}」？该操作不可撤销。',
      restored: '已恢复 {n} 个文件（安全快照：{snap}）。重启后生效。',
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
      // 同步（标题行）
      sync: '云同步',
      syncDesc: '场景分支的 config/ 目录就是配置本身：推送把本机配置写进去，恢复把它写回本机；多台设备同步同一个场景即共享同一份配置。恢复/切换前一律自动拍安全快照。',
      syncMode: '同步方式',
      modeOff: '不启用',
      modeUrl: 'Git 仓库（URL）',
      modeGithub: 'GitHub',
      modeSwitchConfirm: '切换同步方式会断开当前已配置的仓库与场景。确定切换到「{mode}」吗？',
      syncConfig: '配置',
      hideConfig: '收起配置',
      stUnconfigured: '未配置',
      stLoading: '检查中…',
      stCheckFailed: '状态未知',
      stNever: '尚未同步',
      stSynced: '已同步 · {name}',
      stDiff: '{n} 处未同步',
      stDiffDetail: '新增 {a} · 修改 {c} · 云端多出 {r}',
      pushNow: '推送',
      pullNow: '恢复',
      pushDone: '推送完成（{n} 个文件）',
      pushNoChanges: '云端已是最新，无需推送',
      pullConfirm: '将用场景「{name}」的云端配置覆盖本地，恢复前自动拍安全快照。确定继续？（恢复后需重启生效）',
      recheck: '重新检查',
      configureFirst: '请先展开配置完成连接',
      loadingRepos: '加载仓库中…',
      // 执行中反馈
      busyPrefix: '正在执行：',
      busyGeneric: '处理中',
      busyPush: '推送到云端',
      busyPull: '从云端恢复',
      busyPreview: '读取云端配置',
      busyCheck: '检查同步状态',
      busyScenarios: '读取场景列表',
      busySwitch: '切换场景',
      busyRepos: '加载仓库列表',
      busyRepoCreate: '创建仓库',
      busyRepoSelect: '切换仓库',
      busyLogin: '发起登录',
      busyLogout: '退出登录',
      busySave: '保存设置',
      busySnapshot: '打快照',
      busyExport: '导出备份',
      busyImport: '导入备份',
      busyConnect: '测试连接',
      busyMode: '切换同步方式',
      busyRestore: '恢复快照',
      busyGenericAction: '处理',
      busyWait: '上一个操作（{label}）仍在进行，请等待它完成或刷新页面',
      requestTimeout: '请求超时（{s} 秒），宿主可能正忙，请稍后重试',
      networkError: '网络错误：{err}',
      // Git 仓库 URL 模式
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
      // GitHub 登录（Device Flow）
      stepLogin: '登录',
      stepRepo: '仓库',
      stepScenario: '场景',
      loginGithub: '登录 GitHub',
      loggingIn: '等待你在浏览器完成授权…',
      deviceIntro: '在打开的 GitHub 页面输入这个一次性代码并授权（{min} 分钟内有效）：',
      copyCode: '复制代码',
      copied: '代码已复制，请粘贴到 GitHub 授权页',
      openGithub: '打开 GitHub 授权页',
      cancelLogin: '取消登录',
      logout: '退出登录',
      logoutConfirm: '退出登录会删除本机保存的 GitHub 令牌，并断开同步配置。确定退出？',
      loggedAs: '已登录：{user}',
      account: '账号',
      oauthScopeNote: '授权范围：repo（读写你的仓库，用于推送/拉取配置与创建仓库）。令牌只存本机凭据库，不进设置、备份与仓库。',
      appAdvanced: 'OAuth 应用设置（高级）',
      appUsing: '当前使用：{source}',
      appSourceBuiltin: '内置 OAuth App',
      appSourceEnv: '环境变量',
      appSourceSettings: '自定义 Client ID',
      clientId: 'Client ID',
      saveApp: '保存 Client ID',
      appSaved: 'Client ID 已保存',
      appMissing: '未配置 GitHub OAuth App 的 Client ID，无法登录。请在下方填写，或联系插件作者在内置配置中补齐。',
      clearClient: '恢复内置应用',
      // 仓库（下拉）
      repo: '仓库',
      repoHint: '默认 {name}。下拉选择已有仓库；选到账号下不存在的仓库会提示新建。',
      useRepo: '使用该仓库',
      repoInUse: '同步仓库：{name}',
      repoNewOther: '＋ 新建其它仓库…',
      repoMissingOption: '{name} — 不存在，可新建',
      repoMissingHint: '你的账号下还没有「{name}」，可以直接创建（默认私有）。',
      repoName: '仓库名',
      repoOwner: '所有者（留空 = 自己）',
      createPrivate: '创建为私有仓库（推荐）',
      createPublicWarn: '⚠ 公开仓库任何人都能看到你的配置备份，会导致信息泄露！请仅在确认备份不含任何敏感信息时才创建为公开仓库。',
      createRepoBtn: '创建并使用',
      createRepoConfirm: '将在 GitHub 上创建仓库「{name}」（{visibility}）。确定？',
      visibilityPrivate: '私有',
      visibilityPublic: '公开',
      publicRepoWarn: '⚠ 这是公开仓库：配置备份包含机器配置与插件设置，推送到公开仓库会导致信息泄露。确定要使用吗？',
      publicBadge: '公开',
      privateBadge: '私有',
      repoLoadFailed: '仓库列表加载失败：{err}',
      refreshRepos: '刷新列表',
      repoCount: '{n} 个仓库',
      // 场景
      scenario: '应用场景',
      scenarioDesc: '每个场景对应仓库的一个分支（main 或 release/场景名），保存一份配置；默认场景为 main。',
      scenarioCurrent: '当前场景：{name}',
      scenarioInheritHint: '新场景默认继承「当前场景」的配置：以所选场景的分支为起点创建新分支，本地配置保持不变。',
      newScenarioBtn: '＋ 新建场景',
      scenarioName: '场景名（字母、数字、- _ .）',
      inheritFrom: '继承自',
      createScenario: '创建',
      cancelCreate: '取消',
      switchTo: '切换',
      currentBadge: '当前',
      noRemote: '尚未推送',
      scenarioCreated: '已创建场景「{s}」（分支 {b}）{pushed}',
      branchPushed: '，已推送到远端',
      branchPending: '，远端分支将在首次推送时创建',
      scenarioListFailed: '场景列表加载失败：{err}',
      // 切换闸门
      unsyncedTitle: '本地配置尚未同步',
      unsyncedNever: '当前本地配置还没有同步到场景「{name}」。切换前需要先把现有本地配置同步（推送）或放弃。',
      unsyncedChanges: '当前本地配置相对场景「{name}」有 {n} 处未同步的更改（新增 {a} · 修改 {c} · 云端多出 {r}）。切换前需要先同步（推送）或放弃。',
      gateSync: '立即同步，然后继续',
      gateSyncHint: '把本地配置推送到当前场景「{name}」，再继续切换。',
      gateDiscard: '放弃本地更改，继续',
      gateDiscardHint: '本地未同步的更改不会上传；若目标场景含配置，将用它覆盖本地（写前自动拍安全快照，可随时恢复）。',
      gateCancel: '取消',
      gateDiscardConfirm: '将放弃本地未同步的更改并继续。切换前会自动拍一份安全快照，可随时恢复。确定继续？',
      // 切换预览 / 恢复预览
      switchPreview: '切换到场景「{s}」',
      restorePreview: '从场景「{name}」恢复',
      targetNoBackup: '目标场景还没有任何配置：切换后本地配置保持不变，之后的推送会写入该场景。',
      applyFromScenario: '将用场景「{s}」的云端配置覆盖本地（写前自动拍安全快照，重启后生效）。',
      confirmSwitch: '确认切换',
      confirmPull: '确认恢复',
      switched: '已切换到场景「{s}」{applied}',
      switchedApplied: '，并回写 {n} 个文件（安全快照：{snap}）',
      switchedKept: '，本地配置保持不变',
      pulled: '已从场景「{name}」恢复 {n} 个文件（安全快照：{snap}）。重启后生效。',
      pullNoBackup: '云端场景「{name}」还没有配置，先推送一次。',
      // 范围
      scope: '备份范围',
      includeCred: '包含凭据库（.credentials.yaml）',
      includeCredWarn: '开启后备份包/云端会包含各服务商令牌。仓库必须是私有的，请谨慎开启（开启后不允许使用公开仓库）。',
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
      exportZip: 'Export backup (download zip)',
      snapshots: 'Local snapshots',
      noSnapshots: 'No snapshots yet',
      restore: 'Restore',
      download: 'Download',
      deleteIt: 'Delete',
      restoreConfirm: 'A safety snapshot of the current config is taken first. Restore snapshot "{name}"? (Restart required.)',
      deleteConfirm: 'Delete snapshot "{name}"? This cannot be undone.',
      restored: 'Restored {n} files (safety snapshot: {snap}). Restart to take effect.',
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
      syncDesc: 'The config/ directory of a scenario branch is the config itself: push writes your local config there, restore writes it back; devices sharing a scenario share one config. A safety snapshot is taken before any restore or switch.',
      syncMode: 'Sync mode',
      modeOff: 'Off',
      modeUrl: 'Git repo (URL)',
      modeGithub: 'GitHub',
      modeSwitchConfirm: 'Switching the sync mode disconnects the configured repository and scenario. Switch to "{mode}"?',
      syncConfig: 'Configure',
      hideConfig: 'Hide settings',
      stUnconfigured: 'Not configured',
      stLoading: 'Checking…',
      stCheckFailed: 'Status unknown',
      stNever: 'Never synced',
      stSynced: 'In sync · {name}',
      stDiff: '{n} unsynced',
      stDiffDetail: 'new {a} · modified {c} · remote-only {r}',
      pushNow: 'Push',
      pullNow: 'Restore',
      pushDone: 'Pushed ({n} files)',
      pushNoChanges: 'Cloud is already up to date',
      pullConfirm: 'Local files will be overwritten with the cloud config of scenario "{name}"; a safety snapshot is taken first. Continue? (Restart required.)',
      recheck: 'Re-check',
      configureFirst: 'Expand Configure to finish the connection first',
      loadingRepos: 'Loading repositories…',
      busyPrefix: 'Working: ',
      busyGeneric: 'processing',
      busyPush: 'pushing to cloud',
      busyPull: 'restoring from cloud',
      busyPreview: 'reading cloud config',
      busyCheck: 'checking sync status',
      busyScenarios: 'loading scenarios',
      busySwitch: 'switching scenario',
      busyRepos: 'loading repositories',
      busyRepoCreate: 'creating repository',
      busyRepoSelect: 'switching repository',
      busyLogin: 'starting sign-in',
      busyLogout: 'signing out',
      busySave: 'saving settings',
      busySnapshot: 'taking snapshot',
      busyExport: 'exporting backup',
      busyImport: 'importing backup',
      busyConnect: 'testing connection',
      busyMode: 'switching sync mode',
      busyRestore: 'restoring snapshot',
      busyGenericAction: 'processing',
      busyWait: 'The previous operation ({label}) is still running — wait for it or reload the page',
      requestTimeout: 'Request timed out ({s}s); the host may be busy. Try again shortly',
      networkError: 'Network error: {err}',
      repoUrl: 'Repository URL (https)',
      branch: 'Branch',
      token: 'Access token',
      tokenSaved: 'saved (type to replace)',
      tokenEmpty: 'not set',
      clearToken: 'Clear token',
      tokenCleared: 'Token cleared',
      gitPath: 'Path to git executable',
      username: 'Username (optional)',
      usernameHint: 'Empty = provider default: x-access-token for GitHub, oauth2 otherwise',
      riskUnknown: 'Repo privacy cannot be verified for this host. Config backups carry machine settings; pushing to a public repo leaks them. Make sure the repo is private.',
      riskAccept: 'I understand the risk; the repo is private',
      testAndSave: 'Test & save',
      saved: 'Saved',
      disconnect: 'Disconnect',
      stepLogin: 'Sign in',
      stepRepo: 'Repository',
      stepScenario: 'Scenario',
      loginGithub: 'Sign in with GitHub',
      loggingIn: 'Waiting for you to authorize in the browser…',
      deviceIntro: 'Enter this one-time code on the GitHub page that opened (valid for {min} min):',
      copyCode: 'Copy code',
      copied: 'Code copied — paste it on the GitHub page',
      openGithub: 'Open GitHub authorization page',
      cancelLogin: 'Cancel',
      logout: 'Sign out',
      logoutConfirm: 'Signing out removes the stored GitHub token on this machine and disconnects sync. Continue?',
      loggedAs: 'Signed in as {user}',
      account: 'Account',
      oauthScopeNote: 'Scope: repo (read/write your repositories to push/pull config and create repos). The token stays in the host credential vault — never in settings, backups or the repo.',
      appAdvanced: 'OAuth app settings (advanced)',
      appUsing: 'Using: {source}',
      appSourceBuiltin: 'built-in OAuth app',
      appSourceEnv: 'environment variable',
      appSourceSettings: 'custom Client ID',
      clientId: 'Client ID',
      saveApp: 'Save Client ID',
      appSaved: 'Client ID saved',
      appMissing: 'No GitHub OAuth app Client ID is configured, so sign-in is unavailable. Enter one below or ask the plugin author to set the built-in one.',
      clearClient: 'Use built-in app',
      repo: 'Repository',
      repoHint: 'Defaults to {name}. Pick an existing repo from the list; picking one your account does not have offers to create it.',
      useRepo: 'Use this repo',
      repoInUse: 'Sync repo: {name}',
      repoNewOther: '＋ New other repo…',
      repoMissingOption: '{name} — missing, can create',
      repoMissingHint: 'Your account has no "{name}" yet; create it directly (private by default).',
      repoName: 'Repository name',
      repoOwner: 'Owner (empty = you)',
      createPrivate: 'Create as private repo (recommended)',
      createPublicWarn: '⚠ A public repo exposes your config backups to everyone — information leakage! Only create a public repo if you are sure the backups contain nothing sensitive.',
      createRepoBtn: 'Create & use',
      createRepoConfirm: 'Create repository "{name}" on GitHub ({visibility})?',
      visibilityPrivate: 'private',
      visibilityPublic: 'public',
      publicRepoWarn: '⚠ This repo is public: config backups contain machine settings and plugin config; pushing to a public repo leaks them. Use it anyway?',
      publicBadge: 'public',
      privateBadge: 'private',
      repoLoadFailed: 'Failed to load repositories: {err}',
      refreshRepos: 'Refresh list',
      repoCount: '{n} repos',
      scenario: 'Scenario',
      scenarioDesc: 'Each scenario maps to a repo branch (main or release/<name>) and keeps one config; the default scenario is main.',
      scenarioCurrent: 'Current scenario: {name}',
      scenarioInheritHint: 'A new scenario inherits the current scenario by default: its branch starts from the selected scenario and local config is left untouched.',
      newScenarioBtn: '＋ New scenario',
      scenarioName: 'Scenario name (letters, digits, - _ .)',
      inheritFrom: 'Inherit from',
      createScenario: 'Create',
      cancelCreate: 'Cancel',
      switchTo: 'Switch',
      currentBadge: 'current',
      noRemote: 'not pushed yet',
      scenarioCreated: 'Created scenario "{s}" (branch {b}){pushed}',
      branchPushed: ', pushed to remote',
      branchPending: ', remote branch is created on first push',
      scenarioListFailed: 'Failed to load scenarios: {err}',
      unsyncedTitle: 'Local config not synced',
      unsyncedNever: 'The local config has never been synced to scenario "{name}". Sync (push) or discard it before switching.',
      unsyncedChanges: 'The local config has {n} unsynced change(s) against scenario "{name}" (new {a} · modified {c} · remote-only {r}). Sync (push) or discard them before switching.',
      gateSync: 'Sync now, then continue',
      gateSyncHint: 'Pushes the local config to the current scenario "{name}", then continues.',
      gateDiscard: 'Discard local changes, continue',
      gateDiscardHint: 'Unsynced local changes are not uploaded; if the target scenario has a config it overwrites local files (a safety snapshot is taken first and can be restored any time).',
      gateCancel: 'Cancel',
      gateDiscardConfirm: 'Discard unsynced local changes and continue? A safety snapshot is taken first and can be restored any time.',
      switchPreview: 'Switch to scenario "{s}"',
      restorePreview: 'Restore from scenario "{name}"',
      targetNoBackup: 'The target scenario has no config yet: local config stays as is, and later pushes go to that scenario.',
      applyFromScenario: 'Local files will be overwritten with the cloud config of scenario "{s}" (a safety snapshot is taken first; restart to take effect).',
      confirmSwitch: 'Confirm switch',
      confirmPull: 'Confirm restore',
      switched: 'Switched to scenario "{s}"{applied}',
      switchedApplied: ', restored {n} files (safety snapshot: {snap})',
      switchedKept: ', local config kept',
      pulled: 'Restored {n} files from scenario "{name}" (safety snapshot: {snap}). Restart to take effect.',
      pullNoBackup: 'Scenario "{name}" has no cloud config yet — push once first.',
      scope: 'Backup scope',
      includeCred: 'Include credential store (.credentials.yaml)',
      includeCredWarn: 'When on, backups and the cloud copy contain provider tokens. The repo must be private; enable with care (public repos are then refused).',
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

    /** busy id → 文案键（标题行下方的转圈提示）。 */
    const BUSY_LABEL = {
      push: 'busyPush', pull: 'busyPull', preview: 'busyPreview', 'sync-check': 'busyCheck', 'scenario-list': 'busyScenarios',
      'scenario-switch': 'busySwitch', 'scenario-create': 'busySwitch', 'scenario': 'busyGeneric', repos: 'busyRepos', 'repo-create': 'busyRepoCreate',
      'repo-select': 'busyRepoSelect', 'oauth-begin': 'busyLogin', logout: 'busyLogout', 'save-app': 'busySave', 'git-binary': 'busySave', 'save-scope': 'busySave',
      'clear-token': 'busySave', 'clear-app': 'busySave', snapshot: 'busySnapshot', export: 'busyExport', 'import-preview': 'busyImport', 'import-apply': 'busyImport',
      'restore-preview': 'busyPreview', restore: 'busyRestore', connect: 'busyConnect', 'mode-off': 'busyMode', 'mode-github': 'busyMode', 'mode-url': 'busyMode', disconnect: 'busyMode',
    }

    // ── API ────────────────────────────────────────────────────────────────────

    const API = '/dsh-mm-config/api'
    /** 客户端请求超时：宿主卡住时必须报错并释放 busy，而不是让后续点击永远被忽略。 */
    const REQUEST_TIMEOUT_MS = 120000

    async function apiFetch(path, options = {}) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = ctrl ? setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS) : null
      try {
        return await fetch(API + path, { ...options, signal: ctrl ? ctrl.signal : undefined })
      } catch (e) {
        if (ctrl && ctrl.signal.aborted) throw new Error(tGlobal('requestTimeout', { s: Math.round(REQUEST_TIMEOUT_MS / 1000) }))
        throw new Error(tGlobal('networkError', { err: String(e && e.message || e) }))
      } finally { if (timer) clearTimeout(timer) }
    }

    /** 模块级文案（apiFetch 在组件树之外抛错，拿不到 t prop）。 */
    let tGlobal = (key, vars) => {
      let out = ZH[key] ?? key
      if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
      return out
    }

    async function apiJson(res) {
      let body = null
      try { body = await res.json() } catch { /* non-json */ }
      if (!res.ok || (body && body.error)) {
        const err = new Error((body && body.error) || `HTTP ${res.status}`)
        if (body && typeof body === 'object') {
          err.code = body.code
          err.status = res.status
          err.sync = body.sync
          err.repo = body.repo
        }
        throw err
      }
      return body
    }

    const api = {
      get: (path) => apiFetch(path).then(apiJson),
      post: (path, body) => apiFetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(apiJson),
      put: (path, body) => apiFetch(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(apiJson),
      upload: (path, buf) => apiFetch(path, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: buf }).then(apiJson),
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

    async function copyText(text) {
      try { await navigator.clipboard.writeText(text); return true } catch { /* fall through */ }
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        ta.remove()
        return ok
      } catch { return false }
    }

    // ── 样式 ───────────────────────────────────────────────────────────────────

    const STYLE_TEXT = `
     .dmmc-root { display: flex; flex-direction: column; gap: 16px; max-width: 820px; font-size: 13px; color: var(--dsw-alias-label-primary); }
     .dmmc-card { background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
     .dmmc-card h3 { margin: 0; font-size: 14px; font-weight: 600; }
     .dmmc-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
     .dmmc-head h3 { margin: 0; }
     .dmmc-desc { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
     .dmmc-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
     .dmmc-row label { color: var(--dsw-alias-label-secondary); min-width: 0; }
     .dmmc-col { display: flex; flex-direction: column; gap: 10px; }
     .dmmc-spacer { flex: 1; }
     .dmmc-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 4px 12px; font-size: 12px; cursor: pointer; line-height: 20px; display: inline-flex; align-items: center; gap: 6px; }
     .dmmc-btn:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
     .dmmc-btn:disabled { opacity: 0.5; cursor: default; }
     .dmmc-btn:active:not(:disabled) { transform: translateY(1px); }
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
     .dmmc-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 22px; letter-spacing: 3px; font-weight: 600; padding: 2px 10px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-2); user-select: all; }
     .dmmc-badge { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; padding: 0 8px; font-size: 11px; line-height: 18px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
     .dmmc-badge-ok { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
     .dmmc-badge-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }
     .dmmc-badge-err { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }
     .dmmc-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
     .dmmc-note { border: 1px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-state-warn-primary); background: var(--dsw-alias-bg-layer-2); border-radius: 6px; padding: 8px 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; display: flex; flex-direction: column; gap: 6px; }
     .dmmc-error { border-left-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
     .dmmc-ok { border-left-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
     .dmmc-list { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; overflow: hidden; }
     .dmmc-li { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-top: 1px solid var(--dsw-alias-border-l1); min-height: 30px; }
     .dmmc-li:first-child { border-top: none; }
     .dmmc-li:nth-child(odd) { background: var(--dsw-alias-bg-layer-2); }
     .dmmc-li-current { box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
     .dmmc-li-btn { border-top: 1px dashed var(--dsw-alias-border-l1); background: transparent !important; }
     .dmmc-files { max-height: 260px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 6px 10px; background: var(--dsw-alias-bg-base); }
     .dmmc-seg { display: inline-flex; border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px; overflow: hidden; }
     .dmmc-seg .dmmc-btn { border: none; border-radius: 0; background: transparent; color: var(--dsw-alias-label-secondary); }
     .dmmc-seg .dmmc-btn + .dmmc-btn { border-left: 1px solid var(--dsw-alias-border-l2); }
     .dmmc-seg .dmmc-btn-active { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); color: var(--dsw-alias-bg-base); font-weight: 600; box-shadow: inset 0 0 0 1px var(--dsw-alias-bg-base); }
     .dmmc-seg .dmmc-btn-active:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary)); }
     .dmmc-check { display: flex; align-items: flex-start; gap: 8px; cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
     .dmmc-check input { margin-top: 2px; }
     .dmmc-kv { display: grid; grid-template-columns: 72px 1fr; gap: 8px 12px; font-size: 12px; margin: 0; align-items: center; }
     .dmmc-kv dt { color: var(--dsw-alias-label-secondary); margin: 0; }
     .dmmc-kv dd { margin: 0; word-break: break-all; }
     .dmmc-steps { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
     .dmmc-step { font-size: 11px; line-height: 18px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
     .dmmc-step-done { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }
     .dmmc-step-active { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
     .dmmc-cfg { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 10px; background: var(--dsw-alias-bg-layer-2); }
     .dmmc-sub { border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-layer-1); }
     .dmmc-gate { border: 1px solid var(--dsw-alias-state-warn-primary); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-layer-2); }
     .dmmc-gate-title { font-weight: 600; color: var(--dsw-alias-state-warn-primary); font-size: 13px; }
     .dmmc-busy { display: flex; align-items: center; gap: 8px; color: var(--dsw-alias-brand-primary); font-size: 12px; padding: 4px 2px; }
     .dmmc-spin { display: inline-block; width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: dmmc-spin .8s linear infinite; flex: none; }
     .dmmc-spin-lg { width: 16px; height: 16px; }
     @keyframes dmmc-spin { to { transform: rotate(360deg) } }
     .dmmc-chevron { display: inline-block; transition: transform .15s; }
     .dmmc-chevron-open { transform: rotate(90deg); }
    `

    // ── 小控件 ─────────────────────────────────────────────────────────────────

    function Card({ title, desc, children }) {
      return h('section', { className: 'dmmc-card' },
        title ? h('h3', null, title) : null,
        desc ? h('p', { className: 'dmmc-desc' }, desc) : null,
        children)
    }

    function Btn({ children, primary, danger, busy: spinning, className, ...rest }) {
      const cls = ['dmmc-btn', primary ? 'dmmc-btn-primary' : '', danger ? 'dmmc-btn-danger' : '', className || ''].filter(Boolean).join(' ')
      return h('button', { type: 'button', className: cls, ...rest },
        spinning ? h('span', { className: 'dmmc-spin' }) : null,
        children)
    }

    function Badge({ tone, title, children }) {
      return h('span', { className: 'dmmc-badge' + (tone ? ' dmmc-badge-' + tone : ''), title }, children)
    }

    function Note({ tone, children }) {
      return h('div', { className: 'dmmc-note' + (tone ? ' dmmc-' + tone : '') }, children)
    }

    function Spinner({ large }) {
      return h('span', { className: 'dmmc-spin' + (large ? ' dmmc-spin-lg' : ''), 'aria-hidden': true })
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

    const branchOf = (name) => (!name || name === 'main' ? 'main' : 'release/' + name)

    /** GitHub 设备码输入页（地址固定；必须在用户点击的同步调用栈里 window.open，否则会被浏览器拦截）。 */
    const GITHUB_DEVICE_URL = 'https://github.com/login/device'

    /** 分段开关：options = [ [value, label], ... ]；busy 为当前操作 id，正在切换的分段内显示转圈。 */
    function Segmented({ value, options, onChange, disabled, busy }) {
      return h('div', { className: 'dmmc-seg', role: 'group' },
        options.map(([v, label]) => h(Btn, {
          key: v || '__off',
          className: value === v ? 'dmmc-btn-active' : '',
          disabled, 'aria-pressed': value === v,
          busy: busy === 'mode-' + (v || 'off'),
          onClick: () => onChange(v),
        }, label)))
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
        if (busy) {
          // 永不静默：被占用时明确告诉用户是什么还在跑
          setNotice({ kind: 'err', text: t('busyWait', { label: t(BUSY_LABEL[busy] || 'busyGenericAction') }) })
          return null
        }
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
      const busyText = busy ? t(BUSY_LABEL[busy] || 'busyGenericAction') : ''

      const eff = (status && status.settings) || {}

      return h('div', { className: 'dmmc-root' },
        h('style', null, STYLE_TEXT),
        statusError && h('div', { className: 'dmmc-note dmmc-error' }, `${t('error')}: ${statusError} `, h(Btn, { onClick: refresh }, t('retry'))),
        notice && h('div', { className: 'dmmc-note ' + (notice.kind === 'ok' ? 'dmmc-ok' : 'dmmc-error') },
          h('div', { className: 'dmmc-row' }, h('span', { style: { flex: 1 } }, notice.text), h(Btn, { onClick: () => setNotice(null) }, t('dismiss')))),
        busy && h('div', { className: 'dmmc-busy', role: 'status' }, h(Spinner, { large: true }), `${t('busyPrefix')}${busyText}…`),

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
      const icon = { push: '⬆', pull: '⬇', switch: '⇄', create: '＋' }
      let line = t('never')
      if (last) {
        const where = last.scenario ? ` (${last.scenario})` : ''
        line = `${icon[last.kind] || '•'} ${last.ok ? '✓' : '✗'} ${fmtTime(last.at, t('never'))}${where}${last.error ? ' — ' + last.error : ''}`
      }
      const gitRow = gitMissing && h('div', { className: 'dmmc-row' },
        h('label', null, t('gitPath')),
        h('input', { className: 'dmmc-input', value: gitBinary, placeholder: String.raw`C:\Program Files\Git\bin\git.exe`, onChange: (e) => setGitBinary(e.target.value) }),
        h(Btn, {
          busy: busy === 'git-binary', disabled: !!busy || !gitBinary.trim(),
          onClick: async () => {
            const r = await run('git-binary', () => api.put('/settings', { gitBinary: gitBinary.trim() }))
            if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
          },
        }, t('saved')))
      return h(Card, { title: t('overview') },
        h('dl', { className: 'dmmc-kv' },
          h('dt', null, t('instance')), h('dd', { className: 'dmmc-mono' }, status ? status.instanceId : '…'),
          h('dt', null, 'git'), h('dd', null, status ? (status.gitAvailable ? h(Badge, { tone: 'ok' }, t('gitOk')) : h(Badge, { tone: 'err' }, t('gitMissing'))) : '…'),
          h('dt', null, t('lastResult')), h('dd', null, line)),
        gitRow,
        h('div', { className: 'dmmc-row' }, h('div', { className: 'dmmc-spacer' }), h(Btn, { onClick: refresh }, t('refresh'))))
    }

    // ── 云同步：标题行 + 可收起的配置区 ───────────────────────────────────────

    /** 标题行上的同步状态徽标（由 /sync/check 驱动）。 */
    function SyncBadge({ t, sync, ready }) {
      if (!ready) return h(Badge, { title: t('configureFirst') }, h('span', { className: 'dmmc-dot' }), t('stUnconfigured'))
      if (!sync || sync.loading) return h(Badge, null, h(Spinner), t('stLoading'))
      if (sync.error) return h(Badge, { tone: 'err', title: sync.error }, t('stCheckFailed'))
      const name = sync.scenario || sync.branch || 'main'
      if (sync.neverPushed) return h(Badge, { tone: 'warn', title: sync.reason || '' }, h('span', { className: 'dmmc-dot' }), t('stNever'), ' · ', name)
      if (sync.synced) return h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('stSynced', { name }))
      const n = sync.added.length + sync.changed.length + sync.removed.length
      const detail = t('stDiffDetail', { a: sync.added.length, c: sync.changed.length, r: sync.removed.length })
      return h(Badge, { tone: 'warn', title: detail }, h('span', { className: 'dmmc-dot' }), t('stDiff', { n }), ' · ', name)
    }

    function SyncCard({ t, status, eff, busy, run, setNotice, refresh }) {
      const mode = eff.mode || ''
      const gh = (status && status.github) || {}
      const configured = mode === 'github' ? !!eff.repoFullName : mode === 'url' ? !!eff.repoUrl : false
      const ready = configured && (mode === 'url' || gh.authorized)
      const [open, setOpen] = useState(!configured)
      const [sync, setSync] = useState(null)
      const [seq, setSeq] = useState(0)
      const [restorePlan, setRestorePlan] = useState(null)

      // 未就绪（未选仓库 / 未登录）时自动展开配置区，引导完成登录；配置完成后不自动收起（用户自己收）
      useEffect(() => { if (mode && !ready) setOpen(true) }, [mode, ready])

      // 同步状态：就绪时自动检查；seq / 仓库 / 场景变化时重新检查（推送、恢复、切换后由 bump() 触发）
      useEffect(() => {
        if (!ready) { setSync(null); return }
        let alive = true
        setSync({ loading: true })
        api.post('/sync/check')
          .then((r) => { if (alive) setSync(r) })
          .catch((e) => { if (alive) setSync({ error: String(e && e.message || e) }) })
        return () => { alive = false }
      }, [ready, seq, eff.repoFullName, eff.scenario, eff.branch, eff.repoUrl])
      const bump = () => setSeq((n) => n + 1)

      // 切换方式：目标与当前相同 → 无操作；已有连接配置时先确认再断开，避免残留配置被新模式误用。
      // 「不启用」也要持久化（mode: ''），否则刷新后会回到旧模式。
      const selectMode = async (m) => {
        if (m === mode) return
        if ((eff.repoUrl || eff.repoFullName) && !confirm(t('modeSwitchConfirm', { mode: m === 'github' ? t('modeGithub') : m === 'url' ? t('modeUrl') : t('modeOff') }))) return
        await run('mode-' + (m || 'off'), async () => {
          if (eff.repoUrl || eff.repoFullName) await api.post('/repo/disconnect')
          await api.put('/settings', { mode: m })
          return {}
        })
      }

      const onPush = async () => {
        const r = await run('push', () => api.post('/sync/push'))
        if (r && r.ok) {
          setNotice({ kind: 'ok', text: r.noChanges ? t('pushNoChanges') : t('pushDone', { n: r.fileCount }) })
          bump()
        }
      }
      const onRestorePreview = async () => {
        const r = await run('preview', () => api.get('/sync/preview'))
        if (!r) return
        if (!r.plan || r.total === 0) { setNotice({ kind: 'err', text: t('pullNoBackup', { name: eff.scenario || eff.branch || 'main' }) }); return }
        setRestorePlan(r)
      }
      const onRestore = async () => {
        if (!confirm(t('pullConfirm', { name: eff.scenario || eff.branch || 'main' }))) return
        const r = await run('pull', () => api.post('/sync/pull'))
        if (r && r.ok) {
          setRestorePlan(null)
          setNotice({ kind: 'ok', text: t('pulled', { name: eff.scenario || eff.branch || 'main', n: r.written.length, snap: r.safetySnapshot || '-' }) })
          bump()
        }
      }

      const modeSeg = h(Segmented, {
        value: mode, busy, disabled: !!busy, onChange: selectMode,
        options: [['', t('modeOff')], ['github', t('modeGithub')], ['url', t('modeUrl')]],
      })
      // 标题行只展示结果：当前模式徽标 + 同步状态 + 操作按钮；模式选择在配置区里
      const modeLabel = mode === 'github' ? t('modeGithub') : mode === 'url' ? t('modeUrl') : t('modeOff')
      const modeBadge = h(Badge, { tone: mode ? 'ok' : undefined, title: `${t('syncMode')}: ${modeLabel}` }, h('span', { className: 'dmmc-dot' }), modeLabel)
      const pushBtn = h(Btn, { key: 'push', primary: true, busy: busy === 'push', disabled: !!busy || !ready, onClick: onPush, title: t('pushNow') }, t('pushNow'))
      const pullBtn = h(Btn, {
        key: 'pull', busy: busy === 'pull', title: t('pullNow'), onClick: onRestorePreview,
        disabled: !!busy || !ready || !sync || sync.loading || !!sync.error || sync.neverPushed,
      }, t('pullNow'))
      const recheckBtn = ready && h(Btn, { key: 'recheck', disabled: !!busy || !sync || sync.loading, onClick: bump, title: t('recheck') }, sync && sync.loading ? h(Spinner) : '⟳')
      // 配置开关：纯图标按钮（折叠 ▸ / 展开 ▾）
      const toggle = h(Btn, {
        onClick: () => setOpen(!open), 'aria-expanded': open, 'aria-label': t('syncConfig'),
        title: open ? t('hideConfig') : t('syncConfig'),
      }, h('span', { className: 'dmmc-chevron' + (open ? ' dmmc-chevron-open' : '') }, '▸'))

      const restoreDrawer = restorePlan && h('div', { className: 'dmmc-sub' },
        h('div', { className: 'dmmc-row' },
          h('strong', null, t('restorePreview', { name: restorePlan.scenario || restorePlan.branch || 'main' })),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, { primary: true, busy: busy === 'pull', disabled: !!busy, onClick: onRestore }, t('confirmPull')),
          h(Btn, { disabled: !!busy, onClick: () => setRestorePlan(null) }, t('gateCancel'))),
        h(PlanList, { t, plan: restorePlan.plan }))

      // 配置区：第一行是模式选择，其后是当前模式的配置
      const modeRow = h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 }, title: t('syncDesc') }, t('syncMode')),
        modeSeg)
      const config = open && h('div', { className: 'dmmc-cfg' },
        modeRow,
        mode === 'github' && h(GithubConfig, { t, status, eff, busy, run, setNotice, refresh, bump, seq }),
        mode === 'url' && h(UrlSync, { t, status, eff, busy, run, setNotice }))

      return h(Card, { title: null },
        h('div', { className: 'dmmc-head' },
          h('h3', null, t('sync')),
          modeBadge,
          mode && h(SyncBadge, { t, sync, ready }),
          h('div', { className: 'dmmc-spacer' }),
          pushBtn, pullBtn, recheckBtn,
          toggle),
        restoreDrawer,
        config)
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
      const unknownHost = hostKindOf(repoUrl) === 'generic'
      const clearTokenBtn = status && status.hasGitToken && h(Btn, {
        danger: true, busy: busy === 'clear-token', disabled: !!busy,
        onClick: async () => {
          const r = await run('clear-token', () => api.post('/repo/token/clear'))
          if (r && r.ok) setNotice({ kind: 'ok', text: t('tokenCleared') })
        },
      }, t('clearToken'))
      return h('div', { className: 'dmmc-col' },
        h('div', { className: 'dmmc-row' }, h('label', null, t('repoUrl')), h('input', { className: 'dmmc-input', value: repoUrl, placeholder: 'https://example.com/owner/repo.git', onChange: (e) => setRepoUrl(e.target.value) })),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('branch')), h('input', { className: 'dmmc-input', style: { maxWidth: 160 }, value: branch, onChange: (e) => setBranch(e.target.value) }),
          h('label', null, t('username')), h('input', { className: 'dmmc-input', style: { maxWidth: 200 }, value: username, placeholder: 'oauth2', onChange: (e) => setUsername(e.target.value) })),
        h('p', { className: 'dmmc-desc' }, t('usernameHint')),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('token')),
          h('input', { className: 'dmmc-input', type: 'password', value: token, placeholder: status && status.hasGitToken ? t('tokenSaved') : t('tokenEmpty'), onChange: (e) => setToken(e.target.value) }),
          clearTokenBtn),
        unknownHost && h(Note, null, t('riskUnknown')),
        unknownHost && h('label', { className: 'dmmc-check' }, h('input', { type: 'checkbox', checked: risk, onChange: (e) => setRisk(e.target.checked) }), h('span', null, t('riskAccept'))),
        h('div', { className: 'dmmc-row' },
          h(Btn, {
            primary: true, busy: busy === 'connect', disabled: !!busy || !repoUrl || (unknownHost && !risk),
            onClick: async () => {
              const r = await run('connect', () => api.post('/repo/connect', { repoUrl, branch, token: token || undefined, username: username || undefined, allowUnverifiedHost: risk }))
              if (r && r.ok) { setToken(''); setNotice({ kind: 'ok', text: t('saved') }) }
            },
          }, t('testAndSave')),
          eff.repoUrl && h(Btn, { danger: true, busy: busy === 'disconnect', disabled: !!busy, onClick: () => run('disconnect', () => api.post('/repo/disconnect')) }, t('disconnect'))))
    }

    // ── GitHub 配置区：登录 → 仓库（下拉）→ 场景 ──────────────────────────────

    function GithubConfig({ t, status, eff, busy, run, setNotice, refresh, bump, seq }) {
      const gh = (status && status.github) || {}
      const configured = !!eff.repoFullName
      const stepBadge = (n, label, state) => h('span', { className: 'dmmc-step' + (state ? ' dmmc-step-' + state : '') }, `${n} ${state === 'done' ? '✓ ' : ''}${label}`)
      const steps = configured ? null : h('div', { className: 'dmmc-steps' },
        stepBadge(1, t('stepLogin'), gh.authorized ? 'done' : 'active'), '→',
        stepBadge(2, t('stepRepo'), gh.authorized && !configured ? 'active' : ''), '→',
        stepBadge(3, t('stepScenario'), ''))
      return h('div', { className: 'dmmc-col' },
        steps,
        h(GithubLogin, { t, status, eff, busy, run, setNotice, refresh }),
        gh.authorized && h(RepoRow, { t, status, eff, busy, run, setNotice, refresh, bump }),
        gh.authorized && configured && h(ScenarioSection, { t, status, eff, busy, run, setNotice, refresh, bump, seq }))
    }

    /** 账号行：Device Flow 登录 / 已登录信息 + 退出。 */
    function GithubLogin({ t, status, eff, busy, run, setNotice, refresh }) {
      const gh = (status && status.github) || {}
      const flow = gh.flow || { phase: 'idle' }
      const pending = flow.phase === 'pending'
      const [showApp, setShowApp] = useState(!gh.appConfigured)
      const [clientId, setClientId] = useState('')
      const [copied, setCopied] = useState(false)

      // 授权进行中：轮询宿主状态（宿主负责向 GitHub 轮询）
      useEffect(() => {
        if (!pending) return
        const id = setInterval(async () => {
          try {
            const s = await api.get('/oauth/status')
            if (s.authorized || (s.flow && s.flow.phase === 'error')) {
              clearInterval(id)
              await refresh()
              if (s.flow && s.flow.phase === 'error') setNotice({ kind: 'err', text: s.flow.error || 'oauth failed' })
            }
          } catch { /* keep polling */ }
        }, 2000)
        return () => clearInterval(id)
      }, [pending])
      useEffect(() => { setCopied(false) }, [flow.userCode])

      const mins = flow.expiresAt ? Math.max(1, Math.ceil((flow.expiresAt - Date.now()) / 60000)) : 15
      const sourceLabel = { builtin: t('appSourceBuiltin'), env: t('appSourceEnv'), settings: t('appSourceSettings') }[gh.appSource] || ''
      const appToggle = h(Btn, { onClick: () => setShowApp(!showApp) }, t('appAdvanced'))

      const appPanel = showApp && h('div', { className: 'dmmc-sub' },
        h('div', { className: 'dmmc-row' },
          h('label', null, t('clientId')),
          h('input', { className: 'dmmc-input', value: clientId, placeholder: eff.githubClientId || 'Ov23li…', onChange: (e) => setClientId(e.target.value) }),
          h(Btn, {
            busy: busy === 'save-app', disabled: !!busy || !clientId.trim(),
            onClick: async () => {
              const r = await run('save-app', () => api.put('/settings', { githubClientId: clientId.trim() }))
              if (r && r.ok) { setClientId(''); setNotice({ kind: 'ok', text: t('appSaved') }) }
            },
          }, t('saveApp')),
          eff.githubClientId && h(Btn, { danger: true, busy: busy === 'clear-app', disabled: !!busy, onClick: () => run('clear-app', () => api.put('/settings', { githubClientId: null })) }, t('clearClient'))))

      let body
      if (gh.authorized) {
        body = h('div', { className: 'dmmc-col' },
          h('div', { className: 'dmmc-row' },
            h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('loggedAs', { user: (gh.user && (gh.user.name || gh.user.login)) || '?' })),
            h('div', { className: 'dmmc-spacer' }),
            sourceLabel && h('span', { className: 'dmmc-desc' }, t('appUsing', { source: sourceLabel })),
            appToggle,
            h(Btn, { danger: true, busy: busy === 'logout', disabled: !!busy, onClick: () => { if (confirm(t('logoutConfirm'))) run('logout', () => api.post('/oauth/logout')) } }, t('logout'))),
          showApp && appPanel)
      } else if (pending) {
        const codeRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-code' }, flow.userCode),
          h(Btn, { primary: true, onClick: async () => { if (await copyText(flow.userCode || '')) { setCopied(true); setNotice({ kind: 'ok', text: t('copied') }) } } }, copied ? '✓ ' + t('copyCode') : t('copyCode')),
          h(Btn, { onClick: () => window.open(flow.verificationUri || GITHUB_DEVICE_URL, '_blank') }, t('openGithub')))
        const waitRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-busy' }, h(Spinner), t('loggingIn')),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, { danger: true, disabled: !!busy, onClick: () => run('oauth-cancel', () => api.post('/oauth/cancel')) }, t('cancelLogin')))
        body = h('div', { className: 'dmmc-col' },
          h(Note, { tone: 'ok' }, h('div', null, t('deviceIntro', { min: mins })), codeRow),
          waitRow)
      } else {
        body = h('div', { className: 'dmmc-col' },
          h('p', { className: 'dmmc-desc' }, t('oauthScopeNote')),
          !gh.appConfigured && h(Note, { tone: 'error' }, t('appMissing')),
          flow.phase === 'error' && h(Note, { tone: 'error' }, flow.error),
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              primary: true, busy: busy === 'oauth-begin', disabled: !!busy || !gh.appConfigured,
              // 先在点击的同步栈里打开授权页（GitHub 设备码页地址固定），再向宿主申请设备码；
              // 放到 await 之后会被浏览器当弹窗拦截。
              onClick: async () => {
                window.open(GITHUB_DEVICE_URL, '_blank')
                await run('oauth-begin', () => api.post('/oauth/begin'))
              },
            }, t('loginGithub')),
            h('div', { className: 'dmmc-spacer' }),
            sourceLabel && h('span', { className: 'dmmc-desc' }, t('appUsing', { source: sourceLabel })),
            appToggle),
          appPanel)
      }
      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 } }, t('account')),
        h('div', { style: { flex: 1, minWidth: 0 } }, body))
    }

    /** 仓库行：下拉选择已有仓库；选中账号下不存在的仓库（含默认 dsh-mm-config-repo）→ 提示新建。 */
    function RepoRow({ t, status, eff, busy, run, setNotice, refresh, bump }) {
      const gh = (status && status.github) || {}
      const defaultName = gh.defaultRepoName || 'dsh-mm-config-repo'
      const login = gh.user && gh.user.login || ''
      const defaultFullName = login ? `${login}/${defaultName}` : defaultName
      const [repos, setRepos] = useState(null)     // null=加载中；{error}=失败；数组=已加载
      // 初始选中：已配置的仓库，否则默认仓库（账号下没有它时，选中即提示新建）
      const [pick, setPick] = useState(eff.repoFullName || (gh.user && gh.user.login ? `${gh.user.login}/${defaultName}` : ''))
      const [newName, setNewName] = useState('')
      const [newOwner, setNewOwner] = useState('')
      const [isPrivate, setIsPrivate] = useState(true)

      const load = async () => {
        setRepos(null)
        try {
          const r = await api.get('/oauth/repos')
          const list = r.repos || []
          setRepos(list)
          setPick((p) => p || defaultFullName)
        } catch (e) { setRepos({ error: String(e && e.message || e) }) }
      }
      useEffect(() => { void load() }, [])

      const list = Array.isArray(repos) ? repos : []
      const byName = new Map(list.map((r) => [r.fullName, r]))
      const picked = byName.get(pick)
      const isNewOther = pick === '__new__'
      const defaultMissing = !byName.has(defaultFullName)
      // 需要新建的目标：选中「＋ 新建其它仓库」，或选中的仓库不在账号列表里（如默认仓库）
      let createTarget = null
      if (isNewOther) {
        const raw = newName.trim()
        const hasOwner = raw.includes('/')
        createTarget = { owner: (hasOwner ? raw.split('/')[0] : newOwner).trim(), name: hasOwner ? raw.split('/').slice(1).join('/') : raw, custom: true }
      } else if (pick && !picked) {
        createTarget = { owner: pick.split('/')[0], name: pick.split('/').slice(1).join('/'), custom: false }
      }
      const createFullName = createTarget ? `${createTarget.owner || login}/${createTarget.name}` : ''

      const selectRepo = async (fullName, knownPrivate) => {
        if (knownPrivate === false && !confirm(t('publicRepoWarn'))) return null
        const r = await run('repo-select', async () => {
          try {
            return await api.post('/repo/select', { fullName, allowPublic: knownPrivate === false })
          } catch (e) {
            if (e && e.code === 'PUBLIC_REPO') {
              if (!confirm(e.message)) return null
              return api.post('/repo/select', { fullName, allowPublic: true })
            }
            throw e
          }
        })
        if (r && r.ok) { setNotice({ kind: 'ok', text: t('repoInUse', { name: fullName }) }); bump() }
        return r
      }

      const onCreate = async () => {
        const name = (createTarget.name || '').trim()
        const owner = createTarget.owner || login
        if (!name || !owner) return
        const fullName = `${owner}/${name}`
        if (!confirm(t('createRepoConfirm', { name: fullName, visibility: isPrivate ? t('visibilityPrivate') : t('visibilityPublic') }))) return
        const created = await run('repo-create', () => api.post('/oauth/repos/create', { owner, name, isPrivate }))
        if (!created || !created.repo) return
        await selectRepo(created.repo.fullName, created.repo.private)
        void load()
      }

      // 下拉选项：默认仓库（不存在时标注）→ 已有仓库 → ＋ 新建其它仓库
      const options = []
      if (defaultMissing) options.push(h('option', { key: '__default', value: defaultFullName }, t('repoMissingOption', { name: defaultFullName })))
      for (const r of list) options.push(h('option', { key: r.fullName, value: r.fullName }, `${r.fullName} — ${r.private ? t('privateBadge') : t('publicBadge')}`))
      options.push(h('option', { key: '__new', value: '__new__' }, t('repoNewOther')))

      const select = h('select', {
        className: 'dmmc-select', style: { flex: 1, minWidth: 220 }, value: pick, disabled: !!busy || !Array.isArray(repos),
        onChange: (e) => { setPick(e.target.value); if (e.target.value === '__new__') { setNewName(''); setNewOwner('') } },
      }, options)

      const statusLine = !Array.isArray(repos)
        ? h('span', { className: 'dmmc-desc' }, repos && repos.error ? t('repoLoadFailed', { err: repos.error }) : [h(Spinner, { key: 's' }), ' ', t('loadingRepos')])
        : h('span', { className: 'dmmc-desc' }, t('repoCount', { n: list.length }))

      let action
      const isConfigured = !!eff.repoFullName && pick === eff.repoFullName
      if (createTarget && !isConfigured) {
        const nameInput = createTarget.custom
          ? h('input', { className: 'dmmc-input', style: { maxWidth: 260 }, value: newName, placeholder: `${defaultName} 或 owner/name`, onChange: (e) => setNewName(e.target.value) })
          : h('span', { className: 'dmmc-mono' }, createFullName)
        const ownerInput = createTarget.custom && !newName.includes('/')
          ? h('label', { className: 'dmmc-row' }, t('repoOwner'), h('input', { className: 'dmmc-input', style: { maxWidth: 160 }, value: newOwner, placeholder: login, onChange: (e) => setNewOwner(e.target.value) }))
          : null
        action = h('div', { className: 'dmmc-sub' },
          h(Note, { tone: 'warn' }, t('repoMissingHint', { name: createFullName || defaultFullName })),
          h('div', { className: 'dmmc-row' }, h('label', null, t('repoName')), nameInput, ownerInput),
          h('label', { className: 'dmmc-check' }, h('input', { type: 'checkbox', checked: isPrivate, onChange: (e) => setIsPrivate(e.target.checked) }), h('span', null, t('createPrivate'))),
          !isPrivate && h(Note, { tone: 'error' }, t('createPublicWarn')),
          h('div', { className: 'dmmc-row' },
            h(Btn, { primary: true, danger: !isPrivate, busy: busy === 'repo-create', disabled: !!busy || !createTarget.name || !createTarget.owner, onClick: onCreate }, t('createRepoBtn')),
            h('span', { className: 'dmmc-desc' }, t('repoHint', { name: defaultName }))))
      } else if (picked || isConfigured) {
        const isPrivateRepo = picked ? picked.private : eff.repoPrivate
        action = h('div', { className: 'dmmc-row' },
          h(Badge, { tone: isPrivateRepo ? 'ok' : 'warn' }, isPrivateRepo ? t('privateBadge') : t('publicBadge')),
          picked && picked.desc && h('span', { className: 'dmmc-desc' }, picked.desc),
          isConfigured && !picked && h('span', { className: 'dmmc-desc' }, t('repoInUse', { name: eff.repoFullName })),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, {
            primary: true, busy: busy === 'repo-select', disabled: !!busy || !picked,
            onClick: async () => { const r = await selectRepo(pick, picked && picked.private); if (r && r.ok) void load() },
          }, t('useRepo')))
      }

      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 } }, t('repo')),
        h('div', { className: 'dmmc-col', style: { flex: 1, minWidth: 0 } },
          h('div', { className: 'dmmc-row' },
            select,
            h(Btn, { disabled: !!busy, onClick: load, title: t('refreshRepos') }, busy === 'repos' ? h(Spinner) : '⟳'),
            statusLine),
          action))
    }

    /** 未同步闸门：同步（推送）或放弃后才能继续。 */
    function GatePanel({ t, sync, scenarioName, busy, onSync, onDiscard, onCancel }) {
      const n = sync.added.length + sync.changed.length + sync.removed.length
      const detail = sync.neverPushed
        ? t('unsyncedNever', { name: scenarioName })
        : t('unsyncedChanges', { name: scenarioName, n, a: sync.added.length, c: sync.changed.length, r: sync.removed.length })
      return h('div', { className: 'dmmc-gate' },
        h('div', { className: 'dmmc-gate-title' }, t('unsyncedTitle')),
        h('div', null, detail),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, busy: busy === 'push', disabled: !!busy, onClick: onSync }, t('gateSync')),
          h('span', { className: 'dmmc-desc' }, t('gateSyncHint', { name: scenarioName }))),
        h('div', { className: 'dmmc-row' },
          h(Btn, { danger: true, disabled: !!busy, onClick: onDiscard }, t('gateDiscard')),
          h('span', { className: 'dmmc-desc' }, t('gateDiscardHint'))),
        h('div', { className: 'dmmc-row' }, h(Btn, { disabled: !!busy, onClick: onCancel }, t('gateCancel'))))
    }

    /** 场景区：当前场景 + 列表（末尾「＋ 新建场景」按钮，点击展开表单）+ 切换闸门/预览。 */
    function ScenarioSection({ t, status, eff, busy, run, setNotice, refresh, bump, seq }) {
      const current = eff.scenario || 'main'
      // hooks: 0 list, 1 listSeq, 2 creating, 3 pick, 4 preview, 5 discard, 6 gate, 7 pendingAction, 8 newName, 9 from
      const [list, setList] = useState(null)        // null=加载中；{error}=失败
      const [listSeq, setListSeq] = useState(0)
      const [creating, setCreating] = useState(false)
      const [pick, setPick] = useState('')
      const [preview, setPreview] = useState(null)
      const [discard, setDiscard] = useState(false)
      const [gate, setGate] = useState(null)         // { sync }
      const [pendingAction, setPendingAction] = useState(null) // { kind, run }
      const [newName, setNewName] = useState('')
      const [from, setFrom] = useState(current)

      const load = async () => {
        setList(null)
        try {
          const r = await api.post('/scenario/list')
          setList(r.scenarios || [])
          setFrom((f) => f || current)
        } catch (e) { setList({ error: String(e && e.message || e) }) }
      }
      // 仓库 / 场景变化、以及推送/恢复/切换后（seq）重新加载：远端分支存在性会变
      useEffect(() => { void load() }, [eff.repoFullName, eff.scenario, seq, listSeq])

      const closeAll = () => { setPreview(null); setGate(null); setPendingAction(null); setDiscard(false); setPick('') }

      /** 执行动作并拦截 409 UNSYNCED → 弹闸门。 */
      const gated = async (kind, action) => {
        const r = await run('scenario', async () => {
          try { return { ok: true, result: await action(false) } }
          catch (e) {
            if (e && e.code === 'UNSYNCED') return { gated: true, sync: e.sync }
            throw e
          }
        })
        if (!r) return null
        if (r.gated) { setPendingAction({ kind, run: action }); setGate({ sync: r.sync }); return null }
        return r.result
      }

      /** 切换：先预览（含同步状态）；未同步则闸门，否则进入确认面板。 */
      const switchAction = (name) => async (disc) => {
        const p = await api.post('/scenario/preview', { scenario: name })
        setPreview(p)
        setDiscard(disc)
        setGate(!p.unsynced.synced && !disc ? { sync: p.unsynced } : null)
        return p
      }
      const startSwitch = async (name) => {
        setPick(name)
        setPreview(null)
        setCreating(false)
        await gated('switch', switchAction(name))
      }

      const onGateSync = async () => {
        const p = await run('push', () => api.post('/sync/push'))
        if (!p) return
        setNotice({ kind: 'ok', text: p.noChanges ? t('pushNoChanges') : t('pushDone', { n: p.fileCount }) })
        bump()
        setGate(null)
        const pending = pendingAction
        setPendingAction(null)
        if (pending) await gated(pending.kind, pending.run)
      }

      const onGateDiscard = async () => {
        if (!confirm(t('gateDiscardConfirm'))) return
        setGate(null)
        const pending = pendingAction
        setPendingAction(null)
        if (!pending) return
        if (pending.kind === 'switch') {
          await gated('switch', async () => { const p = await switchAction(pick)(true); setDiscard(true); setGate(null); return p })
          return
        }
        const r = await run('scenario', async () => {
          try { return await pending.run(true) } catch (e) { if (e && e.code === 'UNSYNCED') { setGate({ sync: e.sync }); setPendingAction(pending); return null } throw e }
        })
        if (r && r.ok) onCreated(r)
      }

      const onCreated = (r) => {
        setNotice({ kind: 'ok', text: t('scenarioCreated', { s: r.scenario, b: r.branch, pushed: r.pushed ? t('branchPushed') : t('branchPending') }) })
        setCreating(false)
        setNewName('')
        bump()
        setListSeq((n) => n + 1)
      }

      const confirmSwitch = async () => {
        if (!preview) return
        const name = preview.scenario
        const r = await run('scenario-switch', async () => {
          try {
            return await api.post('/scenario/switch', { scenario: name, discardLocal: discard })
          } catch (e) {
            if (e && e.code === 'UNSYNCED') {
              setGate({ sync: e.sync })
              setPendingAction({ kind: 'switch', run: switchAction(name) })
              return null
            }
            throw e
          }
        })
        if (!r) return
        const applied = r.applied
          ? t('switchedApplied', { n: r.applied.written.length, snap: r.applied.safetySnapshot || '-' })
          : t('switchedKept')
        setNotice({ kind: 'ok', text: t('switched', { s: r.scenario, applied }) })
        closeAll()
        bump()
      }

      const create = async () => {
        const name = newName.trim()
        if (!name) return
        const r = await gated('create', async (disc) => api.post('/scenario/create', { name, from, discardLocal: disc }))
        if (r && r.ok) onCreated(r)
      }

      // ── 渲染 ──
      const scenarios = Array.isArray(list) ? list : []
      const rows = scenarios.map((s) => {
        const badges = [
          s.current && h(Badge, { key: 'cur', tone: 'ok' }, t('currentBadge')),
          !s.hasRemote && h(Badge, { key: 'nr', tone: 'warn' }, t('noRemote')),
        ].filter(Boolean)
        const btn = !s.current && h(Btn, { key: 'sw', disabled: !!busy, onClick: () => startSwitch(s.name) }, t('switchTo'))
        return h('div', { key: s.name, className: 'dmmc-li' + (s.current ? ' dmmc-li-current' : '') },
          h('span', { className: 'dmmc-mono', style: { flex: 1 } }, s.name),
          h('span', { className: 'dmmc-desc', style: { flex: 1 } }, s.branch),
          badges, btn)
      })

      let createRow
      if (creating) {
        const fromOptions = (scenarios.length ? scenarios : [{ name: current }]).map((s) => h('option', { key: s.name, value: s.name }, s.name === current ? `${s.name}（${t('currentBadge')}）` : s.name))
        createRow = h('div', { className: 'dmmc-sub' },
          h('div', { className: 'dmmc-row' },
            h('label', null, t('scenarioName')),
            h('input', { className: 'dmmc-input', value: newName, placeholder: 'work', onChange: (e) => setNewName(e.target.value) }),
            h('label', null, t('inheritFrom')),
            h('select', { className: 'dmmc-select', value: from, onChange: (e) => setFrom(e.target.value) }, fromOptions),
            h(Btn, { primary: true, busy: busy === 'scenario-create', disabled: !!busy || !newName.trim() || !scenarios.length, onClick: create }, t('createScenario')),
            h(Btn, { disabled: !!busy, onClick: () => setCreating(false) }, t('cancelCreate'))),
          h('p', { className: 'dmmc-desc' }, t('scenarioInheritHint')))
      } else {
        createRow = h('div', { className: 'dmmc-li dmmc-li-btn' },
          h(Btn, { disabled: !!busy, onClick: () => { setCreating(true); setNewName(''); setFrom(current) } }, t('newScenarioBtn')))
      }

      const listError = list && list.error ? h(Note, { tone: 'error' }, t('scenarioListFailed', { err: list.error })) : null
      const loading = list === null && h('span', { className: 'dmmc-busy' }, h(Spinner), t('busyScenarios'))

      let previewPanel = null
      if (!gate && preview) {
        const previewBody = !preview.hasBackup
          ? h(Note, null, t('targetNoBackup'))
          : h('div', { className: 'dmmc-col' }, h('p', { className: 'dmmc-desc' }, t('applyFromScenario', { s: preview.scenario })), h(PlanList, { t, plan: preview.plan }))
        previewPanel = h('div', { className: 'dmmc-sub' },
          h('div', { className: 'dmmc-row' },
            h('strong', null, t('switchPreview', { s: preview.scenario })),
            h('div', { className: 'dmmc-spacer' }),
            h(Btn, { primary: true, danger: discard, busy: busy === 'scenario-switch', disabled: !!busy, onClick: confirmSwitch }, t('confirmSwitch')),
            h(Btn, { disabled: !!busy, onClick: closeAll }, t('gateCancel'))),
          discard && h(Note, { tone: 'warn' }, t('gateDiscard')),
          previewBody)
      }

      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 }, title: t('scenarioDesc') }, t('scenario')),
        h('div', { className: 'dmmc-col', style: { flex: 1, minWidth: 0 } },
          h('div', { className: 'dmmc-row' },
            h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('scenarioCurrent', { name: current }), ' (', branchOf(current), ')'),
            h('div', { className: 'dmmc-spacer' }),
            loading,
            h(Btn, { disabled: !!busy, onClick: () => setListSeq((n) => n + 1) }, '⟳')),
          listError,
          list && !list.error && h('div', { className: 'dmmc-list' }, rows, createRow),
          gate && h(GatePanel, { t, sync: gate.sync, scenarioName: current, busy, onSync: onGateSync, onDiscard: onGateDiscard, onCancel: closeAll }),
          previewPanel))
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
      const snapshotBtn = h(Btn, {
        primary: true, busy: busy === 'snapshot', disabled: !!busy,
        onClick: async () => {
          const r = await run('snapshot', () => api.post('/snapshot', {}))
          if (r && r.ok) { setNotice({ kind: 'ok', text: `${r.name}（${r.count} ${t('files')} · ${fmtBytes(r.bytes)}）` }); await load() }
        },
      }, t('snapshotNow'))
      const exportBtn = h(Btn, {
        busy: busy === 'export', disabled: !!busy,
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
      }, t('exportZip'))
      const listEl = snapshots && snapshots.length > 0 && h('div', { className: 'dmmc-list' },
        snapshots.map((s) => h('div', { className: 'dmmc-li', key: s.name },
          h('span', { className: 'dmmc-mono', style: { flex: 1 }, title: s.name }, s.name),
          h('span', { className: 'dmmc-desc' }, `${fmtTime(s.createdAt, '-')} · ${fmtBytes(s.size)}`),
          h(Btn, { disabled: !!busy, onClick: async () => {
            const r = await run('restore-preview', () => api.post('/snapshots/preview', { name: s.name }))
            if (r && r.plan) setRestorePlan({ name: s.name, plan: r.plan })
          } }, t('restore')),
          h(Btn, { disabled: !!busy, onClick: async () => {
            await run('export', async () => {
              const res = await fetch(API + '/snapshots/download?name=' + encodeURIComponent(s.name))
              if (!res.ok) throw new Error(`HTTP ${res.status}`)
              downloadBlob(await res.blob(), s.name)
              return {}
            })
          } }, t('download')),
          h(Btn, { danger: true, disabled: !!busy, onClick: async () => {
            if (!confirm(t('deleteConfirm', { name: s.name }))) return
            const r = await run('delete-snap', () => api.post('/snapshots/delete', { name: s.name }))
            if (r && r.ok) await load()
          } }, t('deleteIt')))))
      const restoreEl = restorePlan && h('div', { className: 'dmmc-col' },
        h(PlanList, { t, plan: restorePlan.plan }),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, busy: busy === 'restore', disabled: !!busy, onClick: async () => {
            if (!confirm(t('restoreConfirm', { name: restorePlan.name }))) return
            const r = await run('restore', () => api.post('/snapshots/restore', { name: restorePlan.name }))
            if (r && r.ok) { setRestorePlan(null); setNotice({ kind: 'ok', text: t('restored', { n: r.written.length, snap: r.safetySnapshot || '-' }) }); await load() }
          } }, t('restore')),
          h(Btn, { disabled: !!busy, onClick: () => setRestorePlan(null) }, t('importCancel'))))
      return h(Card, { title: t('backup'), desc: t('backupDesc') },
        h('div', { className: 'dmmc-row' }, snapshotBtn, exportBtn),
        h('div', { className: 'dmmc-row' }, h('label', null, t('snapshots')), h('div', { className: 'dmmc-spacer' }), h(Btn, { onClick: load }, t('refresh'))),
        snapshots && snapshots.length === 0 && h('p', { className: 'dmmc-desc' }, t('noSnapshots')),
        listEl,
        restoreEl)
    }

    // ── 导入 ───────────────────────────────────────────────────────────────────

    function ImportCard({ t, busy, run, setNotice }) {
      const fileRef = useRef(null)
      const [pending, setPending] = useState(null) // {buf, manifest, plan, name}
      const pendingEl = pending && h('div', { className: 'dmmc-col' },
        h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-mono', style: { flex: 1 } }, pending.name),
          h(Badge, null, `${pending.plan.length} ${t('files')}`),
          pending.manifest && pending.manifest.includeCredentials === true && h(Badge, { tone: 'warn' }, '.credentials.yaml')),
        pending.manifest && pending.manifest.createdAt && h('p', { className: 'dmmc-desc' }, `${t('importPlan')} · ${fmtTime(pending.manifest.createdAt, '-')}${pending.manifest.host ? ' · ' + pending.manifest.host : ''}`),
        h(PlanList, { t, plan: pending.plan }),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, busy: busy === 'import-apply', disabled: !!busy, onClick: async () => {
            const r = await run('import-apply', () => api.upload('/import/apply', pending.buf))
            if (r && r.ok) { setPending(null); setNotice({ kind: 'ok', text: t('imported', { n: r.written.length, snap: r.safetySnapshot || '-' }) }) }
          } }, t('importApply')),
          h(Btn, { disabled: !!busy, onClick: () => setPending(null) }, t('importCancel'))))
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
          h(Btn, { busy: busy === 'import-preview', disabled: !!busy, onClick: () => fileRef.current && fileRef.current.click() }, t('pickFile'))),
        pendingEl)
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
      const listEl = list && h('div', { className: 'dmmc-col' },
        h('p', { className: 'dmmc-desc' }, `${list.total} ${t('files')} · ${fmtBytes(list.bytes)}${list.skipped && list.skipped.length ? ` · ${t('skippedFiles')} ${list.skipped.length}` : ''}`),
        h('div', { className: 'dmmc-files' },
          list.files.map((f) => h('div', { key: f.path, className: 'dmmc-row', style: { padding: '2px 0' } },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, f.path),
            h('span', { className: 'dmmc-desc' }, fmtBytes(f.size))))))
      return h(Card, { title: t('scope') },
        h('label', { className: 'dmmc-check' },
          h('input', { type: 'checkbox', checked: includeCredentials, onChange: (e) => setIncludeCredentials(e.target.checked) }),
          h('span', null, t('includeCred'))),
        includeCredentials && h(Note, { tone: 'warn' }, t('includeCredWarn')),
        h('label', null, t('extraIncludes')),
        h('textarea', { className: 'dmmc-textarea', value: extraIncludes, placeholder: 'pet.json\nwsl-workspaces.json', onChange: (e) => setExtraIncludes(e.target.value) }),
        h('label', null, t('extraExcludes')),
        h('textarea', { className: 'dmmc-textarea', value: extraExcludes, onChange: (e) => setExtraExcludes(e.target.value) }),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, busy: busy === 'save-scope', disabled: !!busy, onClick: async () => {
            const r = await run('save-scope', () => api.put('/settings', { includeCredentials, extraIncludes, extraExcludes }))
            if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
          } }, t('saveScope')),
          h(Btn, { disabled: !!busy, onClick: async () => {
            if (list) { setList(null); return }
            const r = await run('files', () => api.get('/files'))
            if (r) setList(r)
          } }, list ? t('hideFiles') : t('viewFiles'))),
        listEl)
    }

    // ── 注册 ───────────────────────────────────────────────────────────────────

    module.exports = {
      inject: ['slots'],
      // 仅供离线渲染测试使用（test/client-render.test.mjs）；运行时由 apply 注册槽位
      __components: { SettingsPage, Overview, SyncCard, UrlSync, GithubConfig, GithubLogin, RepoRow, GatePanel, ScenarioSection, BackupCard, ImportCard, PlanList, ScopeCard, SyncBadge },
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
