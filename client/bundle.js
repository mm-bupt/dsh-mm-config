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
      restoreConfirm: '恢复前会自动为当前配置拍一份安全快照。确定恢复快照「{name}」吗？（profile 组合文件自动热生效，其它文件重启后生效）',
      deleteConfirm: '确定删除快照「{name}」？该操作不可撤销。',
      restored: '已恢复 {n} 个文件（安全快照：{snap}）。{outcome}',
      // 导入
      importTitle: '导入备份',
      importDesc: '选择本插件导出的 zip 备份包，先预览文件清单与影响，确认后写入（写入前自动拍安全快照；profile 组合文件自动热生效，其它文件重启后生效）。',
      pickFile: '选择备份包…',
      importPlan: '导入预览',
      importApply: '确认导入',
      importCancel: '取消',
      imported: '已导入 {n} 个文件（安全快照：{snap}）。{outcome}',
      planNew: '新增',
      planOverwrite: '覆盖',
      planSame: '相同',
      // 生效方式（预览清单里按文件标注；由宿主 HMR 决定）
      effectLive: '热生效',
      effectRestart: '需重启',
      effectLiveHint: 'profile 组合文件：写完后由宿主 HMR 重组，无需重启 dsh',
      effectRestartHint: '宿主启动时才读取的文件：需重启 dsh 生效',
      effectSummary: '{live} 个文件热生效，{restart} 个需重启',
      effectSummaryAllLive: '全部 {live} 个文件热生效，无需重启',
      effectSummaryAllRestart: '全部 {restart} 个文件需重启 dsh 生效',
      files: '个文件',
      // 同步（标题行）
      sync: '云同步',
      syncDesc: '场景分支的 config/ 目录就是配置本身：推送把本机配置写进去，恢复把它写回本机；多台设备同步同一个场景即共享同一份配置。恢复/切换前一律自动拍安全快照。',
      syncMode: '同步方式',
      modeOff: '不启用',
      modeUrl: 'Git 仓库（URL）',
      modeGithub: 'GitHub',
      modeGitee: 'Gitee',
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
      pullConfirm: '将用场景「{name}」的云端配置覆盖本地，恢复前自动拍安全快照。确定继续？（profile 组合文件自动热生效，其它文件重启后生效）',
      recheck: '重新检查',
      configureFirst: '请先展开配置完成连接',
      loadingRepos: '加载仓库中…',
      // 刷新策略（缓存 + 后台定时刷新）
      refreshPolicy: '刷新配置',
      refreshManual: '手动刷新',
      refreshAuto: '自动刷新',
      refreshEveryMinutes: '分钟刷新',
      autoRefreshHint: '打开设置页直接显示缓存，后台按间隔刷新同步状态、场景与仓库列表；选手动刷新则只用标题行的 ⟳ 手动刷新（一次刷新全部三项，悬停可见上次刷新时间）。改动同步状态的操作（推送 / 恢复 / 切换 / 选仓库）会自动更新。改动即保存。',
      resetDefault: '恢复默认值（{n} 分钟）',
      refreshInvalid: '刷新间隔须为 5–1440 的整数，已恢复为上次保存的值',
      lastRefresh: '上次刷新：{time}（点击强制刷新）',
      neverRefreshed: '尚未刷新（点击刷新）',
      lastRefreshFailed: '上次刷新 {time} 失败：{err}（显示的是更早的结果；点击重试）',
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
      loginGitee: '登录 Gitee',
      openGitee: '打开 Gitee 授权页',
      oauthScopeNoteGitee: '授权范围：user_info + projects（读取账号、读写你的仓库，用于推送/拉取配置与创建仓库）。令牌只存本机凭据库，不进设置、备份与仓库。',
      appMissingGitee: '未配置 Gitee 应用的 Client ID，无法登录。请在下方填写。',
      giteeSecret: 'Client Secret',
      secretEmpty: '未设置',
      secretConfigured: '已保存（重新填写可覆盖）',
      saveSecret: '保存 Secret',
      secretSaved: 'Client Secret 已保存',
      secretMissing: '尚未填写 Gitee 应用的 Client Secret（换令牌与续期都必须带它），请在下方填写。',
      giteeSecretHint: 'Client Secret 只存本机凭据库，不进设置 / 备份 / 仓库。',
      giteeCallback: 'Gitee 应用的「回调地址」必须与它完全一致：{url}',
      loopbackHint: '已在本机 127.0.0.1:53198 等待 Gitee 回调；浏览器需与 dsh 在同一台机器。完成授权后这里会自动登录。',
      loopbackHintRemote: 'dsh 正在它所在的机器上等待 Gitee 回调（127.0.0.1:53198）。回调地址指向的是浏览器所在的电脑：本页面经 {origin} 打开，浏览器多半在另一台机器上，授权后跳转到的回调页会显示「无法访问」——这是正常的，按下方提示手动完成登录即可。',
      manualCallbackHint: '浏览器打不开回调地址？回到 Gitee 授权后跳转到的那个页面，复制地址栏里的完整地址（或其中的 code），粘贴到这里，点「完成登录」。',
      manualCallbackPlaceholder: '粘贴回调后的完整地址，或其中的 code',
      completeLogin: '完成登录',
      busyCompleteLogin: '完成登录',
      manualCallbackNeedsRestart: '宿主还不支持手动完成登录（dsh 加载的还是升级前的插件代码）：请重启 dsh 后再试。',
      appCredentials: '应用凭据',
      clientIdHint: 'Client ID 不是机密（Device Flow 无 secret）；需要自建应用时再填，平时用内置即可。',
      loggingIn: '等待你在浏览器完成授权…',
      deviceIntro: '在打开的 GitHub 页面输入这个一次性代码并授权（{min} 分钟内有效）：',
      copyCode: '复制代码',
      copied: '代码已复制，请粘贴到 GitHub 授权页',
      openGithub: '打开 GitHub 授权页',
      cancelLogin: '取消登录',
      logout: '退出登录',
      logoutConfirm: '退出登录会删除本机保存的 {provider} 令牌，并断开同步配置。确定退出？',
      loggedAs: '已登录：{user}',
      account: '账号',
      tokenAutoRenew: '令牌自动续期',
      tokenAutoRenewHint: '访问令牌会过期（GitHub 约 8 小时、Gitee 1 天），插件会用刷新令牌自动续期，无需重新登录。刷新令牌长期未使用或被撤销后才会要求重新登录。',
      oauthScopeNote: '授权范围：repo（读写你的仓库，用于推送/拉取配置与创建仓库）。令牌只存本机凭据库，不进设置、备份与仓库。',
      clientId: 'Client ID',
      saveApp: '保存 Client ID',
      appSaved: 'Client ID 已保存',
      appMissing: '未配置 GitHub OAuth App 的 Client ID，无法登录。请在下方填写。',
      // 仓库（可输入筛选的组合框）
      repo: '仓库',
      repoHint: '默认 {name}。输入即可筛选已有仓库；输入账号下不存在的名字可直接新建（owner/repo 或只打名字建在自己名下）。',
      repoFilterPlaceholder: '输入以筛选仓库，或直接输入新仓库名',
      repoCountFiltered: '{n} / {total} 个仓库',
      repoMoreItems: '还有 {n} 个未显示，继续输入以筛选',
      useRepo: '使用该仓库',
      repoInUse: '同步仓库：{name}',
      repoNewOther: '新建其它仓库…',
      createAs: '新建「{name}」',
      repoMissingHint: '你的账号下还没有「{name}」，可以直接创建（默认私有）。',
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
      applyFromScenario: '将用场景「{s}」的云端配置覆盖本地（写前自动拍安全快照；profile 组合文件自动热生效，其它文件重启后生效）。',
      confirmSwitch: '确认切换',
      confirmPull: '确认恢复',
      switched: '已切换到场景「{s}」{applied}',
      switchedApplied: '，并回写 {n} 个文件（安全快照：{snap}）{outcome}',
      switchedKept: '，本地配置保持不变',
      pulled: '已从场景「{name}」恢复 {n} 个文件（安全快照：{snap}）。{outcome}',
      // 回写后的生效方式（宿主 HMR）
      restartRequired: '重启后生效',
      hmrLive: 'profile 组合已通过 HMR 热生效，无需重启',
      hmrLivePartialFiles: 'profile 组合已通过 HMR 热生效；其它文件重启后生效',
      hmrPending: 'profile 组合已热生效；{n} 个已加载模块需重启后生效',
      hmrRestartReason: '需重启 dsh 生效（{reason}）',
      hmrUnavailable: '重启后生效（HMR 未启用）',
      hmrFailed: '热生效失败：{err}；可重启 dsh 使其生效',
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
      restoreConfirm: 'A safety snapshot of the current config is taken first. Restore snapshot "{name}"? (Profile composition files apply live; other files need a restart.)',
      deleteConfirm: 'Delete snapshot "{name}"? This cannot be undone.',
      restored: 'Restored {n} files (safety snapshot: {snap}). {outcome}',
      importTitle: 'Import backup',
      importDesc: 'Pick a zip produced by this plugin, preview its files and impact, then confirm to write (a safety snapshot is taken first; profile composition files apply live, other files need a restart).',
      pickFile: 'Choose backup…',
      importPlan: 'Import preview',
      importApply: 'Apply import',
      importCancel: 'Cancel',
      imported: 'Imported {n} files (safety snapshot: {snap}). {outcome}',
      planNew: 'new',
      planOverwrite: 'overwrite',
      planSame: 'same',
      effectLive: 'live',
      effectRestart: 'restart',
      effectLiveHint: 'Profile composition file: recomposed by the host HMR once written, no restart needed',
      effectRestartHint: 'Read by the host only at startup: restart dsh to take effect',
      effectSummary: '{live} file(s) apply live, {restart} need a restart',
      effectSummaryAllLive: 'All {live} file(s) apply live, no restart needed',
      effectSummaryAllRestart: 'All {restart} file(s) need a dsh restart',
      files: 'files',
      sync: 'Cloud sync',
      syncDesc: 'The config/ directory of a scenario branch is the config itself: push writes your local config there, restore writes it back; devices sharing a scenario share one config. A safety snapshot is taken before any restore or switch.',
      syncMode: 'Sync mode',
      modeOff: 'Off',
      modeUrl: 'Git repo (URL)',
      modeGithub: 'GitHub',
      modeGitee: 'Gitee',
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
      pullConfirm: 'Local files will be overwritten with the cloud config of scenario "{name}"; a safety snapshot is taken first. Continue? (Profile composition files apply live; other files need a restart.)',
      recheck: 'Re-check',
      configureFirst: 'Expand Configure to finish the connection first',
      loadingRepos: 'Loading repositories…',
      refreshPolicy: 'Refresh',
      refreshManual: 'Manual refresh',
      refreshAuto: 'Auto refresh',
      refreshEveryMinutes: 'minutes',
      autoRefreshHint: 'Opening settings shows cached data; the background refreshes sync status, scenarios and the repo list on an interval. Pick Manual refresh to use only the ⟳ in the header (one click refreshes all three; hover for the last refresh time). Operations that change sync state (push / restore / switch / pick repo) still update it automatically. Changes are saved immediately.',
      resetDefault: 'Reset to default ({n} min)',
      refreshInvalid: 'The interval must be an integer from 5 to 1440 minutes; restored the saved value',
      lastRefresh: 'Last refreshed: {time} (click to force refresh)',
      neverRefreshed: 'Not refreshed yet (click to refresh)',
      lastRefreshFailed: 'Refresh at {time} failed: {err} (showing an earlier result; click to retry)',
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
      loginGitee: 'Sign in with Gitee',
      openGitee: 'Open Gitee authorization page',
      oauthScopeNoteGitee: 'Scope: user_info + projects (read your account, read/write your repositories to push/pull config and create repos). The token stays in the host credential vault — never in settings, backups or the repo.',
      appMissingGitee: 'No Gitee app Client ID is configured, so sign-in is unavailable. Enter one below.',
      giteeSecret: 'Client Secret',
      secretEmpty: 'not set',
      secretConfigured: 'saved (type to replace)',
      saveSecret: 'Save secret',
      secretSaved: 'Client Secret saved',
      secretMissing: 'The Gitee app Client Secret is missing (required to exchange and refresh tokens); enter it below.',
      giteeSecretHint: 'The Client Secret stays in the host credential vault — never in settings, backups or the repo.',
      giteeCallback: 'The Gitee app callback URL must match this exactly: {url}',
      loopbackHint: 'Waiting for the Gitee callback on 127.0.0.1:53198; the browser must run on the same machine as dsh. Sign-in completes automatically after authorization.',
      loopbackHintRemote: 'dsh is waiting for the Gitee callback on its own machine (127.0.0.1:53198). The callback address points at the computer the browser runs on: this page was opened via {origin}, so the browser is most likely on another machine and the callback page will show "can\'t be reached" after authorizing — that is expected; finish sign-in manually as shown below.',
      manualCallbackHint: 'Browser cannot open the callback address? Go back to the page Gitee redirected to, copy the full address from the address bar (or just the code), paste it here and click "Finish sign-in".',
      manualCallbackPlaceholder: 'Paste the full callback address, or the code',
      completeLogin: 'Finish sign-in',
      busyCompleteLogin: 'finishing sign-in',
      manualCallbackNeedsRestart: 'The host does not support finishing sign-in manually yet (dsh still runs the plugin code loaded before the upgrade): restart dsh and try again.',
      appCredentials: 'App credentials',
      clientIdHint: 'The Client ID is not a secret (Device Flow needs no secret); only fill it in to use your own app.',
      loggingIn: 'Waiting for you to authorize in the browser…',
      deviceIntro: 'Enter this one-time code on the GitHub page that opened (valid for {min} min):',
      copyCode: 'Copy code',
      copied: 'Code copied — paste it on the GitHub page',
      openGithub: 'Open GitHub authorization page',
      cancelLogin: 'Cancel',
      logout: 'Sign out',
      logoutConfirm: 'Signing out removes the stored {provider} token on this machine and disconnects sync. Continue?',
      loggedAs: 'Signed in as {user}',
      account: 'Account',
      tokenAutoRenew: 'token auto-renews',
      tokenAutoRenewHint: 'Access tokens expire (GitHub ~8 hours, Gitee 1 day); the plugin renews them with the refresh token, no sign-in needed. You only sign in again after the refresh token lapses or is revoked.',
      oauthScopeNote: 'Scope: repo (read/write your repositories to push/pull config and create repos). The token stays in the host credential vault — never in settings, backups or the repo.',
      clientId: 'Client ID',
      saveApp: 'Save Client ID',
      appSaved: 'Client ID saved',
      appMissing: 'No GitHub OAuth app Client ID is configured, so sign-in is unavailable. Enter one below.',
      repo: 'Repository',
      repoHint: 'Defaults to {name}. Type to filter your repositories; a name your account does not have can be created directly (owner/repo, or just a name to create under your own account).',
      repoFilterPlaceholder: 'Type to filter repos, or enter a new repo name',
      repoCountFiltered: '{n} / {total} repos',
      repoMoreItems: '{n} more not shown — keep typing to filter',
      useRepo: 'Use this repo',
      repoInUse: 'Sync repo: {name}',
      repoNewOther: 'New other repo…',
      createAs: 'Create "{name}"',
      repoMissingHint: 'Your account has no "{name}" yet; create it directly (private by default).',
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
      applyFromScenario: 'Local files will be overwritten with the cloud config of scenario "{s}" (a safety snapshot is taken first; profile composition files apply live, other files need a restart).',
      confirmSwitch: 'Confirm switch',
      confirmPull: 'Confirm restore',
      switched: 'Switched to scenario "{s}"{applied}',
      switchedApplied: ', restored {n} files (safety snapshot: {snap}){outcome}',
      switchedKept: ', local config kept',
      pulled: 'Restored {n} files from scenario "{name}" (safety snapshot: {snap}). {outcome}',
      restartRequired: 'Restart to take effect',
      hmrLive: 'profile composition applied live via HMR, no restart needed',
      hmrLivePartialFiles: 'profile composition applied live via HMR; other files need a restart',
      hmrPending: 'profile composition applied live; {n} loaded module(s) need a restart',
      hmrRestartReason: 'Restart dsh to take effect ({reason})',
      hmrUnavailable: 'Restart to take effect (HMR is not enabled)',
      hmrFailed: 'live apply failed: {err}; restart dsh to take effect',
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
      'save-refresh': 'busySave', 'save-secret': 'busySave', 'oauth-complete': 'busyCompleteLogin',
    }

    // ── API ────────────────────────────────────────────────────────────────────

    const API = '/dsh-mm-config/api'
    /** 客户端请求超时：宿主卡住时必须报错并释放 busy，而不是让后续点击永远被忽略。 */
    const REQUEST_TIMEOUT_MS = 120000

    /** 同步 / 场景类操作：服务端遇网络故障会换地址重试一次，等久一点而不是让客户端先放弃。 */
    const SYNC_TIMEOUT_MS = 240000

    async function apiFetch(path, options = {}) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timeoutMs = options.timeoutMs || REQUEST_TIMEOUT_MS
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null
      try {
        return await fetch(API + path, { ...options, signal: ctrl ? ctrl.signal : undefined })
      } catch (e) {
        if (ctrl && ctrl.signal.aborted) throw new Error(tGlobal('requestTimeout', { s: Math.round(timeoutMs / 1000) }))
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

    /** GitHub 令牌已失效且无法续期：宿主已作废记录，刷新状态后界面会直接给出「登录 GitHub」。 */
    function isAuthError(e) { return !!(e && /_UNAUTHORIZED$/.test(String(e.code || ''))) }

    const api = {
      get: (path, timeoutMs) => apiFetch(path, { timeoutMs }).then(apiJson),
      post: (path, body, timeoutMs) => apiFetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), timeoutMs }).then(apiJson),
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
     .dmmc-input[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary); }
     .dmmc-inputwrap { position: relative; display: inline-flex; align-items: center; flex: none; }
     .dmmc-inputwrap .dmmc-input { padding-right: 28px; }
     .dmmc-input-reset { position: absolute; right: 5px; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
     .dmmc-input-reset:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
     .dmmc-input-reset:disabled { opacity: 0.3; cursor: default; }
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
     .dmmc-combo { position: relative; flex: 1; min-width: 220px; }
     .dmmc-combo-list { position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 20; max-height: 280px; overflow: auto; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18); }
     .dmmc-combo-list .dmmc-li { cursor: pointer; }
     .dmmc-combo-list .dmmc-li:hover { background: var(--dsw-alias-bg-layer-2); }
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
     .dmmc-cfg[hidden] { display: none; }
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

    /** 回写结果里的 hmr 字段 → 生效方式说明。 */
    function outcomeText(t, hmr) {
      if (!hmr || hmr.state === 'none') return t('restartRequired')
      switch (hmr.state) {
        case 'live': return hmr.coversAll ? t('hmrLive') : t('hmrLivePartialFiles')
        case 'partial': return t('hmrPending', { n: hmr.detail })
        case 'restart': return t('hmrRestartReason', { reason: hmr.detail })
        case 'failed': return t('hmrFailed', { err: hmr.detail })
        default: return t('hmrUnavailable')
      }
    }

    /** 刷新按钮的悬停提示：上次刷新时间；失败时说明显示的是更早的结果。meta = 接口返回的 { cachedAt, refreshError }。 */
    function refreshTitle(t, meta) {
      if (!meta || !meta.cachedAt) return t('neverRefreshed')
      const time = fmtTime(meta.cachedAt, '-')
      return meta.refreshError ? t('lastRefreshFailed', { time, err: meta.refreshError }) : t('lastRefresh', { time })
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
          // 令牌失效：宿主已作废记录，刷新状态让界面立刻切到「登录 GitHub」
          if (isAuthError(e)) await refresh()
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
      const gh = providerStatus(status, providerOf(mode))
      const configured = mode === 'url' ? !!eff.repoUrl : !!eff.repoFullName
      const ready = configured && (mode === 'url' || gh.authorized)
      const [open, setOpen] = useState(!configured)
      const [sync, setSync] = useState(null)
      const [seq, setSeq] = useState({ n: 0, force: false }) // force=true（⟳ 按钮）→ ?refresh=1 强制刷新缓存
      const [restorePlan, setRestorePlan] = useState(null)

      // 未就绪（未选仓库 / 未登录）时自动展开配置区，引导完成登录；配置完成后不自动收起（用户自己收）
      useEffect(() => { if (mode && !ready) setOpen(true) }, [mode, ready])

      // 同步状态：就绪时自动检查；seq / 仓库 / 场景变化时重新检查（推送、恢复、切换后由 bump() 触发）
      useEffect(() => {
        if (!ready) { setSync(null); return }
        let alive = true
        // 已有结果时（缓存 / 手动刷新）不闪转圈：保留徽标上的状态，只在 ⟳ 上转
        setSync((cur) => (cur && !cur.error && !cur.loading ? { ...cur, refreshing: true } : { loading: true }))
        api.post('/sync/check' + (seq.force ? '?refresh=1' : ''), undefined, SYNC_TIMEOUT_MS)
          .then((r) => { if (alive) setSync(r) })
          .catch((e) => {
            if (alive) setSync({ error: String(e && e.message || e) })
            // 自动检查失败要让用户看见原因（远端不可达 / 令牌失效 / 超时），而不是只藏在徽标悬停里
            setNotice({ kind: 'err', text: String(e && e.message || e) })
            // 令牌失效：宿主已作废记录，刷新状态让界面立刻切到「登录 GitHub」
            if (isAuthError(e)) void refresh()
          })
        return () => { alive = false }
      }, [ready, seq, eff.repoFullName, eff.scenario, eff.branch, eff.repoUrl])
      const bump = (force = false) => setSeq((p) => ({ n: p.n + 1, force }))

      // 切换方式：目标与当前相同 → 无操作；已有连接配置时先确认再断开，避免残留配置被新模式误用。
      // 「不启用」也要持久化（mode: ''），否则刷新后会回到旧模式。
      const selectMode = async (m) => {
        if (m === mode) return
        if ((eff.repoUrl || eff.repoFullName) && !confirm(t('modeSwitchConfirm', { mode: modeLabel(t, m) }))) return
        await run('mode-' + (m || 'off'), async () => {
          if (eff.repoUrl || eff.repoFullName) await api.post('/repo/disconnect')
          await api.put('/settings', { mode: m })
          return {}
        })
      }

      const onPush = async () => {
        const r = await run('push', () => api.post('/sync/push', undefined, SYNC_TIMEOUT_MS))
        if (r && r.ok) {
          setNotice({ kind: 'ok', text: r.noChanges ? t('pushNoChanges') : t('pushDone', { n: r.fileCount }) })
          bump()
        }
      }
      const onRestorePreview = async () => {
        const r = await run('preview', () => api.get('/sync/preview', SYNC_TIMEOUT_MS))
        if (!r) return
        if (!r.plan || r.total === 0) { setNotice({ kind: 'err', text: t('pullNoBackup', { name: eff.scenario || eff.branch || 'main' }) }); return }
        setRestorePlan(r)
      }
      const onRestore = async () => {
        if (!confirm(t('pullConfirm', { name: eff.scenario || eff.branch || 'main' }))) return
        const r = await run('pull', () => api.post('/sync/pull', undefined, SYNC_TIMEOUT_MS))
        if (r && r.ok) {
          setRestorePlan(null)
          setNotice({ kind: 'ok', text: t('pulled', { name: eff.scenario || eff.branch || 'main', n: r.written.length, snap: r.safetySnapshot || '-', outcome: outcomeText(t, r.hmr) }) })
          bump()
        }
      }

      const modeSeg = h(Segmented, {
        value: mode, busy, disabled: !!busy, onChange: selectMode,
        options: [['', t('modeOff')], ['github', t('modeGithub')], ['gitee', t('modeGitee')], ['url', t('modeUrl')]],
      })
      // 标题行只展示结果：当前模式徽标 + 同步状态 + 操作按钮；模式选择在配置区里
      const modeText = modeLabel(t, mode)
      const modeBadge = h(Badge, { tone: mode ? 'ok' : undefined, title: `${t('syncMode')}: ${modeText}` }, h('span', { className: 'dmmc-dot' }), modeText)
      const pushBtn = h(Btn, { key: 'push', primary: true, busy: busy === 'push', disabled: !!busy || !ready, onClick: onPush, title: t('pushNow') }, t('pushNow'))
      const pullBtn = h(Btn, {
        key: 'pull', busy: busy === 'pull', title: t('pullNow'), onClick: onRestorePreview,
        disabled: !!busy || !ready || !sync || sync.loading || !!sync.error || sync.neverPushed,
      }, t('pullNow'))
      const recheckBtn = ready && h(Btn, {
        key: 'recheck', disabled: !!busy || !sync || sync.loading || !!sync.refreshing, onClick: () => bump(true),
        title: `${t('recheck')} · ${refreshTitle(t, sync)}`,
      }, sync && (sync.loading || sync.refreshing) ? h(Spinner) : '⟳')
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
      // 收起 = 隐藏而非卸载：配置区里的仓库 / 场景列表只在挂载时读取一次（宿主缓存），
      // 若收起时卸载、展开时重新挂载，就会再次读取并闪一下加载态——看起来像「点一下就刷新」
      const config = h('div', { className: 'dmmc-cfg', hidden: !open || undefined },
        modeRow,
        // key = 托管方：切换 GitHub / Gitee 时整个托管方配置区重新挂载——仓库 / 场景列表、已输入的凭据、登录中间态
        // 都属于原来的托管方，不能被原地复用到另一个托管方上（否则 GitHub 的仓库列表会出现在 Gitee 下面）
        providerOf(mode) && h(OAuthConfig, { key: providerOf(mode), t, status, eff, provider: providerOf(mode), busy, run, setNotice, refresh, bump, seq }),
        mode === 'url' && h(UrlSync, { t, status, eff, busy, run, setNotice }),
        // url 模式没有 GitHub 配置区，刷新配置放在配置区末尾
        mode === 'url' && h(RefreshPolicy, { t, eff, busy, run, setNotice }))

      return h(Card, { title: null },
        h('div', { className: 'dmmc-head' },
          h('h3', null, t('sync')),
          modeBadge,
          mode && h(SyncBadge, { t, sync, ready }),
          h('div', { className: 'dmmc-spacer' }),
          pushBtn, pullBtn, recheckBtn,
          toggle),
        // 后台 / 手动刷新失败但有旧结果：显示旧结果，并明确说明它是更早的
        sync && sync.refreshError && h(Note, { tone: 'warn' }, refreshTitle(t, sync)),
        restoreDrawer,
        config)
    }

    /** 刷新策略：后台按间隔刷新缓存；关闭后用各处的 ⟳ 手动刷新。 */
    const DEFAULT_REFRESH_MIN = 30

    /** 输入框尾部的「圈 ×」：点击恢复默认值。 */
    const RESET_ICON = h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' },
      h('circle', { cx: 8, cy: 8, r: 6.25 }),
      h('path', { d: 'M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4' }))

    /**
     * 刷新配置（与仓库 / 场景同款的行式布局）：下拉选手动 / 自动刷新；自动时跟一个「N 分钟刷新」输入框，
     * 框内尾部的 ⊗ 恢复默认 30 分钟。改动即保存（下拉切换立即保存；输入框失焦 / 回车保存）。
     */
    function RefreshPolicy({ t, eff, busy, run, setNotice }) {
      // hooks: 0 mins
      const [mins, setMins] = useState(String(eff.refreshIntervalMin || DEFAULT_REFRESH_MIN))
      useEffect(() => { setMins(String(eff.refreshIntervalMin || DEFAULT_REFRESH_MIN)) }, [eff.refreshIntervalMin])
      const auto = eff.autoRefresh !== false
      const saved = eff.refreshIntervalMin || DEFAULT_REFRESH_MIN
      const n = parseInt(mins, 10)
      const valid = /^\d+$/.test(mins.trim()) && n >= 5 && n <= 1440
      const save = async (patch) => {
        const r = await run('save-refresh', () => api.put('/settings', patch))
        if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
      }
      const commitMins = async () => {
        if (!valid) { setMins(String(saved)); setNotice({ kind: 'err', text: t('refreshInvalid') }); return }
        if (n !== saved) await save({ refreshIntervalMin: n })
      }
      const resetMins = async () => {
        setMins(String(DEFAULT_REFRESH_MIN))
        if (saved !== DEFAULT_REFRESH_MIN) await save({ refreshIntervalMin: DEFAULT_REFRESH_MIN })
      }
      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 }, title: t('autoRefreshHint') }, t('refreshPolicy')),
        h('div', { className: 'dmmc-row', style: { flex: 1, minWidth: 0 } },
          h('select', {
            className: 'dmmc-select', style: { maxWidth: 140 }, value: auto ? 'auto' : 'manual', disabled: !!busy,
            onChange: (e) => save({ autoRefresh: e.target.value === 'auto' }),
          }, h('option', { value: 'manual' }, t('refreshManual')), h('option', { value: 'auto' }, t('refreshAuto'))),
          auto && h('span', { className: 'dmmc-inputwrap' },
            h('input', {
              className: 'dmmc-input', type: 'text', inputMode: 'numeric', style: { width: 96 }, value: mins, disabled: !!busy,
              'aria-invalid': !valid || undefined, 'aria-label': t('refreshPolicy'),
              onChange: (e) => setMins(e.target.value), onBlur: () => { void commitMins() }, onKeyDown: (e) => { if (e.key === 'Enter') { void commitMins(); e.target.blur() } },
            }),
            h('button', {
              type: 'button', className: 'dmmc-input-reset', title: t('resetDefault', { n: DEFAULT_REFRESH_MIN }), 'aria-label': t('resetDefault', { n: DEFAULT_REFRESH_MIN }),
              disabled: !!busy || (valid && n === DEFAULT_REFRESH_MIN), onClick: () => { void resetMins() },
            }, RESET_ICON)),
          auto && h('span', { className: 'dmmc-desc' }, t('refreshEveryMinutes'))))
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

    // ── 托管方配置区（GitHub / Gitee 同一套流程）：登录 → 仓库 → 场景 → 刷新配置 → 退出 ──────

    /** 同步方式 → 托管方键（github | gitee）；url / 未启用 → null。 */
    function providerOf(mode) { return mode === 'gitee' ? 'gitee' : mode === 'github' ? 'github' : null }
    /** 托管方在 /status 里的状态块（github / gitee 同形）。 */
    function providerStatus(status, provider) { return (status && status[provider]) || {} }
    /** 同步方式显示名（动态文案键 modeOff / modeGithub / modeGitee / modeUrl）。 */
    function modeLabel(t, mode) { return t(mode === 'github' ? 'modeGithub' : mode === 'gitee' ? 'modeGitee' : mode === 'url' ? 'modeUrl' : 'modeOff') }

    /** 页面的访问来源（协议 + 主机 + 端口），取不到时为空串。 */
    function pageOrigin() {
      try { const loc = typeof window !== 'undefined' ? window.location : null; return (loc && loc.origin) || '' } catch { return '' }
    }
    /**
     * 设置页不是从本机回环地址打开的（经反向代理 / 隧道访问）→ 浏览器多半在另一台机器上，
     * Gitee 回调的 127.0.0.1:53198 指向的是浏览器那台电脑，到不了 dsh：等待态要直接给出手动完成的指引。
     */
    function isRemoteOrigin() {
      try {
        const loc = typeof window !== 'undefined' ? window.location : null
        if (!loc || !loc.hostname) return false
        return !/^(127\.0\.0\.1|localhost|\[::1\]|::1)$/i.test(String(loc.hostname))
      } catch { return false }
    }

    function OAuthConfig({ t, status, eff, provider, busy, run, setNotice, refresh, bump, seq }) {
      const gh = providerStatus(status, provider)
      const label = t('mode' + provider[0].toUpperCase() + provider.slice(1))
      const configured = !!eff.repoFullName
      const stepBadge = (n, lbl, state) => h('span', { className: 'dmmc-step' + (state ? ' dmmc-step-' + state : '') }, `${n} ${state === 'done' ? '✓ ' : ''}${lbl}`)
      const steps = configured ? null : h('div', { className: 'dmmc-steps' },
        stepBadge(1, t('stepLogin'), gh.authorized ? 'done' : 'active'), '→',
        stepBadge(2, t('stepRepo'), gh.authorized && !configured ? 'active' : ''), '→',
        stepBadge(3, t('stepScenario'), ''))
      // 退出登录作用于整个托管方同步（删除令牌并断开仓库 / 场景配置），所以放在配置区最底部，而不是账号行里
      const logoutRow = gh.authorized && h('div', { className: 'dmmc-row', style: { borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 10 } },
        h('div', { className: 'dmmc-spacer' }),
        h(Btn, { danger: true, busy: busy === 'logout', disabled: !!busy, onClick: () => { if (confirm(t('logoutConfirm', { provider: label }))) run('logout', () => api.post('/oauth/logout?provider=' + provider)) } }, t('logout')))
      return h('div', { className: 'dmmc-col' },
        steps,
        h(OAuthLogin, { t, status, provider, busy, run, setNotice, refresh }),
        gh.authorized && h(RepoRow, { t, status, eff, provider, busy, run, setNotice, refresh, bump, seq }),
        gh.authorized && configured && h(ScenarioSection, { t, status, eff, busy, run, setNotice, refresh, bump, seq }),
        // 刷新配置作用于这份同步（缓存 / 后台刷新），放在仓库 / 场景之后、退出登录之前
        configured && h(RefreshPolicy, { t, eff, busy, run, setNotice }),
        logoutRow)
    }

    /**
     * 账号行：只放登录状态本身。GitHub 走 Device Flow（输入一次性代码）；Gitee 走授权码 + 本机回环回调
     * （浏览器打开授权页，Gitee 回调到 127.0.0.1:53198，宿主换令牌）。退出登录在 OAuthConfig 底部。
     * 应用凭据：GitHub 平时不需要碰（内置 Client ID 即可）；Gitee 必须填 Client Secret（换令牌 / 续期都要），
     * 所以缺配置时一直显示（跟随当前状态，而非挂载时的初值），配置后收起为一个小开关。
     */
    function OAuthLogin({ t, status, provider, busy, run, setNotice, refresh }) {
      // hooks: 0 clientId, 1 secret, 2 copied, 3 authUrl, 4 appOpen（用户手动展开应用凭据）, 5 pasted（手动完成登录：粘贴的回调地址）
      const gh = providerStatus(status, provider)
      const flow = gh.flow || { phase: 'idle' }
      const pending = flow.phase === 'pending'
      const isGitee = provider === 'gitee'
      const label = t('mode' + provider[0].toUpperCase() + provider.slice(1))
      const q = '?provider=' + provider
      const [clientId, setClientId] = useState('')
      const [secret, setSecret] = useState('')
      const [copied, setCopied] = useState(false)
      const [authUrl, setAuthUrl] = useState('')
      const needApp = isGitee ? (!gh.appConfigured || !gh.secretConfigured) : !gh.appConfigured
      // 面板是否显示由「当前缺不缺配置」决定，不能只在挂载那一刻用 useState 初值算一次：账号行是原地重渲染的
      // （GitHub → Gitee 切换、保存 / 失效后的 Secret 都是已挂载组件上 status 变化），初值停在 false 就会
      // 「红字提示在下方填写，下面却既没有输入框也没有开关」。用户手动展开 / 收起只在配置齐全时才有意义。
      const [appOpen, setAppOpen] = useState(false)
      const showApp = needApp || appOpen
      const [pasted, setPasted] = useState('')

      // 授权进行中：轮询宿主状态（GitHub 由宿主向 GitHub 轮询设备码；Gitee 由宿主等回调）
      useEffect(() => {
        if (!pending) return
        const id = setInterval(async () => {
          try {
            const s = await api.get('/oauth/status' + q)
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
      // Gitee 授权页地址只存在组件状态里，页面刷新后会丢：进行中时向宿主取回（resume 不发起新流程），
      // 否则等待态里「打开 Gitee 授权页」按钮不见了，授权码过期后没法重新授权
      useEffect(() => {
        if (!pending || !isGitee || authUrl) return
        let alive = true
        api.post('/oauth/begin' + q + '&resume=1')
          .then((r) => { if (alive && r && r.authorizeUrl) setAuthUrl(r.authorizeUrl) })
          .catch(() => { /* 取不回不影响登录：回调到达 / 手动完成仍然生效 */ })
        return () => { alive = false }
      }, [pending, isGitee])

      const mins = flow.expiresAt ? Math.max(1, Math.ceil((flow.expiresAt - Date.now()) / 60000)) : 15

      const appPanel = showApp && h('div', { className: 'dmmc-sub' },
        h('div', { className: 'dmmc-row' },
          h('label', null, t('clientId')),
          h('input', { className: 'dmmc-input', value: clientId, placeholder: gh.appConfigured ? '' : (isGitee ? '91b11a…' : 'Ov23li…'), onChange: (e) => setClientId(e.target.value) }),
          h(Btn, {
            busy: busy === 'save-app', disabled: !!busy || !clientId.trim(),
            onClick: async () => {
              const r = await run('save-app', () => api.put('/settings', { [provider + 'ClientId']: clientId.trim() }))
              if (r && r.ok) { setClientId(''); setNotice({ kind: 'ok', text: t('appSaved') }) }
            },
          }, t('saveApp'))),
        isGitee && h('div', { className: 'dmmc-row' },
          h('label', null, t('giteeSecret')),
          h('input', { className: 'dmmc-input', type: 'password', value: secret, placeholder: gh.secretConfigured ? t('secretConfigured') : t('secretEmpty'), onChange: (e) => setSecret(e.target.value) }),
          h(Btn, {
            busy: busy === 'save-secret', disabled: !!busy || !secret.trim(),
            onClick: async () => {
              const r = await run('save-secret', () => api.put('/oauth/gitee/secret', { secret: secret.trim() }))
              if (r && r.ok) { setSecret(''); setNotice({ kind: 'ok', text: t('secretSaved') }) }
            },
          }, t('saveSecret'))),
        isGitee && h(Note, { tone: 'warn' }, t('giteeCallback', { url: gh.callbackUrl || 'http://127.0.0.1:53198/oauth/callback/gitee' }),
          ' ', t('giteeSecretHint')),
        !isGitee && h('p', { className: 'dmmc-desc' }, t('clientIdHint')))

      // 配置齐全时才给开关（缺配置时面板常开，没有可切换的状态）
      const appToggle = isGitee && !needApp && h(Btn, { onClick: () => setAppOpen(!appOpen), 'aria-expanded': appOpen }, t('appCredentials'))

      let body
      if (gh.authorized) {
        body = h('div', { className: 'dmmc-col' },
          h('div', { className: 'dmmc-row' },
            h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('loggedAs', { user: (gh.user && (gh.user.name || gh.user.login)) || '?' })),
            gh.refreshable && h(Badge, { title: t('tokenAutoRenewHint') }, '⟳ ', t('tokenAutoRenew')),
            h('div', { className: 'dmmc-spacer' }),
            appToggle),
          appPanel)
      } else if (pending && !isGitee) {
        const codeRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-code' }, flow.userCode),
          h(Btn, { primary: true, onClick: async () => { if (await copyText(flow.userCode || '')) { setCopied(true); setNotice({ kind: 'ok', text: t('copied') }) } } }, copied ? '✓ ' + t('copyCode') : t('copyCode')),
          h(Btn, { onClick: () => window.open(flow.verificationUri || GITHUB_DEVICE_URL, '_blank') }, t('openGithub')))
        const waitRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-busy' }, h(Spinner), t('loggingIn')),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, { danger: true, disabled: !!busy, onClick: () => run('oauth-cancel', () => api.post('/oauth/cancel' + q)) }, t('cancelLogin')))
        body = h('div', { className: 'dmmc-col' },
          h(Note, { tone: 'ok' }, h('div', null, t('deviceIntro', { min: mins })), codeRow),
          waitRow)
      } else if (pending && isGitee) {
        // 回调地址 127.0.0.1:53198 指向的是浏览器所在的电脑：经反向代理 / 隧道访问 dsh 时它到不了宿主，
        // 授权后会落在一个「无法访问」的页面上——code 和 state 就在那个页面的地址栏里，粘贴回来由宿主完成同一条换令牌路径
        const remote = isRemoteOrigin()
        const completeManually = async () => {
          const text = pasted.trim()
          if (!text) return
          // 宿主是升级前加载的旧代码时没有这个接口（404）：说清楚怎么办，而不是一句「not found」
          const r = await run('oauth-complete', () => api.post('/oauth/callback' + q, { callback: text }).catch((e) => {
            if (e && e.status === 404) throw new Error(t('manualCallbackNeedsRestart'))
            throw e
          }))
          // 成功后 run 内的 refresh 会让账号行切到「已登录」；失败原因由 run 显示在提示条上，流程仍在进行，可换新的回调地址重试
          if (r && r.ok) setPasted('')
        }
        const manualPanel = h('div', { className: 'dmmc-sub' },
          h('p', { className: 'dmmc-desc' }, t('manualCallbackHint')),
          h('div', { className: 'dmmc-row' },
            h('input', {
              className: 'dmmc-input', value: pasted, placeholder: t('manualCallbackPlaceholder'), spellCheck: false, autoComplete: 'off',
              'aria-label': t('completeLogin'),
              onChange: (e) => setPasted(e.target.value),
              onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); void completeManually() } },
            }),
            h(Btn, { primary: true, busy: busy === 'oauth-complete', disabled: !!busy || !pasted.trim(), onClick: completeManually }, t('completeLogin'))))
        const waitRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-busy' }, h(Spinner), t('loggingIn')),
          h('div', { className: 'dmmc-spacer' }),
          authUrl && h(Btn, { onClick: () => window.open(authUrl, '_blank') }, t('openGitee')),
          h(Btn, { danger: true, disabled: !!busy, onClick: () => { setAuthUrl(''); setPasted(''); run('oauth-cancel', () => api.post('/oauth/cancel' + q)) } }, t('cancelLogin')))
        body = h('div', { className: 'dmmc-col' },
          h(Note, { tone: remote ? 'warn' : 'ok' }, t(remote ? 'loopbackHintRemote' : 'loopbackHint', { origin: pageOrigin() })),
          waitRow,
          manualPanel)
      } else {
        body = h('div', { className: 'dmmc-col' },
          h('p', { className: 'dmmc-desc' }, t(isGitee ? 'oauthScopeNoteGitee' : 'oauthScopeNote')),
          !gh.appConfigured && h(Note, { tone: 'error' }, t(isGitee ? 'appMissingGitee' : 'appMissing')),
          isGitee && gh.appConfigured && !gh.secretConfigured && h(Note, { tone: 'error' }, t('secretMissing')),
          flow.phase === 'error' && h(Note, { tone: 'error' }, flow.error),
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              primary: true, busy: busy === 'oauth-begin', disabled: !!busy || !gh.appConfigured || (isGitee && !gh.secretConfigured),
              // GitHub：先在点击的同步栈里打开设备码页（地址固定），再向宿主申请设备码——放到 await 之后会被浏览器当弹窗拦截。
              // Gitee：授权页地址含本次的 state，必须等宿主返回；先在同一同步栈里开一个空白页，拿到地址后再导航，同样绕开弹窗拦截。
              onClick: async () => {
                if (!isGitee) {
                  window.open(GITHUB_DEVICE_URL, '_blank')
                  await run('oauth-begin', () => api.post('/oauth/begin' + q))
                  return
                }
                const w = window.open('', '_blank')
                const r = await run('oauth-begin', () => api.post('/oauth/begin' + q))
                if (r && r.authorizeUrl) { setAuthUrl(r.authorizeUrl); if (w) w.location.href = r.authorizeUrl; else window.open(r.authorizeUrl, '_blank') }
                else if (w) w.close()
              },
            }, t(isGitee ? 'loginGitee' : 'loginGithub')),
            h('div', { className: 'dmmc-spacer' }),
            appToggle),
          appPanel)
      }
      void label
      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 } }, t('account')),
        h('div', { style: { flex: 1, minWidth: 0 } }, body))
    }
    // 兼容旧名（渲染测试 / 外部引用）
    const GithubConfig = (props) => OAuthConfig({ ...props, provider: props.provider || 'github' })
    const GithubLogin = (props) => OAuthLogin({ ...props, provider: props.provider || 'github' })

    /** 组合框列表最多显示的仓库数；超出时提示继续输入筛选。 */
    const REPO_LIST_MAX = 50

    /**
     * 仓库行：可输入筛选的组合框。输入即按 owner/repo 过滤已有仓库（不区分大小写）；
     * 列表最后一项恒为「＋ 新建」：输入像一个仓库名（owner/repo，或 repo 落在登录用户名下）而账号下没有它时，
     * 直接以它为新建目标（复用创建面板），否则为「＋ 新建其它仓库…」（清空输入等待输入新名字）。
     */
    function RepoRow({ t, status, eff, provider = 'github', busy, run, setNotice, refresh, bump, seq }) {
      const gh = providerStatus(status, provider)
      const q = '?provider=' + provider
      const defaultName = gh.defaultRepoName || 'dsh-mm-config-repo'
      const login = gh.user && gh.user.login || ''
      const defaultFullName = login ? `${login}/${defaultName}` : defaultName
      // hooks: 0 repos, 1 pick, 2 isPrivate, 3 listOpen, 4 inputRef
      const [repos, setRepos] = useState(null)     // null=加载中；{error}=失败；数组=已加载
      const [pick, setPick] = useState(eff.repoFullName || defaultFullName) // 输入框文字：已配置的仓库，否则默认仓库（账号下没有它时即可直接新建）
      const [isPrivate, setIsPrivate] = useState(true)
      const [listOpen, setListOpen] = useState(false)
      const inputRef = useRef(null)

      // force=false 读宿主缓存（打开页面不再现算）；force=true（标题行 ⟳ / 新建仓库后）强制刷新
      const load = async (force = false) => {
        setRepos((cur) => (Array.isArray(cur) ? cur : null))
        try {
          const r = await api.get('/oauth/repos' + (force ? '?refresh=1&' : '?') + 'provider=' + provider)
          const list = r.repos || []
          setRepos(list)
          setPick((p) => p || defaultFullName)
        } catch (e) {
          setRepos({ error: String(e && e.message || e) })
          if (isAuthError(e)) void refresh()
        }
      }
      useEffect(() => { void load() }, [])
      // 标题行的 ⟳（seq.force）同时刷新仓库列表
      useEffect(() => { if (seq && seq.force) void load(true) }, [seq])

      const list = Array.isArray(repos) ? repos : []
      const byName = new Map(list.map((r) => [r.fullName, r]))
      const text = pick.trim()
      const picked = byName.get(text)
      // 精确命中已有仓库（如初始显示的当前仓库）时不过滤：聚焦即见全列表、当前项高亮；输入新内容才按它筛选
      const query = picked ? '' : text.toLowerCase()
      const matches = query ? list.filter((r) => r.fullName.toLowerCase().includes(query)) : list
      const shown = matches.slice(0, REPO_LIST_MAX)
      // 新建目标：输入像一个仓库名（owner/repo，或 repo 落在登录用户名下）而账号下没有它
      let createTarget = null
      if (text && !picked) {
        const hasOwner = text.includes('/')
        const owner = (hasOwner ? text.split('/')[0] : login).trim()
        const name = (hasOwner ? text.split('/').slice(1).join('/') : text).trim()
        if (owner && /^[\w.-]{1,100}$/.test(name)) createTarget = { owner, name }
      }
      const createFullName = createTarget ? `${createTarget.owner}/${createTarget.name}` : ''
      const isConfigured = !!eff.repoFullName && text.toLowerCase() === eff.repoFullName.toLowerCase()

      const selectRepo = async (fullName, knownPrivate) => {
        if (knownPrivate === false && !confirm(t('publicRepoWarn'))) return null
        const r = await run('repo-select', async () => {
          try {
            return await api.post('/repo/select', { provider, fullName, allowPublic: knownPrivate === false })
          } catch (e) {
            if (e && e.code === 'PUBLIC_REPO') {
              if (!confirm(e.message)) return null
              return api.post('/repo/select', { provider, fullName, allowPublic: true })
            }
            throw e
          }
        })
        if (r && r.ok) { setPick(fullName); setNotice({ kind: 'ok', text: t('repoInUse', { name: fullName }) }); bump() }
        return r
      }

      const onCreate = async () => {
        const name = (createTarget && createTarget.name || '').trim()
        const owner = (createTarget && createTarget.owner) || login
        if (!name || !owner) return
        const fullName = `${owner}/${name}`
        if (!confirm(t('createRepoConfirm', { name: fullName, visibility: isPrivate ? t('visibilityPrivate') : t('visibilityPublic') }))) return
        const created = await run('repo-create', () => api.post('/oauth/repos/create', { provider, owner, name, isPrivate }))
        if (!created || !created.repo) return
        await selectRepo(created.repo.fullName, created.repo.private)
        void load(true)
      }

      const choose = (fullName) => { setPick(fullName); setListOpen(false) }
      // 列表项 onMouseDown 阻止输入框失焦，点击才能落到 onClick；失焦后延迟收起
      const keepFocus = (e) => e.preventDefault()
      const items = shown.map((r) => h('div', {
        key: r.fullName, role: 'option', 'aria-selected': r.fullName === text,
        className: 'dmmc-li' + (r.fullName === text ? ' dmmc-li-current' : ''),
        onMouseDown: keepFocus, onClick: () => choose(r.fullName),
      },
        h('span', { className: 'dmmc-mono', style: { flex: 1 } }, r.fullName),
        h(Badge, { tone: r.private ? 'ok' : 'warn' }, r.private ? t('privateBadge') : t('publicBadge'))))
      if (matches.length > REPO_LIST_MAX) {
        items.push(h('div', { key: '__more', className: 'dmmc-li dmmc-li-btn dmmc-desc' }, t('repoMoreItems', { n: matches.length - REPO_LIST_MAX })))
      }
      // 最后一项恒为「＋ 新建」
      items.push(createTarget
        ? h('div', { key: '__new', role: 'option', className: 'dmmc-li dmmc-li-btn', onMouseDown: keepFocus, onClick: () => setListOpen(false) },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, `＋ ${t('createAs', { name: createFullName })}`))
        : h('div', { key: '__new-other', role: 'option', className: 'dmmc-li dmmc-li-btn', onMouseDown: keepFocus,
            onClick: () => { setPick(''); setListOpen(true); if (inputRef.current && inputRef.current.focus) inputRef.current.focus() } },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, `＋ ${t('repoNewOther')}`)))

      const combo = h('div', { className: 'dmmc-combo' },
        h('input', {
          ref: inputRef, className: 'dmmc-input', type: 'text', value: pick, disabled: !!busy, placeholder: t('repoFilterPlaceholder'),
          role: 'combobox', 'aria-expanded': listOpen, 'aria-autocomplete': 'list', autoComplete: 'off', spellCheck: false,
          onChange: (e) => { setPick(e.target.value); setListOpen(true) },
          onFocus: (e) => { setListOpen(true); if (e.target && e.target.select) e.target.select() },
          onBlur: () => { setTimeout(() => setListOpen(false), 120) },
          onKeyDown: (e) => {
            if (e.key === 'Escape') { setListOpen(false); e.target.blur() }
            else if (e.key === 'ArrowDown') { setListOpen(true); e.preventDefault() }
            else if (e.key === 'Enter') { if (picked) { setListOpen(false); e.preventDefault() } else if (matches.length === 1) { choose(matches[0].fullName); e.preventDefault() } }
          },
        }),
        listOpen && h('div', { className: 'dmmc-list dmmc-combo-list', role: 'listbox' }, items))

      const statusLine = !Array.isArray(repos)
        ? h('span', { className: 'dmmc-desc' }, repos && repos.error ? t('repoLoadFailed', { err: repos.error }) : [h(Spinner, { key: 's' }), ' ', t('loadingRepos')])
        : h('span', { className: 'dmmc-desc' }, query && matches.length !== list.length
            ? t('repoCountFiltered', { n: matches.length, total: list.length })
            : t('repoCount', { n: list.length }))

      let action
      // 新建面板只在列表收起时显示：输入过程中列表最后一项已经是「＋ 新建「X」」，点它或失焦后即出现面板
      if (createTarget && !isConfigured && !listOpen) {
        action = h('div', { className: 'dmmc-sub' },
          h(Note, { tone: 'warn' }, t('repoMissingHint', { name: createFullName || defaultFullName })),
          h('label', { className: 'dmmc-check' }, h('input', { type: 'checkbox', checked: isPrivate, onChange: (e) => setIsPrivate(e.target.checked) }), h('span', null, t('createPrivate'))),
          !isPrivate && h(Note, { tone: 'error' }, t('createPublicWarn')),
          h('div', { className: 'dmmc-row' },
            h(Btn, { primary: true, danger: !isPrivate, busy: busy === 'repo-create', disabled: !!busy || !createTarget.name || !createTarget.owner, onClick: onCreate }, t('createRepoBtn')),
            h('span', { className: 'dmmc-desc' }, t('repoHint', { name: defaultName }))))
      } else if (picked) {
        action = h('div', { className: 'dmmc-row' },
          h(Badge, { tone: picked.private ? 'ok' : 'warn' }, picked.private ? t('privateBadge') : t('publicBadge')),
          picked.desc && h('span', { className: 'dmmc-desc' }, picked.desc),
          isConfigured && h('span', { className: 'dmmc-desc' }, t('repoInUse', { name: eff.repoFullName })),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, {
            primary: true, busy: busy === 'repo-select', disabled: !!busy || isConfigured, title: isConfigured ? t('repoInUse', { name: eff.repoFullName }) : undefined,
            onClick: async () => { const r = await selectRepo(picked.fullName, picked.private); if (r && r.ok) void load() },
          }, t('useRepo')))
      } else if (isConfigured) {
        action = h('div', { className: 'dmmc-row' },
          h(Badge, { tone: eff.repoPrivate ? 'ok' : 'warn' }, eff.repoPrivate ? t('privateBadge') : t('publicBadge')),
          h('span', { className: 'dmmc-desc' }, t('repoInUse', { name: eff.repoFullName })))
      }

      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 } }, t('repo')),
        h('div', { className: 'dmmc-col', style: { flex: 1, minWidth: 0 } },
          h('div', { className: 'dmmc-row' }, combo, statusLine),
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
      // hooks: 0 list, 1 creating, 2 pick, 3 preview, 4 discard, 5 gate, 6 pendingAction, 7 newName, 8 from
      const [list, setList] = useState(null)        // null=加载中；{error}=失败
      const [creating, setCreating] = useState(false)
      const [pick, setPick] = useState('')
      const [preview, setPreview] = useState(null)
      const [discard, setDiscard] = useState(false)
      const [gate, setGate] = useState(null)         // { sync }
      const [pendingAction, setPendingAction] = useState(null) // { kind, run }
      const [newName, setNewName] = useState('')
      const [from, setFrom] = useState(current)

      // force=false 读宿主缓存（打开页面不再现算）；force=true（标题行 ⟳）强制刷新
      const load = async (force = false) => {
        setList((cur) => (Array.isArray(cur) ? cur : null))
        try {
          const r = await api.post('/scenario/list' + (force ? '?refresh=1' : ''), undefined, SYNC_TIMEOUT_MS)
          setList(r.scenarios || [])
          setFrom((f) => f || current)
        } catch (e) { setList({ error: String(e && e.message || e) }) }
      }
      // 仓库 / 场景变化、以及推送/恢复/切换后（seq）重新读取（这些操作已让宿主缓存失效）；标题行 ⟳（seq.force）同时强制刷新本列表
      useEffect(() => { void load(!!(seq && seq.force)) }, [eff.repoFullName, eff.scenario, seq])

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
        const p = await api.post('/scenario/preview', { scenario: name }, SYNC_TIMEOUT_MS)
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
        const p = await run('push', () => api.post('/sync/push', undefined, SYNC_TIMEOUT_MS))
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
      }

      const confirmSwitch = async () => {
        if (!preview) return
        const name = preview.scenario
        const r = await run('scenario-switch', async () => {
          try {
            return await api.post('/scenario/switch', { scenario: name, discardLocal: discard }, SYNC_TIMEOUT_MS)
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
          ? t('switchedApplied', { n: r.applied.written.length, snap: r.applied.safetySnapshot || '-', outcome: r.applied.hmr && r.applied.hmr.state !== 'none' ? '，' + outcomeText(t, r.applied.hmr) : '' })
          : t('switchedKept')
        setNotice({ kind: 'ok', text: t('switched', { s: r.scenario, applied }) })
        closeAll()
        bump()
      }

      const create = async () => {
        const name = newName.trim()
        if (!name) return
        const r = await gated('create', async (disc) => api.post('/scenario/create', { name, from, discardLocal: disc }, SYNC_TIMEOUT_MS))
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
            loading),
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
            if (r && r.ok) { setRestorePlan(null); setNotice({ kind: 'ok', text: t('restored', { n: r.written.length, snap: r.safetySnapshot || '-', outcome: outcomeText(t, r.hmr) }) }); await load() }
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
            if (r && r.ok) { setPending(null); setNotice({ kind: 'ok', text: t('imported', { n: r.written.length, snap: r.safetySnapshot || '-', outcome: outcomeText(t, r.hmr) }) }) }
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

    /**
     * 预览清单：每个文件一行（路径 / 敏感⚠ / 新增·覆盖·相同 / 生效方式），顶上一行汇总「N 个热生效，M 个需重启」。
     * effect 由宿主标注：live = profile 组合文件 + HMR 可用（写完即热生效）；restart = 需重启 dsh；none = 无变化。
     */
    function PlanList({ t, plan }) {
      const tone = { new: 'ok', overwrite: 'warn', same: undefined }
      const live = plan.filter((p) => p.effect === 'live').length
      const restart = plan.filter((p) => p.effect === 'restart').length
      const effectTone = { live: 'ok', restart: 'warn' }
      const effectTitle = { live: t('effectLiveHint'), restart: t('effectRestartHint') }
      let summary = null
      if (live + restart > 0) {
        summary = restart === 0 ? t('effectSummaryAllLive', { live }) : live === 0 ? t('effectSummaryAllRestart', { restart }) : t('effectSummary', { live, restart })
      }
      return h('div', { className: 'dmmc-col' },
        summary && h('div', { className: 'dmmc-note' }, summary),
        h('div', { className: 'dmmc-files' },
          plan.map((p) => h('div', { key: p.path, className: 'dmmc-row', style: { padding: '2px 0' } },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, p.path),
            p.warn && h(Badge, { tone: 'warn' }, h('span', { title: p.warn }, '⚠')),
            p.effect && p.effect !== 'none' && h(Badge, { tone: effectTone[p.effect], title: effectTitle[p.effect] }, t('effect' + p.effect[0].toUpperCase() + p.effect.slice(1))),
            h(Badge, { tone: tone[p.action] }, t('plan' + p.action[0].toUpperCase() + p.action.slice(1)))))))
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
      __components: { outcomeText, SettingsPage, Overview, SyncCard, UrlSync, GithubConfig, GithubLogin, RepoRow, GatePanel, ScenarioSection, BackupCard, ImportCard, PlanList, ScopeCard, SyncBadge, RefreshPolicy },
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
