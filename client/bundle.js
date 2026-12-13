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
     *  - 云同步卡片布局：标题行 = 同步方式 + 同步状态 + 同步按钮（推送 / 恢复 / 智能合并）+ 「配置」折叠开关；
     *    配置区默认收起，展开后按「登录 → 仓库 → 分支」排列，可随时修改。
     *    任何执行中的操作都在标题行下方显示转圈 + 正在做什么。
     *  - 智能合并：按钮只负责发起（POST /merge/begin）和跳转——宿主创建一个无工作区的创造模式会话并把
     *    两份配置的路径发进去，合并本身（apply 提交 → 询问 → sync 同步）在那个会话里完成。
     *  - 每次同步成功宿主都会在云端提交上打一个 git 标签并记下版本，概览里显示「同步版本」。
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
      // 回写预览（云同步恢复 / 切换分支）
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
      // 同步（标题行）
      sync: '云同步',
      syncDesc: '分支的 config/ 目录就是配置本身：推送把本机配置写进去，恢复把它写回本机；多台设备同步同一个分支即共享同一份配置。恢复/切换前一律自动拍安全快照。',
      syncMode: '同步方式',
      modeOff: '不启用',
      modeUrl: 'Git 仓库（URL）',
      modeGithub: 'GitHub',
      modeGitee: 'Gitee',
      modeSwitchConfirm: '切换同步方式会断开当前已配置的仓库与分支。确定切换到「{mode}」吗？',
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
      pullConfirm: '将用分支「{name}」的云端配置覆盖本地，恢复前自动拍安全快照。确定继续？（profile 组合文件自动热生效，其它文件重启后生效）',
      recheck: '重新检查',
      configureFirst: '请先展开配置完成连接',
      loadingRepos: '加载仓库中…',
      // 刷新策略（缓存 + 后台定时刷新）
      refreshPolicy: '刷新',
      refreshManual: '手动刷新',
      refreshAuto: '自动刷新',
      refreshEveryMinutes: '分钟刷新',
      notifyRemoteUpdate: '更新提醒',
      notifyRemoteUpdateHint: '开启后，刷新（自动或手动）检测到远端有新提交时会弹出提醒（默认关闭）。',
      settingNeedsRestart: '宿主加载的还是升级前的插件代码，暂不支持该设置项：请重启 dsh 后再试。',
      remoteUpdateTitle: '云端配置有更新',
      remoteUpdateBody: '分支「{branch}」有新的云端提交（{commit}，{n} 处差异），可前往「设置 → 配置管理」恢复或智能合并。',
      autoRefreshHint: '打开设置页直接显示缓存，后台按间隔刷新同步状态、分支与仓库列表；选手动刷新则只用标题行的 ⟳ 手动刷新（一次刷新全部三项，悬停可见上次刷新时间）。改动同步状态的操作（推送 / 恢复 / 切换 / 选仓库）会自动更新。改动即保存。',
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
      busyMerge: '准备智能合并',
      busyPreview: '读取云端配置',
      busyCheck: '检查同步状态',
      busyBranches: '读取分支列表',
      busySwitch: '切换分支',
      busyRepos: '加载仓库列表',
      busyRepoCreate: '创建仓库',
      busyRepoSelect: '切换仓库',
      busyLogin: '发起登录',
      busyLogout: '退出登录',
      busySave: '保存设置',
      busyConnect: '测试连接',
      busyMode: '切换同步方式',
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
      stepBranch: '分支',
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
      giteeAuthMode: '登录方式',
      giteeModeConnect: '中转单点登录',
      giteeModeDirect: '自建应用直连',
      connectServer: '应用服务器',
      connectProbing: '正在探测应用服务器…',
      connectReachable: '应用服务器已连接',
      connectUnreachable: '应用服务器不可连',
      connectReprobe: '重新探测',
      giteeConnectToken: '鉴权 Token',
      connectTokenEmpty: '填入管理员生成的 Token',
      connectTokenConfigured: '已保存（重新填写可覆盖）',
      saveConnectToken: '保存 Token',
      clearConnectToken: '清除',
      connectTokenSaved: '鉴权 Token 已保存',
      connectTokenCleared: '鉴权 Token 已清除',
      connectTokenMissing: '尚未填写鉴权 Token，无法登录。请在下方填写。',
      connectTokenApplyHint: '可通过向 {email} 发送申请邮件获取鉴权 Token',
      copyEmail: '复制邮箱',
      emailCopied: '已复制邮箱：{email}',
      testConnect: '测试连接',
      connectTestOk: '连接正常（Token：{name}），服务端 Gitee 应用已就绪',
      connectTestNotReady: '连接正常（Token：{name}），但管理员尚未在后台配置 Gitee 应用的 Client ID / Client Secret',
      connectNotice: '提醒：由于 Gitee 不支持 GitHub Device Flow 功能，需通过服务器跳转的方式进行登录，认证信息会流转到服务器上，服务器不会保存。可使用 {repo} 自行搭建服务器。',
      connectPendingHint: '已打开单点登录页，请在浏览器完成 Gitee 授权；授权成功后这里会自动登录，无需本机回调端口或手动粘贴回调地址。',
      loopbackHint: '已在本机 127.0.0.1:53198 等待 Gitee 回调；浏览器需与 dsh 在同一台机器。完成授权后这里会自动登录。',
      loopbackHintRemote: 'dsh 正在它所在的机器上等待 Gitee 回调（127.0.0.1:53198）。回调地址指向的是浏览器所在的电脑：本页面经 {origin} 打开，浏览器多半在另一台机器上，授权后跳转到的回调页会显示「无法访问」——这是正常的，按下方提示手动完成登录即可。',
      manualCallbackHint: '浏览器打不开回调地址？回到 Gitee 授权后跳转到的那个页面，复制地址栏里的完整地址（或其中的 code），粘贴到这里，点「完成登录」。',
      manualCallbackPlaceholder: '粘贴回调后的完整地址，或其中的 code',
      completeLogin: '完成登录',
      busyCompleteLogin: '完成登录',
      manualCallbackNeedsRestart: '宿主还不支持手动完成登录（dsh 加载的还是升级前的插件代码）：请重启 dsh 后再试。',
      appCredentials: '应用凭据',
      showAppCredentials: '展开应用凭据',
      hideAppCredentials: '收起应用凭据',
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
      // 分支（可输入筛选的组合框，与仓库行同款）
      branchDesc: '每个分支保存一份配置（config/ 目录）；默认分支为 main。',
      branchFilterPlaceholder: '输入以筛选分支，或直接输入新分支名',
      branchCurrent: '当前分支：{name}',
      useBranch: '使用该分支',
      branchNewOther: '新建其它分支…',
      branchMissingHint: '仓库里还没有分支「{name}」，可以直接创建。',
      branchInheritHint: '新分支默认基于「当前分支」创建并推送，本地配置保持不变。',
      inheritFrom: '基于分支',
      createBranchBtn: '创建并使用',
      currentBadge: '当前',
      noRemote: '尚未推送',
      branchCreated: '已创建分支「{b}」{pushed}',
      branchPushed: '，已推送到远端',
      branchPending: '，远端分支将在首次推送时创建',
      branchListFailed: '分支列表加载失败：{err}',
      // 切换闸门
      unsyncedTitle: '本地配置尚未同步',
      unsyncedNever: '当前本地配置还没有同步到分支「{name}」。切换前需要先把现有本地配置同步（推送）或放弃。',
      unsyncedChanges: '当前本地配置相对分支「{name}」有 {n} 处未同步的更改（新增 {a} · 修改 {c} · 云端多出 {r}）。切换前需要先同步（推送）或放弃。',
      gateSync: '立即同步，然后继续',
      gateSyncHint: '把本地配置推送到当前分支「{name}」，再继续切换。',
      gateDiscard: '放弃本地更改，继续',
      gateDiscardHint: '本地未同步的更改不会上传；若目标分支含配置，将用它覆盖本地（写前自动拍安全快照，可随时恢复）。',
      gateCancel: '取消',
      gateDiscardConfirm: '将放弃本地未同步的更改并继续。切换前会自动拍一份安全快照，可随时恢复。确定继续？',
      // 切换预览 / 恢复预览
      switchPreview: '切换到分支「{b}」',
      restorePreview: '从分支「{name}」恢复',
      targetNoBackup: '目标分支还没有任何配置：切换后本地配置保持不变，之后的推送会写入该分支。',
      applyFromBranch: '将用分支「{b}」的云端配置覆盖本地（写前自动拍安全快照；profile 组合文件自动热生效，其它文件重启后生效）。',
      confirmSwitch: '确认切换',
      confirmPull: '确认恢复',
      switched: '已切换到分支「{b}」{applied}',
      switchedApplied: '，并回写 {n} 个文件（安全快照：{snap}）{outcome}',
      switchedKept: '，本地配置保持不变',
      pulled: '已从分支「{name}」恢复 {n} 个文件（安全快照：{snap}）。{outcome}',
      // 回写后的生效方式（宿主 HMR）
      restartRequired: '重启后生效',
      hmrLive: 'profile 组合已通过 HMR 热生效，无需重启',
      hmrLivePartialFiles: 'profile 组合已通过 HMR 热生效；其它文件重启后生效',
      hmrPending: 'profile 组合已热生效；{n} 个已加载模块需重启后生效',
      hmrRestartReason: '需重启 dsh 生效（{reason}）',
      hmrUnavailable: '重启后生效（HMR 未启用）',
      hmrFailed: '热生效失败：{err}；可重启 dsh 使其生效',
      pullNoBackup: '云端分支「{name}」还没有配置，先推送一次。',
      // 智能合并（标题行第三个按钮：开一个无工作区的创造模式会话，让助手合并本机与云端配置）
      mergeNow: '智能合并',
      mergeTitle: '本机和云端都有改动时，开一个会话让助手把两份配置合起来——不覆盖任何一方。助手提交后问你同不同意同步。',
      mergeConfirm: '「智能合并」会新建一个会话（分支「{name}」），由助手对比并合并本机与云端配置，经你确认后才会同步。确定继续吗？',
      mergeSynced: '本机与云端已一致，无需合并',
      mergeNever: '云端还没有配置，先推送一次',
      mergeUnsupported: '智能合并不可用：{reason}',
      mergeNeedsRestart: '宿主加载的还是升级前的插件代码，不支持智能合并：请重启 dsh 后再试。',
      mergeSessionTitle: '合并配置 · {name} · {time}',
      mergeStarted: '已创建合并会话，正在打开——接下来在那个会话里完成合并。',
      mergeOpenFailed: '合并会话已创建（{id}），但没能自动打开：请在左侧会话列表的「未分组」里找到它继续。',
      // 同步版本（本机配置上次同步到的云端版本 = 一个 git 标签）
      syncVersion: '同步版本',
      syncVersionHint: '本机这份配置上次同步到的云端版本。它是云端仓库里的一个 git 标签：git tag -l "dsh-mm-config/*" 列出全部版本，git diff <标签A> <标签B> 比较两个版本；智能合并以它为三方合并的基准。',
      versionTime: '版本时间',
      versionTimeHint: '本机当前使用版本的创建时间',
      latestVersionTime: '最新版本时间',
      latestVersionTimeHint: '远端当前分支最新版本的创建时间',
      refreshTime: '刷新时间',
      refreshTimeHint: '上次从远端查询刷新同步状态的时间',
      noSyncVersion: '这份本机配置还没同步过',
      versionTag: '版本 {tag}',
      syncTagFailed: '版本标签没打上（{err}）',
      // 在另一个设备应用（跨设备配置导出 / 导入）
      transferTitle: '在另一个设备应用',
      transferDesc: '导出当前模块的同步配置（含版本号、加密存储，不含实际同步文件与登录令牌）；在新设备导入并完成登录鉴权后即可同步。',
      transferPassphrasePlaceholder: '加密密钥（留空默认 dsh-mm-config）',
      transferExport: '导出',
      transferExportCopied: '配置文本已生成并复制到剪切板',
      transferExportReady: '配置文本已生成，请手动复制或保存为 txt',
      transferCopy: '复制',
      transferCopied: '已复制到剪切板',
      transferSaveTxt: '保存为 txt',
      transferSavedTxt: '已保存为 {file}',
      transferClose: '收起',
      transferImportToggle: '导入配置',
      transferImportPlaceholder: '粘贴从另一台设备导出的配置文本（DSHMMC1:…），或点击下方「从文件读取」',
      transferLoadTxt: '从文件读取',
      transferImportApply: '应用导入配置',
      transferImported: '已导入 v{v} 模块配置，请在上方完成登录鉴权后同步',
      transferReadFileFailed: '读取文件失败：{err}',
      busyConfigExport: '导出配置',
      busyConfigImport: '导入配置',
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
      sync: 'Cloud sync',
      syncDesc: 'The config/ directory of a branch is the config itself: push writes your local config there, restore writes it back; devices sharing a branch share one config. A safety snapshot is taken before any restore or switch.',
      syncMode: 'Sync mode',
      modeOff: 'Off',
      modeUrl: 'Git repo (URL)',
      modeGithub: 'GitHub',
      modeGitee: 'Gitee',
      modeSwitchConfirm: 'Switching the sync mode disconnects the configured repository and branch. Switch to "{mode}"?',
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
      pullConfirm: 'Local files will be overwritten with the cloud config of branch "{name}"; a safety snapshot is taken first. Continue? (Profile composition files apply live; other files need a restart.)',
      recheck: 'Re-check',
      configureFirst: 'Expand Configure to finish the connection first',
      loadingRepos: 'Loading repositories…',
      refreshPolicy: 'Refresh',
      refreshManual: 'Manual refresh',
      refreshAuto: 'Auto refresh',
      refreshEveryMinutes: 'minutes',
      notifyRemoteUpdate: 'Update alerts',
      notifyRemoteUpdateHint: 'When enabled, show a reminder whenever a refresh (auto or manual) detects new remote commits (off by default).',
      settingNeedsRestart: 'The host is still running plugin code from before this upgrade and does not recognize this setting yet: restart dsh and try again.',
      remoteUpdateTitle: 'Cloud config updated',
      remoteUpdateBody: 'Branch "{branch}" has a new cloud commit ({commit}, {n} change(s)). Open Settings → Config manager to restore or smart merge.',
      autoRefreshHint: 'Opening settings shows cached data; the background refreshes sync status, branches and the repo list on an interval. Pick Manual refresh to use only the ⟳ in the header (one click refreshes all three; hover for the last refresh time). Operations that change sync state (push / restore / switch / pick repo) still update it automatically. Changes are saved immediately.',
      resetDefault: 'Reset to default ({n} min)',
      refreshInvalid: 'The interval must be an integer from 5 to 1440 minutes; restored the saved value',
      lastRefresh: 'Last refreshed: {time} (click to force refresh)',
      neverRefreshed: 'Not refreshed yet (click to refresh)',
      lastRefreshFailed: 'Refresh at {time} failed: {err} (showing an earlier result; click to retry)',
      busyPrefix: 'Working: ',
      busyGeneric: 'processing',
      busyPush: 'pushing to cloud',
      busyPull: 'restoring from cloud',
      busyMerge: 'preparing smart merge',
      busyPreview: 'reading cloud config',
      busyCheck: 'checking sync status',
      busyBranches: 'loading branches',
      busySwitch: 'switching branch',
      busyRepos: 'loading repositories',
      busyRepoCreate: 'creating repository',
      busyRepoSelect: 'switching repository',
      busyLogin: 'starting sign-in',
      busyLogout: 'signing out',
      busySave: 'saving settings',
      busyConnect: 'testing connection',
      busyMode: 'switching sync mode',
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
      stepBranch: 'Branch',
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
      giteeAuthMode: 'Sign-in mode',
      giteeModeConnect: 'Connect server SSO',
      giteeModeDirect: 'Direct app loopback',
      connectServer: 'App server',
      connectProbing: 'Probing app server…',
      connectReachable: 'App server connected',
      connectUnreachable: 'App server unreachable',
      connectReprobe: 'Retry probe',
      giteeConnectToken: 'Auth token',
      connectTokenEmpty: 'Enter token issued by admin',
      connectTokenConfigured: 'saved (type to replace)',
      saveConnectToken: 'Save token',
      clearConnectToken: 'Clear',
      connectTokenSaved: 'Auth token saved',
      connectTokenCleared: 'Auth token cleared',
      connectTokenMissing: 'The auth token is missing; enter it below.',
      connectTokenApplyHint: 'Request an auth token by emailing {email}',
      copyEmail: 'Copy email',
      emailCopied: 'Email copied: {email}',
      testConnect: 'Test connection',
      connectTestOk: 'Connected (token: {name}); server Gitee app is ready',
      connectTestNotReady: 'Connected (token: {name}), but the admin has not configured the Gitee Client ID / Secret on the server yet',
      connectNotice: 'Note: Gitee does not support GitHub Device Flow, so sign-in goes through a redirect server. Auth credentials pass through the server transiently and are never stored. You can self-host your own server from {repo}.',
      connectPendingHint: 'Opened the SSO sign-in page — authorize Gitee in your browser; sign-in completes here automatically without a loopback port or manual callback.',
      loopbackHint: 'Waiting for the Gitee callback on 127.0.0.1:53198; the browser must run on the same machine as dsh. Sign-in completes automatically after authorization.',
      loopbackHintRemote: 'dsh is waiting for the Gitee callback on its own machine (127.0.0.1:53198). The callback address points at the computer the browser runs on: this page was opened via {origin}, so the browser is most likely on another machine and the callback page will show "can\'t be reached" after authorizing — that is expected; finish sign-in manually as shown below.',
      manualCallbackHint: 'Browser cannot open the callback address? Go back to the page Gitee redirected to, copy the full address from the address bar (or just the code), paste it here and click "Finish sign-in".',
      manualCallbackPlaceholder: 'Paste the full callback address, or the code',
      completeLogin: 'Finish sign-in',
      busyCompleteLogin: 'finishing sign-in',
      manualCallbackNeedsRestart: 'The host does not support finishing sign-in manually yet (dsh still runs the plugin code loaded before the upgrade): restart dsh and try again.',
      appCredentials: 'App credentials',
      showAppCredentials: 'Expand app credentials',
      hideAppCredentials: 'Collapse app credentials',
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
      branchDesc: 'Each branch keeps one config (in config/); the default branch is main.',
      branchFilterPlaceholder: 'Type to filter branches, or enter a new branch name',
      branchCurrent: 'Current branch: {name}',
      useBranch: 'Use this branch',
      branchNewOther: 'New other branch…',
      branchMissingHint: 'This repo has no branch "{name}" yet; create it directly.',
      branchInheritHint: 'A new branch starts from the current branch by default and local config is left untouched.',
      inheritFrom: 'Based on',
      createBranchBtn: 'Create & use',
      currentBadge: 'current',
      noRemote: 'not pushed yet',
      branchCreated: 'Created branch "{b}"{pushed}',
      branchPushed: ', pushed to remote',
      branchPending: ', remote branch is created on first push',
      branchListFailed: 'Failed to load branches: {err}',
      unsyncedTitle: 'Local config not synced',
      unsyncedNever: 'The local config has never been synced to branch "{name}". Sync (push) or discard it before switching.',
      unsyncedChanges: 'The local config has {n} unsynced change(s) against branch "{name}" (new {a} · modified {c} · remote-only {r}). Sync (push) or discard them before switching.',
      gateSync: 'Sync now, then continue',
      gateSyncHint: 'Pushes the local config to the current branch "{name}", then continues.',
      gateDiscard: 'Discard local changes, continue',
      gateDiscardHint: 'Unsynced local changes are not uploaded; if the target branch has a config it overwrites local files (a safety snapshot is taken first and can be restored any time).',
      gateCancel: 'Cancel',
      gateDiscardConfirm: 'Discard unsynced local changes and continue? A safety snapshot is taken first and can be restored any time.',
      switchPreview: 'Switch to branch "{b}"',
      restorePreview: 'Restore from branch "{name}"',
      targetNoBackup: 'The target branch has no config yet: local config stays as is, and later pushes go to that branch.',
      applyFromBranch: 'Local files will be overwritten with the cloud config of branch "{b}" (a safety snapshot is taken first; profile composition files apply live, other files need a restart).',
      confirmSwitch: 'Confirm switch',
      confirmPull: 'Confirm restore',
      switched: 'Switched to branch "{b}"{applied}',
      switchedApplied: ', restored {n} files (safety snapshot: {snap}){outcome}',
      switchedKept: ', local config kept',
      pulled: 'Restored {n} files from branch "{name}" (safety snapshot: {snap}). {outcome}',
      restartRequired: 'Restart to take effect',
      hmrLive: 'profile composition applied live via HMR, no restart needed',
      hmrLivePartialFiles: 'profile composition applied live via HMR; other files need a restart',
      hmrPending: 'profile composition applied live; {n} loaded module(s) need a restart',
      hmrRestartReason: 'Restart dsh to take effect ({reason})',
      hmrUnavailable: 'Restart to take effect (HMR is not enabled)',
      hmrFailed: 'live apply failed: {err}; restart dsh to take effect',
      pullNoBackup: 'Branch "{name}" has no cloud config yet — push once first.',
      // Smart merge (third header button: opens a workspace-less Creator session that merges local and cloud)
      mergeNow: 'Smart merge',
      mergeTitle: 'When both sides changed, open a session and let the assistant merge the two configs — neither side is overwritten. It commits, then asks you before syncing.',
      mergeConfirm: 'Smart merge will create a new session for branch "{name}", where the assistant merges local and cloud configs and syncs only after your approval. Continue?',
      mergeSynced: 'Local and cloud already match — nothing to merge',
      mergeNever: 'The cloud has no config yet — push once first',
      mergeUnsupported: 'Smart merge is unavailable: {reason}',
      mergeNeedsRestart: 'The host is still running the plugin code from before this upgrade and does not support smart merge: restart dsh and try again.',
      mergeSessionTitle: 'Merge config · {name} · {time}',
      mergeStarted: 'Merge session created — opening it now. Finish the merge in that session.',
      mergeOpenFailed: 'The merge session ({id}) was created but could not be opened automatically: find it under "Ungrouped" in the session list.',
      // Synced version (the cloud version local config was last synced to = a git tag)
      syncVersion: 'Synced version',
      syncVersionHint: 'The cloud version this local config was last synced to. It is a git tag in the cloud repo: git tag -l "dsh-mm-config/*" lists every version and git diff <tagA> <tagB> compares two; smart merge uses it as the three-way base.',
      versionTime: 'Version time',
      versionTimeHint: 'Creation time of the version currently in use',
      latestVersionTime: 'Latest version time',
      latestVersionTimeHint: 'Creation time of the latest version on the remote branch',
      refreshTime: 'Last refreshed',
      refreshTimeHint: 'When sync status was last queried from the remote',
      noSyncVersion: 'This local config has never been synced',
      versionTag: 'version {tag}',
      syncTagFailed: 'version tag failed ({err})',
      // Use on another device (module config export / import)
      transferTitle: 'Use on another device',
      transferDesc: 'Export this plugin\'s sync settings only (versioned and encrypted; excludes synced files and login tokens). Import on another device, sign in, and sync.',
      transferPassphrasePlaceholder: 'Encryption key (empty = default dsh-mm-config)',
      transferExport: 'Export',
      transferExportCopied: 'Config text generated and copied to clipboard',
      transferExportReady: 'Config text generated — copy it or save as .txt',
      transferCopy: 'Copy',
      transferCopied: 'Copied to clipboard',
      transferSaveTxt: 'Save as .txt',
      transferSavedTxt: 'Saved as {file}',
      transferClose: 'Hide',
      transferImportToggle: 'Import config',
      transferImportPlaceholder: 'Paste the exported config text (DSHMMC1:…), or click "Load from file" below',
      transferLoadTxt: 'Load from file',
      transferImportApply: 'Apply imported config',
      transferImported: 'Imported v{v} module config — sign in above to start syncing',
      transferReadFileFailed: 'Failed to read file: {err}',
      busyConfigExport: 'exporting config',
      busyConfigImport: 'importing config',
      refresh: 'Refresh',
      retry: 'Retry',
      error: 'Something went wrong',
      dismiss: 'OK',
    }

    /** busy id → 文案键（标题行下方的转圈提示）。 */
    const BUSY_LABEL = {
      push: 'busyPush', pull: 'busyPull', merge: 'busyMerge', preview: 'busyPreview', 'sync-check': 'busyCheck', 'branch-list': 'busyBranches',
      'branch-switch': 'busySwitch', 'branch-create': 'busySwitch', 'branch': 'busyGeneric', repos: 'busyRepos', 'repo-create': 'busyRepoCreate',
      'repo-select': 'busyRepoSelect', 'oauth-begin': 'busyLogin', logout: 'busyLogout', 'save-app': 'busySave', 'git-binary': 'busySave',
      'clear-token': 'busySave', 'clear-app': 'busySave', connect: 'busyConnect', 'mode-off': 'busyMode', 'mode-github': 'busyMode', 'mode-gitee': 'busyMode', 'mode-url': 'busyMode', disconnect: 'busyMode',
      'save-refresh': 'busySave', 'save-secret': 'busySave', 'oauth-complete': 'busyCompleteLogin',
      'save-connect-token': 'busySave', 'clear-connect-token': 'busySave',
      'test-connect': 'busyConnect', 'gitee-auth-mode': 'busyMode',
      'config-export': 'busyConfigExport', 'config-import': 'busyConfigImport',
    }

    // ── API ────────────────────────────────────────────────────────────────────

    const API = '/dsh-mm-config/api'
    /** 客户端请求超时：宿主卡住时必须报错并释放 busy，而不是让后续点击永远被忽略。 */
    const REQUEST_TIMEOUT_MS = 120000

    /** 同步 / 分支类操作：服务端可能正卡在 git 直连传输上（有 45 秒上限），等久一点而不是让客户端先放弃。 */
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

    /**
     * 把界面切到某个会话（智能合并创建的会话）。运行时由 apply() 接上宿主的 uiWorkspace 服务——与内置「计划任务」
     * 跳转会话是同一做法；离线渲染测试里换成桩。会话刚创建、客户端列表可能还没收到它的加入通知：报 unknown session
     * 时先刷新列表再试一次。跳转失败不影响会话本身（它已在侧栏「未分组」里），返回是否跳转成功。
     */
    let openSessionImpl = async () => false
    async function openMergeSession(sessionId) {
      try { return await openSessionImpl(sessionId) } catch { return false }
    }

    /** 同步结果 → 提示条上的版本后缀：「· 版本 <标签>」；标签没打上时如实说明（同步本身已成功）。 */
    function versionSuffix(t, r) {
      if (!r) return ''
      if (r.tag) return ' · ' + t('versionTag', { tag: r.tag })
      return r.tagError ? ' · ' + t('syncTagFailed', { err: r.tagError }) : ''
    }

    /** 智能合并会话的标题：「合并配置 · 分支 · 月-日 时:分」（会话列表里默认显示的是 cwd 目录名，不好认）。 */
    function mergeSessionTitle(t, name, now = new Date()) {
      const p = (n) => String(n).padStart(2, '0')
      return t('mergeSessionTitle', { name, time: `${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}` })
    }

    /** 跨组件共享的远端更新提醒状态（SettingsPage / SyncCard / shell.overlay 浮层同步）。 */
    const updateNoticeBus = {
      notice: null,
      enabled: false,
      listeners: new Set(),
      emit() { for (const fn of this.listeners) fn({ notice: this.notice, enabled: this.enabled }) },
      setNotice(notice) { this.notice = notice || null; this.emit() },
      setEnabled(enabled) {
        this.enabled = enabled === true
        if (!this.enabled) this.notice = null
        this.emit()
      },
      sync(enabled, notice) {
        this.enabled = enabled === true
        this.notice = this.enabled ? (notice || null) : null
        this.emit()
      },
      subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) },
    }

    const api = {
      get: (path, timeoutMs) => apiFetch(path, { timeoutMs }).then(apiJson),
      post: (path, body, timeoutMs) => apiFetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), timeoutMs }).then(apiJson),
      put: (path, body) => apiFetch(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }).then(apiJson),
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

    function downloadText(filename, content) {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* ignore */ } }, 1000)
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
     .dmmc-btn:focus-visible, .dmmc-input:focus-visible, .dmmc-select:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 1px; }
     .dmmc-card a { color: var(--dsw-alias-brand-primary); }
     .dmmc-btn-danger:hover:not(:disabled) { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
     .dmmc-input, .dmmc-select { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 4px 8px; font-size: 12px; line-height: 20px; min-width: 0; }
     .dmmc-input { flex: 1; }
     .dmmc-input:focus, .dmmc-select:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
     .dmmc-input[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary); }
     .dmmc-textarea { width: 100%; box-sizing: border-box; resize: vertical; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 8px; font-size: 12px; line-height: 1.5; }
     .dmmc-textarea:focus { outline: none; border-color: var(--dsw-alias-brand-primary); }
     .dmmc-inputwrap { position: relative; display: inline-flex; align-items: center; flex: none; }
     .dmmc-inputwrap .dmmc-input { padding-right: 28px; }
     .dmmc-input-reset { position: absolute; right: 5px; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
     .dmmc-input-reset:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
     .dmmc-input-reset:disabled { opacity: 0.3; cursor: default; }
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
     .dmmc-combo { position: relative; flex: 1; min-width: 180px; }
     .dmmc-combo > .dmmc-input { width: 100%; box-sizing: border-box; }
     .dmmc-combo-row { flex-wrap: nowrap; }
     .dmmc-combo-row > .dmmc-badge, .dmmc-combo-row > .dmmc-btn { flex: none; }
     .dmmc-repo-desc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; }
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
     .dmmc-check-inline { align-items: center; gap: 6px; margin-left: 6px; white-space: nowrap; }
     .dmmc-check-inline input { margin: 0; }
     .dmmc-kv { display: grid; grid-template-columns: minmax(72px, max-content) 1fr; gap: 8px 12px; font-size: 12px; margin: 0; align-items: center; }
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
     .dmmc-chevron-ud { display: inline-flex; align-items: center; transition: transform .15s; }
     .dmmc-chevron-up { transform: rotate(180deg); }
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

    function fmtTime(iso, never) {
      if (!iso) return never
      try { return new Date(iso).toLocaleString() } catch { return iso }
    }

    /** 从同步标签（…/vYYYYMMDD-HHMMSS）解析版本的 UTC 时间，作为旧版 state.lastSync 缺少 versionAt 时的兜底。 */
    function parseTagTime(tag) {
      const m = String(tag || '').match(/\/v(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d+)?$/)
      if (!m) return null
      const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
      return Number.isFinite(ms) ? new Date(ms).toISOString() : null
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

    function SettingsPage({ t, close }) {
      const [status, setStatus] = useState(null)
      const [statusError, setStatusError] = useState(null)
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null) // {kind:'ok'|'err', text}
      const [liveSync, setLiveSync] = useState(null)

      const refresh = async () => {
        try {
          const s = await api.get('/status')
          setStatus(s)
          setStatusError(null)
          updateNoticeBus.sync(!!(s && s.settings && s.settings.notifyRemoteUpdate), s && s.updateNotice)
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

        h(Overview, { t, status, sync: liveSync, refresh, busy, run, setNotice }),
        h(SyncCard, { t, status, eff, busy, run, setNotice, refresh, onSyncChange: setLiveSync, close }),
        h(DeviceTransferCard, { t, status, eff, busy, run, setNotice }))
    }

    /**
     * 在另一个设备应用：导出 / 导入本模块的同步配置（不含实际同步文件内容与任何登录令牌）。
     * 导出为带版本号、Base64 转换并加密的字符串（默认密钥 dsh-mm-config），点击导出时自动复制到剪切板，
     * 并提供再次「复制」和「保存为 txt」按钮；在新设备可直接粘贴或读取 txt 文件按版本号迁移导入。
     */
    function DeviceTransferCard({ t, busy, run, setNotice }) {
      // hooks: 0 passphrase, 1 exported, 2 importOpen, 3 importText, 4 fileRef
      const [passphrase, setPassphrase] = useState('')
      const [exported, setExported] = useState(null) // null | { text, fileName, schemaVersion }
      const [importOpen, setImportOpen] = useState(false)
      const [importText, setImportText] = useState('')
      const fileRef = useRef(null)

      const onExport = async () => {
        const key = passphrase.trim()
        const r = await run('config-export', () => api.post('/config/export', key ? { passphrase: key } : {}))
        if (!r || !r.text) return
        setExported({ text: r.text, fileName: r.fileName || 'dsh-mm-config.txt', schemaVersion: r.schemaVersion || 1 })
        const ok = await copyText(r.text)
        setNotice({ kind: 'ok', text: ok ? t('transferExportCopied') : t('transferExportReady') })
      }

      const onCopy = async () => {
        if (!exported || !exported.text) return
        if (await copyText(exported.text)) setNotice({ kind: 'ok', text: t('transferCopied') })
      }

      const onSaveTxt = () => {
        if (!exported || !exported.text) return
        const file = exported.fileName || 'dsh-mm-config.txt'
        downloadText(file, exported.text + '\n')
        setNotice({ kind: 'ok', text: t('transferSavedTxt', { file }) })
      }

      const onFileChange = async (e) => {
        const file = e && e.target && e.target.files && e.target.files[0]
        if (!file) return
        try {
          const content = await file.text()
          setImportText(String(content || '').trim())
        } catch (err) {
          setNotice({ kind: 'err', text: t('transferReadFileFailed', { err: String(err && err.message || err) }) })
        } finally {
          if (e && e.target) e.target.value = ''
        }
      }

      const onImport = async () => {
        const text = importText.trim()
        if (!text) return
        const key = passphrase.trim()
        const r = await run('config-import', () => api.post('/config/import', { text, ...(key ? { passphrase: key } : {}) }))
        if (r && r.ok) {
          setImportText('')
          setImportOpen(false)
          setNotice({ kind: 'ok', text: t('transferImported', { v: r.schemaVersion || 1 }) })
        }
      }

      return h(Card, { title: t('transferTitle') },
        h('p', { className: 'dmmc-desc' }, t('transferDesc')),
        h('div', { className: 'dmmc-row' },
          h('input', {
            className: 'dmmc-input', type: 'password', value: passphrase,
            placeholder: t('transferPassphrasePlaceholder'), autoComplete: 'off',
            onChange: (e) => setPassphrase(e.target.value),
          }),
          h(Btn, { primary: true, busy: busy === 'config-export', disabled: !!busy, onClick: onExport }, t('transferExport')),
          h(Btn, {
            disabled: !!busy, 'aria-expanded': importOpen,
            onClick: () => setImportOpen(!importOpen),
          }, t('transferImportToggle'), h('span', { className: 'dmmc-chevron-ud' + (importOpen ? ' dmmc-chevron-up' : '') }, CHEVRON_DOWN_ICON))),
        exported && h('div', { className: 'dmmc-sub' },
          h('textarea', { className: 'dmmc-textarea dmmc-mono', readOnly: true, rows: 4, value: exported.text }),
          h('div', { className: 'dmmc-row' },
            h(Badge, null, `v${exported.schemaVersion}`),
            h('div', { className: 'dmmc-spacer' }),
            h(Btn, { primary: true, onClick: onCopy }, t('transferCopy')),
            h(Btn, { onClick: onSaveTxt }, t('transferSaveTxt')),
            h(Btn, { onClick: () => setExported(null) }, t('transferClose')))),
        importOpen && h('div', { className: 'dmmc-sub' },
          h('textarea', {
            className: 'dmmc-textarea dmmc-mono', rows: 4, value: importText,
            placeholder: t('transferImportPlaceholder'), spellCheck: false,
            onChange: (e) => setImportText(e.target.value),
          }),
          h('input', { ref: fileRef, type: 'file', accept: '.txt,text/plain', style: { display: 'none' }, onChange: onFileChange }),
          h('div', { className: 'dmmc-row' },
            h(Btn, { disabled: !!busy, onClick: () => { if (fileRef.current) fileRef.current.click() } }, t('transferLoadTxt')),
            h('div', { className: 'dmmc-spacer' }),
            h(Btn, { primary: true, busy: busy === 'config-import', disabled: !!busy || !importText.trim(), onClick: onImport }, t('transferImportApply')))))
    }

    function Overview({ t, status, sync, refresh, run, setNotice, busy }) {
      const last = status && status.lastResult
      const [gitBinary, setGitBinary] = useState('')
      const gitMissing = status && status.gitAvailable === false
      const icon = { push: '⬆', pull: '⬇', switch: '⇄', create: '＋', merge: '⇉' }
      let line = t('never')
      if (last) {
        const loc = last.branch || last.scenario
        const where = loc ? ` (${loc})` : ''
        const phase = last.kind === 'merge' && last.phase ? ` (${last.phase === 'begin' ? '开始' : last.phase === 'apply' ? '提交' : '同步'})` : ''
        line = `${icon[last.kind] || '•'} ${last.ok ? '✓' : '✗'} ${fmtTime(last.at, t('never'))}${where}${phase}${last.error ? ' — ' + last.error : ''}`
      }
      // 同步版本：本机这份配置上次同步到的云端版本（一个 git 标签，git tag -l 能直接查到）。记录属于某个仓库的某个分支，
      // 换过之后就不再适用——只有对得上当前同步目标才显示。版本时间（本机当前版本）、最新版本时间（远端最新提交）、刷新时间（远端查询时间）分别列出。
      const eff = (status && status.settings) || {}
      const ls = status && status.lastSync
      const syncedVersion = eff.repoUrl && ls && ls.repo === eff.repoUrl && ls.branch === status.branch ? ls : null
      const activeSync = sync && (!sync.branch || !status || sync.branch === status.branch) ? sync : null
      let versionCell = '…'
      let versionTimeCell = '…'
      let latestVersionTimeCell = '…'
      let refreshTimeCell = '…'
      if (status) {
        if (!eff.mode || !eff.repoUrl) {
          versionCell = '—'
          versionTimeCell = '—'
          latestVersionTimeCell = '—'
          refreshTimeCell = '—'
        } else {
          if (!syncedVersion) {
            versionCell = t('noSyncVersion')
            versionTimeCell = '—'
          } else {
            versionCell = syncedVersion.tagError
              ? `${String(syncedVersion.commit || '').slice(0, 7)} · ${t('syncTagFailed', { err: syncedVersion.tagError })}`
              : h('span', { key: 'tag', className: 'dmmc-mono', title: syncedVersion.commit || '' }, syncedVersion.tag || String(syncedVersion.commit || '').slice(0, 7))
            const verIso = syncedVersion.versionAt || parseTagTime(syncedVersion.tag)
            versionTimeCell = verIso ? fmtTime(verIso, '—') : '—'
          }
          const cachedRefreshAt = status.lastRefreshedAt || (status.cache && status.cache.entries && status.cache.entries.sync && status.cache.entries.sync.ok ? status.cache.entries.sync.at : null)
          const refreshAt = (activeSync && !activeSync.error && (activeSync.refreshedAt || activeSync.cachedAt)) || cachedRefreshAt || null
          refreshTimeCell = activeSync && activeSync.loading && !refreshAt ? '…' : (refreshAt ? fmtTime(refreshAt, t('never')) : t('never'))
          const latestIso = (activeSync && !activeSync.error && activeSync.remoteHeadAt) || status.remoteLatestAt || null
          if (activeSync && activeSync.loading && !latestIso) latestVersionTimeCell = '…'
          else if (activeSync && !activeSync.error && activeSync.neverPushed) latestVersionTimeCell = '—'
          else latestVersionTimeCell = latestIso ? fmtTime(latestIso, '—') : '—'
        }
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
          h('dt', null, t('syncVersion')), h('dd', { title: syncedVersion && syncedVersion.tag ? t('syncVersionHint') : undefined }, versionCell),
          h('dt', null, t('versionTime')), h('dd', { title: t('versionTimeHint') }, versionTimeCell),
          h('dt', null, t('latestVersionTime')), h('dd', { title: t('latestVersionTimeHint') }, latestVersionTimeCell),
          h('dt', null, t('refreshTime')), h('dd', { title: t('refreshTimeHint') }, refreshTimeCell),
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
      const name = sync.branch || sync.scenario || 'main'
      if (sync.neverPushed) return h(Badge, { tone: 'warn', title: sync.reason || '' }, h('span', { className: 'dmmc-dot' }), t('stNever'), ' · ', name)
      if (sync.synced) return h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('stSynced', { name }))
      const n = (sync.added || []).length + (sync.changed || []).length + (sync.removed || []).length
      const detail = t('stDiffDetail', { a: (sync.added || []).length, c: (sync.changed || []).length, r: (sync.removed || []).length })
      return h(Badge, { tone: 'warn', title: detail }, h('span', { className: 'dmmc-dot' }), t('stDiff', { n }), ' · ', name)
    }

    function SyncCard({ t, status, eff, busy, run, setNotice, refresh, onSyncChange, close }) {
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

      // 同步状态：就绪时自动检查；seq / 仓库 / 分支变化时重新检查（推送、恢复、切换后由 bump() 触发）
      useEffect(() => {
        if (!ready) { setSync(null); return }
        let alive = true
        // 已有结果时（缓存 / 手动刷新）不闪转圈：保留徽标上的状态，只在 ⟳ 上转
        setSync((cur) => (cur && !cur.error && !cur.loading ? { ...cur, refreshing: true } : { loading: true }))
        api.post('/sync/check' + (seq.force ? '?refresh=1' : ''), undefined, SYNC_TIMEOUT_MS)
          .then((r) => {
            if (!alive) return
            setSync(r)
            if (r && 'updateNotice' in r) updateNoticeBus.setNotice(r.updateNotice)
          })
          .catch((e) => {
            if (alive) setSync({ error: String(e && e.message || e) })
            // 自动检查失败要让用户看见原因（远端不可达 / 令牌失效 / 超时），而不是只藏在徽标悬停里
            setNotice({ kind: 'err', text: String(e && e.message || e) })
            // 令牌失效：宿主已作废记录，刷新状态让界面立刻切到「登录 GitHub」
            if (isAuthError(e)) void refresh()
          })
        return () => { alive = false }
      }, [ready, seq, eff.repoFullName, eff.branch, eff.repoUrl])
      useEffect(() => { if (onSyncChange) onSyncChange(sync) }, [sync])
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
          setNotice({ kind: 'ok', text: (r.noChanges ? t('pushNoChanges') : t('pushDone', { n: r.fileCount })) + versionSuffix(t, r) })
          bump()
        }
      }
      const onRestorePreview = async () => {
        const r = await run('preview', () => api.get('/sync/preview', SYNC_TIMEOUT_MS))
        if (!r) return
        if (!r.plan || r.total === 0) { setNotice({ kind: 'err', text: t('pullNoBackup', { name: eff.branch || 'main' }) }); return }
        setRestorePlan(r)
      }
      const onRestore = async () => {
        if (!confirm(t('pullConfirm', { name: eff.branch || 'main' }))) return
        const r = await run('pull', () => api.post('/sync/pull', undefined, SYNC_TIMEOUT_MS))
        if (r && r.ok) {
          setRestorePlan(null)
          setNotice({ kind: 'ok', text: t('pulled', { name: eff.branch || 'main', n: r.written.length, snap: r.safetySnapshot || '-', outcome: outcomeText(t, r.hmr) }) + versionSuffix(t, r) })
          bump()
        }
      }
      /**
       * 智能合并：宿主把本机 / 云端两个版本拷进合并工作区、创建一个无工作区的创造模式会话并把路径发进去；
       * 这里只负责发起和跳转——接下来的合并（apply 提交 → 询问 → sync 同步）都在那个会话里完成。
       * 宿主判定无需合并（只有一侧改过）时返回 409 + 原因，run 会把它原样显示在提示条上。
       */
      const onMerge = async () => {
        const branch = eff.branch || 'main'
        if (typeof confirm === 'function' && !confirm(t('mergeConfirm', { name: branch }))) return
        const title = mergeSessionTitle(t, branch)
        const r = await run('merge', () => api.post('/merge/begin', { title }, SYNC_TIMEOUT_MS).catch((e) => {
          // 宿主是升级前加载的旧代码时没有这个接口（404）：说清楚怎么办，而不是一句「not found」
          if (e && e.status === 404) throw new Error(t('mergeNeedsRestart'))
          throw e
        }))
        if (!r || !r.sessionId) return
        const opened = await openMergeSession(r.sessionId)
        setNotice({ kind: opened ? 'ok' : 'err', text: opened ? t('mergeStarted') : t('mergeOpenFailed', { id: r.sessionId }) })
        if (opened && typeof close === 'function') close()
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
      // 智能合并：两侧都有改动才有意义——已一致 / 云端还没配置 / 宿主不支持时禁用，悬停说明原因
      const mergeBlock = status && status.merge && status.merge.supported === false ? t('mergeUnsupported', { reason: status.merge.reason || '' })
        : sync && !sync.loading && !sync.error ? (sync.synced ? t('mergeSynced') : sync.neverPushed ? t('mergeNever') : '') : ''
      const mergeBtn = h(Btn, {
        key: 'merge', busy: busy === 'merge', onClick: onMerge, title: mergeBlock || t('mergeTitle'),
        disabled: !!busy || !ready || !sync || sync.loading || !!sync.error || !!mergeBlock,
      }, t('mergeNow'))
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
          h('strong', null, t('restorePreview', { name: restorePlan.branch || restorePlan.scenario || 'main' })),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, { primary: true, busy: busy === 'pull', disabled: !!busy, onClick: onRestore }, t('confirmPull')),
          h(Btn, { disabled: !!busy, onClick: () => setRestorePlan(null) }, t('gateCancel'))),
        h(PlanList, { t, plan: restorePlan.plan }))

      // 配置区：第一行是模式选择，其后是当前模式的配置
      const modeRow = h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 }, title: t('syncDesc') }, t('syncMode')),
        modeSeg)
      // 收起 = 隐藏而非卸载：配置区里的仓库 / 分支列表只在挂载时读取一次（宿主缓存），
      // 若收起时卸载、展开时重新挂载，就会再次读取并闪一下加载态——看起来像「点一下就刷新」
      const config = h('div', { className: 'dmmc-cfg', hidden: !open || undefined },
        modeRow,
        // key = 托管方：切换 GitHub / Gitee 时整个托管方配置区重新挂载——仓库 / 分支列表、已输入的凭据、登录中间态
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
          pushBtn, pullBtn, mergeBtn, recheckBtn,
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
     * 刷新（与仓库 / 分支同款的行式布局）：下拉选手动 / 自动刷新；自动时跟一个「N 分钟刷新」输入框，
     * 框内尾部的 ⊗ 恢复默认 30 分钟；右侧为「更新提醒」复选框（默认不勾选）。改动即保存。
     */
    function RefreshPolicy({ t, eff, busy, run, setNotice }) {
      // hooks: 0 mins
      const [mins, setMins] = useState(String(eff.refreshIntervalMin || DEFAULT_REFRESH_MIN))
      useEffect(() => { setMins(String(eff.refreshIntervalMin || DEFAULT_REFRESH_MIN)) }, [eff.refreshIntervalMin])
      const auto = eff.autoRefresh !== false
      const notify = eff.notifyRemoteUpdate === true
      const saved = eff.refreshIntervalMin || DEFAULT_REFRESH_MIN
      const n = parseInt(mins, 10)
      const valid = /^\d+$/.test(mins.trim()) && n >= 5 && n <= 1440
      const save = async (patch) => {
        const r = await run('save-refresh', () => api.put('/settings', patch))
        if (r && r.ok) setNotice({ kind: 'ok', text: t('saved') })
        else if (r && r.nothing) setNotice({ kind: 'err', text: t('settingNeedsRestart') })
        return r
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
          auto && h('span', { className: 'dmmc-desc' }, t('refreshEveryMinutes')),
          h('label', { className: 'dmmc-check dmmc-check-inline', title: t('notifyRemoteUpdateHint') },
            h('input', {
              type: 'checkbox', checked: notify, disabled: !!busy,
              onChange: async (e) => {
                const next = e.target.checked
                const r = await save({ notifyRemoteUpdate: next })
                if (r && r.ok) updateNoticeBus.setEnabled(next)
              },
            }),
            h('span', null, t('notifyRemoteUpdate')))))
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

    // ── 托管方配置区（GitHub / Gitee 同一套流程）：登录 → 仓库 → 分支 → 刷新配置 → 退出 ──────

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
        stepBadge(3, t('stepBranch'), ''))
      // 退出登录作用于整个托管方同步（删除令牌并断开仓库 / 分支配置），所以放在配置区最底部，而不是账号行里
      const logoutRow = gh.authorized && h('div', { className: 'dmmc-row', style: { borderTop: '1px solid var(--dsw-alias-border-l1)', paddingTop: 10 } },
        h('div', { className: 'dmmc-spacer' }),
        h(Btn, { danger: true, busy: busy === 'logout', disabled: !!busy, onClick: () => { if (confirm(t('logoutConfirm', { provider: label }))) run('logout', () => api.post('/oauth/logout?provider=' + provider)) } }, t('logout')))
      return h('div', { className: 'dmmc-col' },
        steps,
        h(OAuthLogin, { t, status, provider, busy, run, setNotice, refresh }),
        gh.authorized && h(RepoRow, { t, status, eff, provider, busy, run, setNotice, refresh, bump, seq }),
        gh.authorized && configured && h(BranchSection, { t, status, eff, busy, run, setNotice, refresh, bump, seq }),
        // 刷新配置作用于这份同步（缓存 / 后台刷新），放在仓库 / 分支之后、退出登录之前
        configured && h(RefreshPolicy, { t, eff, busy, run, setNotice }),
        logoutRow)
    }

    /**
     * 账号行：只放登录状态本身。GitHub 走 Device Flow（输入一次性代码）；Gitee 走授权码 + 本机回环回调
     * （浏览器打开授权页，Gitee 回调到 127.0.0.1:53198，宿主换令牌）。退出登录在 OAuthConfig 底部。
     * 应用凭据：GitHub 平时不需要碰（内置 Client ID 即可）；Gitee 必须填 Client Secret（换令牌 / 续期都要），
     * 所以缺配置时一直显示（跟随当前状态，而非挂载时的初值），配置后收起为一个小开关。
     */
    const CONNECT_TOKEN_APPLY_EMAIL = 'dsh_mm_config@163.com'
    const CONNECT_SERVER_REPO_URL = 'https://github.com/mm-bupt/dsh-mm-config-connect-server'
    const CONNECT_SERVER_REPO_NAME = 'mm-bupt/dsh-mm-config-connect-server'
    const CHEVRON_DOWN_ICON = h('svg', { viewBox: '0 0 12 12', width: 11, height: 11, 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
      h('path', { d: 'M2.5 4.25L6 7.75l3.5-3.5' }))

    function OAuthLogin({ t, status, provider, busy, run, setNotice, refresh }) {
      // hooks: 0 clientId, 1 secret, 2 copied, 3 authUrl, 4 appOpen（用户手动展开应用凭据）, 5 pasted（直连模式手动完成）, 6 connectToken, 7 probe, 8 probeSeqRef
      const gh = providerStatus(status, provider)
      const flow = gh.flow || { phase: 'idle' }
      const pending = flow.phase === 'pending'
      const isGitee = provider === 'gitee'
      // Gitee 双模式：connect（中转单点登录）| direct（自建应用回环回调）；未带 authMode 的旧状态夹具按 direct 处理保持兼容
      const giteeMode = isGitee ? (gh.authMode === 'connect' ? 'connect' : 'direct') : null
      const isGiteeConnect = giteeMode === 'connect'
      const label = t('mode' + provider[0].toUpperCase() + provider.slice(1))
      const q = '?provider=' + provider
      const [clientId, setClientId] = useState('')
      const [secret, setSecret] = useState('')
      const [copied, setCopied] = useState(false)
      const [authUrl, setAuthUrl] = useState('')
      const needApp = isGitee
        ? (isGiteeConnect ? !gh.connectTokenConfigured : (!gh.appConfigured || !gh.secretConfigured))
        : !gh.appConfigured
      // 面板是否显示由「当前缺不缺配置」决定：缺凭据时常开，配置完成后默认折叠为「应用凭据 ▾」按钮，可手动下拉/上缩。
      const [appOpen, setAppOpen] = useState(false)
      const showApp = needApp || appOpen
      const [pasted, setPasted] = useState('')
      const [connectToken, setConnectToken] = useState('')
      const [probe, setProbe] = useState(null) // null | { state: 'probing'|'ok'|'err', error: string|null }
      const probeSeqRef = useRef(0)

      // 首次进入或重新探测时先转圈（绝不立即报「应用服务器不可连」），等待宿主满 6 秒超时仍不可连后才显示错误
      const wantProbe = isGitee && isGiteeConnect && (!gh.authorized || showApp)
      const probeState = probe
        ? probe.state
        : (gh.connectReachable === true ? 'ok' : (wantProbe ? 'probing' : 'idle'))
      const probeError = (probe && probe.error) || t('connectUnreachable')
      const connectReady = gh.connectConfigured !== false
      const serverProbing = isGitee && isGiteeConnect && probeState === 'probing'
      const serverUnreachable = isGitee && isGiteeConnect && (!connectReady || probeState === 'err')

      const runProbe = async (force = false) => {
        const seq = ++probeSeqRef.current
        setProbe({ state: 'probing', error: null })
        try {
          const r = await api.get('/oauth/gitee/connect/probe' + (force ? '?refresh=1' : ''))
          if (probeSeqRef.current !== seq) return
          setProbe(r && r.reachable ? { state: 'ok', error: null } : { state: 'err', error: (r && r.error) || t('connectUnreachable') })
        } catch {
          if (probeSeqRef.current !== seq) return
          setProbe({ state: 'err', error: t('connectUnreachable') })
        }
      }

      // 授权进行中：轮询宿主状态（GitHub 由宿主向 GitHub 轮询设备码；Gitee 中转由宿主轮询中转服务、直连由宿主等回环回调）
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
      // Gitee 中转模式：未登录或凭据面板展开时自动探测应用服务器连通性（不在界面暴露固定 IP；6 秒超时后才判不可连）
      useEffect(() => {
        if (!wantProbe) return
        void runProbe(false)
        return () => { probeSeqRef.current += 1 }
      }, [wantProbe])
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

      const giteeModeRow = isGitee && h('div', { className: 'dmmc-row' },
        h('label', null, t('giteeAuthMode')),
        h(Segmented, {
          value: giteeMode,
          disabled: !!busy,
          options: [['connect', t('giteeModeConnect')], ['direct', t('giteeModeDirect')]],
          onChange: async (v) => {
            if (v === giteeMode) return
            setAuthUrl(''); setPasted('')
            await run('gitee-auth-mode', () => api.put('/settings', { giteeAuthMode: v }))
          },
        }))

      const connectPanel = isGitee && isGiteeConnect && h('div', { className: 'dmmc-sub' },
        giteeModeRow,
        h('div', { className: 'dmmc-row' },
          h('label', null, t('connectServer')),
          serverProbing && h('span', { className: 'dmmc-busy' }, h(Spinner), t('connectProbing')),
          probeState === 'ok' && h(Badge, { tone: 'ok' }, h('span', { className: 'dmmc-dot' }), t('connectReachable')),
          serverUnreachable && h(Badge, { tone: 'err' }, h('span', { className: 'dmmc-dot' }), t('connectUnreachable')),
          h('div', { className: 'dmmc-spacer' }),
          h(Btn, { busy: serverProbing, disabled: !!busy || serverProbing, onClick: () => runProbe(true) }, t('connectReprobe')),
          h(Btn, {
            busy: busy === 'test-connect',
            disabled: !!busy || serverProbing || serverUnreachable || !(connectToken.trim() || gh.connectTokenConfigured),
            onClick: async () => {
              const r = await run('test-connect', () => api.post('/oauth/gitee/connect/test', {
                ...(connectToken.trim() ? { token: connectToken.trim() } : {}),
              }))
              if (r && r.ok) {
                setProbe({ state: 'ok', error: null })
                setNotice({
                  kind: r.giteeConfigured ? 'ok' : 'warn',
                  text: r.giteeConfigured
                    ? t('connectTestOk', { name: r.tokenName || r.tokenId || '-' })
                    : t('connectTestNotReady', { name: r.tokenName || r.tokenId || '-' }),
                })
              }
            },
          }, t('testConnect'))),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('giteeConnectToken')),
          h('input', {
            className: 'dmmc-input', type: 'password', value: connectToken,
            placeholder: gh.connectTokenConfigured ? t('connectTokenConfigured') : t('connectTokenEmpty'),
            onChange: (e) => setConnectToken(e.target.value),
          }),
          h(Btn, {
            busy: busy === 'save-connect-token', disabled: !!busy || !connectToken.trim(),
            onClick: async () => {
              const r = await run('save-connect-token', () => api.put('/oauth/gitee/connect-token', { token: connectToken.trim() }))
              if (r && r.ok) { setConnectToken(''); setNotice({ kind: 'ok', text: t('connectTokenSaved') }) }
            },
          }, t('saveConnectToken')),
          gh.connectTokenConfigured && h(Btn, {
            danger: true, busy: busy === 'clear-connect-token', disabled: !!busy,
            onClick: async () => {
              const r = await run('clear-connect-token', () => api.post('/oauth/gitee/connect-token/clear'))
              if (r && r.ok) setNotice({ kind: 'ok', text: t('connectTokenCleared') })
            },
          }, t('clearConnectToken'))),
        (() => {
          const [noticeBefore, noticeAfter = ''] = t('connectNotice', { repo: '\0' }).split('\0')
          const [mailBefore, mailAfter = ''] = t('connectTokenApplyHint', { email: '\0' }).split('\0')
          return h(Note, { tone: 'warn' },
            h('div', { className: 'dmmc-col', style: { gap: 6 } },
              h('div', null,
                noticeBefore,
                h('a', { href: CONNECT_SERVER_REPO_URL, target: '_blank', rel: 'noopener noreferrer' }, CONNECT_SERVER_REPO_NAME),
                noticeAfter),
              h('div', { className: 'dmmc-row' },
                h('span', null, mailBefore, h('a', { href: `mailto:${CONNECT_TOKEN_APPLY_EMAIL}` }, CONNECT_TOKEN_APPLY_EMAIL), mailAfter),
                h('div', { className: 'dmmc-spacer' }),
                h(Btn, {
                  onClick: async () => {
                    if (await copyText(CONNECT_TOKEN_APPLY_EMAIL)) setNotice({ kind: 'ok', text: t('emailCopied', { email: CONNECT_TOKEN_APPLY_EMAIL }) })
                  },
                }, t('copyEmail')))))
        })())

      const directPanel = (!isGitee || !isGiteeConnect) && h('div', { className: 'dmmc-sub' },
        giteeModeRow,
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

      const appPanel = showApp && (isGiteeConnect ? connectPanel : directPanel)

      // 配置齐全时才给开关（缺配置时面板常开，没有可切换的状态）；带下拉/上缩箭头指示展开与收起
      const appToggle = isGitee && !needApp && h(Btn, {
        onClick: () => setAppOpen(!appOpen),
        'aria-expanded': appOpen,
        title: appOpen ? t('hideAppCredentials') : t('showAppCredentials'),
      }, t('appCredentials'), h('span', { className: 'dmmc-chevron-ud' + (appOpen ? ' dmmc-chevron-up' : '') }, CHEVRON_DOWN_ICON))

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
      } else if (pending && isGitee && isGiteeConnect) {
        const waitRow = h('div', { className: 'dmmc-row' },
          h('span', { className: 'dmmc-busy' }, h(Spinner), t('loggingIn')),
          h('div', { className: 'dmmc-spacer' }),
          authUrl && h(Btn, { onClick: () => window.open(authUrl, '_blank') }, t('openGitee')),
          h(Btn, { danger: true, disabled: !!busy, onClick: () => { setAuthUrl(''); run('oauth-cancel', () => api.post('/oauth/cancel' + q)) } }, t('cancelLogin')))
        body = h('div', { className: 'dmmc-col' },
          h(Note, { tone: 'ok' }, t('connectPendingHint')),
          waitRow)
      } else if (pending && isGitee) {
        // 直连回环模式：回调地址 127.0.0.1:53198 指向的是浏览器所在的电脑；经反向代理 / 隧道访问 dsh 时提供手动粘贴兜底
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
        const canBegin = isGitee
          ? (isGiteeConnect ? (connectReady && !!gh.connectTokenConfigured && !serverProbing && !serverUnreachable) : (!!gh.appConfigured && !!gh.secretConfigured))
          : !!gh.appConfigured
        body = h('div', { className: 'dmmc-col' },
          h('p', { className: 'dmmc-desc' }, t(isGitee ? 'oauthScopeNoteGitee' : 'oauthScopeNote')),
          !isGitee && !gh.appConfigured && h(Note, { tone: 'error' }, t('appMissing')),
          isGitee && !isGiteeConnect && !gh.appConfigured && h(Note, { tone: 'error' }, t('appMissingGitee')),
          isGitee && !isGiteeConnect && gh.appConfigured && !gh.secretConfigured && h(Note, { tone: 'error' }, t('secretMissing')),
          serverProbing && !showApp && h('span', { className: 'dmmc-busy' }, h(Spinner), t('connectProbing')),
          serverUnreachable && h(Note, { tone: 'error' },
            h('div', { className: 'dmmc-row' },
              h('span', null, probeError),
              h('div', { className: 'dmmc-spacer' }),
              h(Btn, { busy: serverProbing, disabled: !!busy || serverProbing, onClick: () => runProbe(true) }, t('connectReprobe')))),
          isGitee && isGiteeConnect && !serverUnreachable && !gh.connectTokenConfigured && h(Note, { tone: 'error' }, t('connectTokenMissing')),
          flow.phase === 'error' && h(Note, { tone: 'error' }, flow.error),
          h('div', { className: 'dmmc-row' },
            h(Btn, {
              primary: true, busy: busy === 'oauth-begin', disabled: !!busy || !canBegin,
              // GitHub：先在点击的同步栈里打开设备码页（地址固定），再向宿主申请设备码——放到 await 之后会被浏览器当弹窗拦截。
              // Gitee：授权页地址含本次会话，必须等宿主返回；先在同一同步栈里开一个空白页，拿到地址后再导航，同样绕开弹窗拦截。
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

      const loadingEl = repos === null && h('span', { className: 'dmmc-desc', style: { flex: 'none' } }, h(Spinner, { key: 's' }), ' ', t('loadingRepos'))
      const loadError = repos && repos.error ? h(Note, { tone: 'error' }, t('repoLoadFailed', { err: repos.error })) : null

      const showCreate = !!(createTarget && !isConfigured && !listOpen)
      const visPrivate = picked ? picked.private : (isConfigured ? eff.repoPrivate : null)
      const visBadge = !showCreate && visPrivate !== null && h(Badge, { tone: visPrivate ? 'ok' : 'warn', title: (picked && picked.desc) || undefined }, visPrivate ? t('privateBadge') : t('publicBadge'))
      const descEl = !showCreate && picked && picked.desc ? h('span', { className: 'dmmc-desc dmmc-repo-desc', title: picked.desc }, picked.desc) : null
      const useBtn = !showCreate && picked && h(Btn, {
        primary: true, busy: busy === 'repo-select', disabled: !!busy || isConfigured, title: isConfigured ? t('repoInUse', { name: eff.repoFullName }) : undefined,
        onClick: async () => { const r = await selectRepo(picked.fullName, picked.private); if (r && r.ok) void load() },
      }, t('useRepo'))

      // 新建面板只在列表收起时显示：输入过程中列表最后一项已经是「＋ 新建「X」」，点它或失焦后即出现面板
      const createPanel = showCreate && h('div', { className: 'dmmc-sub' },
        h(Note, { tone: 'warn' }, t('repoMissingHint', { name: createFullName || defaultFullName })),
        h('label', { className: 'dmmc-check' }, h('input', { type: 'checkbox', checked: isPrivate, onChange: (e) => setIsPrivate(e.target.checked) }), h('span', null, t('createPrivate'))),
        !isPrivate && h(Note, { tone: 'error' }, t('createPublicWarn')),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, danger: !isPrivate, busy: busy === 'repo-create', disabled: !!busy || !createTarget.name || !createTarget.owner, onClick: onCreate }, t('createRepoBtn')),
          h('span', { className: 'dmmc-desc' }, t('repoHint', { name: defaultName }))))

      const mainRow = h('div', { className: 'dmmc-row dmmc-combo-row' }, combo, visBadge, descEl, loadingEl, useBtn)
      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 } }, t('repo')),
        loadError || createPanel
          ? h('div', { className: 'dmmc-col', style: { flex: 1, minWidth: 0 } }, mainRow, loadError, createPanel)
          : h('div', { style: { flex: 1, minWidth: 0 } }, mainRow))
    }

    /** 未同步闸门：同步（推送）或放弃后才能继续。 */
    function GatePanel({ t, sync, branchName, busy, onSync, onDiscard, onCancel }) {
      const n = sync.added.length + sync.changed.length + sync.removed.length
      const detail = sync.neverPushed
        ? t('unsyncedNever', { name: branchName })
        : t('unsyncedChanges', { name: branchName, n, a: sync.added.length, c: sync.changed.length, r: sync.removed.length })
      return h('div', { className: 'dmmc-gate' },
        h('div', { className: 'dmmc-gate-title' }, t('unsyncedTitle')),
        h('div', null, detail),
        h('div', { className: 'dmmc-row' },
          h(Btn, { primary: true, busy: busy === 'push', disabled: !!busy, onClick: onSync }, t('gateSync')),
          h('span', { className: 'dmmc-desc' }, t('gateSyncHint', { name: branchName }))),
        h('div', { className: 'dmmc-row' },
          h(Btn, { danger: true, disabled: !!busy, onClick: onDiscard }, t('gateDiscard')),
          h('span', { className: 'dmmc-desc' }, t('gateDiscardHint'))),
        h('div', { className: 'dmmc-row' }, h(Btn, { disabled: !!busy, onClick: onCancel }, t('gateCancel'))))
    }

    /** 客户端侧的分支名合法性检查（与 src/branch.js validateBranchName 同规则，用于判定输入是否可作为新建目标）。 */
    function isValidBranchName(raw) {
      const n = String(raw || '').trim()
      if (!n || n.length > 100) return false
      if (n.startsWith('/') || n.endsWith('/') || n.includes('//')) return false
      if (n.includes('..') || n.includes('@{')) return false
      if (/^[0-9]+$/.test(n)) return false
      return n.split('/').every((seg) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(seg) && !/\.lock$/i.test(seg))
    }

    /**
     * 分支行：与仓库行同款的可输入筛选组合框，单行显示。
     * 输入即按分支名过滤已有分支（不区分大小写）；精确命中已有分支时聚焦即见全列表、当前项高亮；
     * 列表最后一项恒为「＋ 新建」：输入合法且不存在的分支名时直接以它为新建目标（收起下拉后展开新建面板），
     * 否则为「＋ 新建其它分支…」（清空输入等待输入新分支名）。选择已有非当前分支后点「使用该分支」走切换预览与未同步闸门。
     */
    function BranchSection({ t, status, eff, busy, run, setNotice, refresh, bump, seq }) {
      const current = eff.branch || 'main'
      // hooks: 0 list, 1 pick, 2 listOpen, 3 preview, 4 discard, 5 gate, 6 pendingAction, 7 from, 8 inputRef
      const [list, setList] = useState(null)        // null=加载中；{error}=失败；数组=已加载
      const [pick, setPick] = useState(current)     // 输入框文字：当前分支，或用户筛选/输入的分支名
      const [listOpen, setListOpen] = useState(false)
      const [preview, setPreview] = useState(null)
      const [discard, setDiscard] = useState(false)
      const [gate, setGate] = useState(null)         // { sync }
      const [pendingAction, setPendingAction] = useState(null) // { kind, target, run }
      const [from, setFrom] = useState(current)
      const inputRef = useRef(null)

      const closeAll = () => { setPreview(null); setGate(null); setPendingAction(null); setDiscard(false) }

      // force=false 读宿主缓存（打开页面不再现算）；force=true（标题行 ⟳）强制刷新
      const load = async (force = false) => {
        setList((cur) => (Array.isArray(cur) ? cur : null))
        try {
          const r = await api.post('/branch/list' + (force ? '?refresh=1' : ''), undefined, SYNC_TIMEOUT_MS)
          setList(r.branches || [])
          setFrom((f) => f || current)
        } catch (e) { setList({ error: String(e && e.message || e) }) }
      }
      // 仓库 / 分支变化、以及推送/恢复/切换后（seq）重新读取（这些操作已让宿主缓存失效）；标题行 ⟳（seq.force）同时强制刷新本列表
      useEffect(() => { void load(!!(seq && seq.force)) }, [eff.repoFullName, eff.branch, seq])
      // 外部切换仓库或分支成功后，输入框与默认来源同步到当前分支
      useEffect(() => { setPick(current); setFrom(current); closeAll() }, [eff.repoFullName, current])

      /** 执行动作并拦截 409 UNSYNCED → 弹闸门。 */
      const gated = async (kind, target, action) => {
        const r = await run('branch', async () => {
          try { return { ok: true, result: await action(false) } }
          catch (e) {
            if (e && e.code === 'UNSYNCED') return { gated: true, sync: e.sync }
            throw e
          }
        })
        if (!r) return null
        if (r.gated) { setPendingAction({ kind, target, run: action }); setGate({ sync: r.sync }); return null }
        return r.result
      }

      /** 切换：先预览（含同步状态）；未同步则闸门，否则进入确认面板。 */
      const switchAction = (name) => async (disc) => {
        const p = await api.post('/branch/preview', { branch: name }, SYNC_TIMEOUT_MS)
        setPreview(p)
        setDiscard(disc)
        setGate(!p.unsynced.synced && !disc ? { sync: p.unsynced } : null)
        return p
      }
      const startSwitch = async (name) => {
        setPreview(null)
        await gated('switch', name, switchAction(name))
      }

      const onGateSync = async () => {
        const p = await run('push', () => api.post('/sync/push', undefined, SYNC_TIMEOUT_MS))
        if (!p) return
        setNotice({ kind: 'ok', text: (p.noChanges ? t('pushNoChanges') : t('pushDone', { n: p.fileCount })) + versionSuffix(t, p) })
        bump()
        setGate(null)
        const pending = pendingAction
        setPendingAction(null)
        if (pending) await gated(pending.kind, pending.target, pending.run)
      }

      const onGateDiscard = async () => {
        if (!confirm(t('gateDiscardConfirm'))) return
        setGate(null)
        const pending = pendingAction
        setPendingAction(null)
        if (!pending) return
        if (pending.kind === 'switch') {
          await gated('switch', pending.target, async () => { const p = await switchAction(pending.target)(true); setDiscard(true); setGate(null); return p })
          return
        }
        const r = await run('branch', async () => {
          try { return await pending.run(true) } catch (e) { if (e && e.code === 'UNSYNCED') { setGate({ sync: e.sync }); setPendingAction(pending); return null } throw e }
        })
        if (r && r.ok) onCreated(r)
      }

      const onCreated = (r) => {
        setNotice({ kind: 'ok', text: t('branchCreated', { b: r.branch, pushed: r.pushed ? t('branchPushed') : t('branchPending') }) })
        setPick(r.branch)
        closeAll()
        bump()
      }

      const confirmSwitch = async () => {
        if (!preview) return
        const name = preview.branch
        const r = await run('branch-switch', async () => {
          try {
            return await api.post('/branch/switch', { branch: name, discardLocal: discard }, SYNC_TIMEOUT_MS)
          } catch (e) {
            if (e && e.code === 'UNSYNCED') {
              setGate({ sync: e.sync })
              setPendingAction({ kind: 'switch', target: name, run: switchAction(name) })
              return null
            }
            throw e
          }
        })
        if (!r) return
        const applied = r.applied
          ? t('switchedApplied', { n: r.applied.written.length, snap: r.applied.safetySnapshot || '-', outcome: r.applied.hmr && r.applied.hmr.state !== 'none' ? '，' + outcomeText(t, r.applied.hmr) : '' })
          : t('switchedKept')
        setNotice({ kind: 'ok', text: t('switched', { b: r.branch, applied }) })
        setPick(r.branch)
        closeAll()
        bump()
      }

      const create = async (name) => {
        const target = String(name || '').trim()
        if (!target) return
        const r = await gated('create', target, async (disc) => api.post('/branch/create', { name: target, from: validFrom, discardLocal: disc }, SYNC_TIMEOUT_MS))
        if (r && r.ok) onCreated(r)
      }

      // ── 筛选与组合框选项 ──
      const branchList = Array.isArray(list) ? list : []
      const byName = new Map(branchList.map((b) => [b.name, b]))
      const text = pick.trim()
      const picked = byName.get(text)
      const isCurrent = text === current
      // 精确命中已有分支（如初始显示的当前分支）时不过滤：聚焦即见全列表、当前项高亮；输入新内容才按它筛选
      const query = picked ? '' : text.toLowerCase()
      const matches = query ? branchList.filter((b) => b.name.toLowerCase().includes(query)) : branchList
      const shown = matches.slice(0, REPO_LIST_MAX)
      const createTarget = text && !picked && !isCurrent && isValidBranchName(text) ? text : ''

      const choose = (name) => { setPick(name); setListOpen(false); closeAll() }
      const keepFocus = (e) => e.preventDefault()
      const items = shown.map((b) => h('div', {
        key: b.name, role: 'option', 'aria-selected': b.name === text,
        className: 'dmmc-li' + (b.name === text ? ' dmmc-li-current' : ''),
        onMouseDown: keepFocus, onClick: () => choose(b.name),
      },
        h('span', { className: 'dmmc-mono', style: { flex: 1 } }, b.name),
        b.current && h(Badge, { tone: 'ok' }, t('currentBadge')),
        !b.hasRemote && h(Badge, { tone: 'warn' }, t('noRemote'))))
      if (matches.length > REPO_LIST_MAX) {
        items.push(h('div', { key: '__more', className: 'dmmc-li dmmc-li-btn dmmc-desc' }, t('repoMoreItems', { n: matches.length - REPO_LIST_MAX })))
      }
      // 最后一项恒为「＋ 新建」
      items.push(createTarget
        ? h('div', { key: '__new', role: 'option', className: 'dmmc-li dmmc-li-btn', onMouseDown: keepFocus, onClick: () => setListOpen(false) },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, `＋ ${t('createAs', { name: createTarget })}`))
        : h('div', { key: '__new-other', role: 'option', className: 'dmmc-li dmmc-li-btn', onMouseDown: keepFocus,
            onClick: () => { setPick(''); setListOpen(true); closeAll(); if (inputRef.current && inputRef.current.focus) inputRef.current.focus() } },
            h('span', { className: 'dmmc-mono', style: { flex: 1 } }, `＋ ${t('branchNewOther')}`)))

      const combo = h('div', { className: 'dmmc-combo' },
        h('input', {
          ref: inputRef, className: 'dmmc-input', type: 'text', value: pick, disabled: !!busy, placeholder: t('branchFilterPlaceholder'),
          role: 'combobox', 'aria-expanded': listOpen, 'aria-autocomplete': 'list', autoComplete: 'off', spellCheck: false,
          onChange: (e) => { setPick(e.target.value); setListOpen(true); closeAll() },
          onFocus: (e) => { setListOpen(true); if (e.target && e.target.select) e.target.select() },
          onBlur: () => { setTimeout(() => setListOpen(false), 120) },
          onKeyDown: (e) => {
            if (e.key === 'Escape') { setListOpen(false); e.target.blur() }
            else if (e.key === 'ArrowDown') { setListOpen(true); e.preventDefault() }
            else if (e.key === 'Enter') {
              if (picked || createTarget) { setListOpen(false); e.preventDefault() }
              else if (matches.length === 1) { choose(matches[0].name); e.preventDefault() }
            }
          },
        }),
        listOpen && h('div', { className: 'dmmc-list dmmc-combo-list', role: 'listbox' }, items))

      const loadingEl = list === null && h('span', { className: 'dmmc-desc', style: { flex: 'none' } }, h(Spinner, { key: 's' }), ' ', t('busyBranches'))
      const loadError = list && list.error ? h(Note, { tone: 'error' }, t('branchListFailed', { err: list.error })) : null

      const showCreate = !!(createTarget && Array.isArray(list) && !listOpen && !gate && !preview)
      const remoteBadge = !showCreate && picked && !picked.hasRemote && h(Badge, { tone: 'warn' }, t('noRemote'))
      const useBtn = !showCreate && picked && h(Btn, {
        primary: true, busy: busy === 'branch-switch' || busy === 'branch', disabled: !!busy || isCurrent,
        title: isCurrent ? t('branchCurrent', { name: current }) : undefined,
        onClick: () => startSwitch(picked.name),
      }, t('useBranch'))

      const fromItems = branchList.length ? branchList : [{ name: current }]
      const validFrom = fromItems.some((b) => b.name === from) ? from : fromItems[0].name
      const createPanel = showCreate && h('div', { className: 'dmmc-sub' },
        h(Note, { tone: 'warn' }, t('branchMissingHint', { name: createTarget })),
        h('div', { className: 'dmmc-row' },
          h('label', null, t('inheritFrom')),
          h('select', { className: 'dmmc-select', value: validFrom, onChange: (e) => setFrom(e.target.value) },
            fromItems.map((b) => h('option', { key: b.name, value: b.name }, b.name === current ? `${b.name}（${t('currentBadge')}）` : b.name))),
          h(Btn, { primary: true, busy: busy === 'branch-create', disabled: !!busy, onClick: () => create(createTarget) }, t('createBranchBtn')),
          h('span', { className: 'dmmc-desc' }, t('branchInheritHint'))))

      let previewPanel = null
      if (!gate && preview) {
        const previewBody = !preview.hasBackup
          ? h(Note, null, t('targetNoBackup'))
          : h('div', { className: 'dmmc-col' }, h('p', { className: 'dmmc-desc' }, t('applyFromBranch', { b: preview.branch })), h(PlanList, { t, plan: preview.plan }))
        previewPanel = h('div', { className: 'dmmc-sub' },
          h('div', { className: 'dmmc-row' },
            h('strong', null, t('switchPreview', { b: preview.branch })),
            h('div', { className: 'dmmc-spacer' }),
            h(Btn, { primary: true, danger: discard, busy: busy === 'branch-switch', disabled: !!busy, onClick: confirmSwitch }, t('confirmSwitch')),
            h(Btn, { disabled: !!busy, onClick: closeAll }, t('gateCancel'))),
          discard && h(Note, { tone: 'warn' }, t('gateDiscard')),
          previewBody)
      }

      const mainRow = h('div', { className: 'dmmc-row dmmc-combo-row' }, combo, remoteBadge, loadingEl, useBtn)
      const hasBelow = !!(loadError || createPanel || gate || previewPanel)
      return h('div', { className: 'dmmc-row' },
        h('span', { className: 'dmmc-desc', style: { minWidth: 48 }, title: t('branchDesc') }, t('branch')),
        hasBelow
          ? h('div', { className: 'dmmc-col', style: { flex: 1, minWidth: 0 } },
              mainRow, loadError, createPanel,
              gate && h(GatePanel, { t, sync: gate.sync, branchName: current, busy, onSync: onGateSync, onDiscard: onGateDiscard, onCancel: closeAll }),
              previewPanel)
          : h('div', { style: { flex: 1, minWidth: 0 } }, mainRow))
    }

    // ── 回写预览清单 ───────────────────────────────────────────────────────────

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

    // ── 全局更新提醒浮层（挂载在 shell.overlay，独立于设置页）────────────────────

    const OVERLAY_STYLE = `
     .dmmc-toast { position: fixed; right: 20px; bottom: 20px; z-index: 60; pointer-events: auto; width: 340px; max-width: calc(100vw - 40px); background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); border: 1px solid var(--dsw-alias-border-l2); border-left: 3px solid var(--dsw-alias-brand-primary); border-radius: 10px; padding: 12px 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22); display: flex; flex-direction: column; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-primary); line-height: 1.5; }
     .dmmc-toast-head { display: flex; align-items: center; gap: 8px; }
     .dmmc-toast-title { font-weight: 600; font-size: 13px; }
     .dmmc-toast-body { color: var(--dsw-alias-label-secondary); }
     .dmmc-toast-actions { display: flex; justify-content: flex-end; gap: 8px; }
     .dmmc-toast-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 3px 10px; font-size: 12px; cursor: pointer; line-height: 20px; }
     .dmmc-toast-btn:hover { border-color: var(--dsw-alias-brand-primary); }
     .dmmc-toast-badge { display: inline-flex; align-items: center; border-radius: 999px; padding: 0 7px; font-size: 11px; line-height: 18px; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    `

    function UpdateNoticeOverlay({ t }) {
      // hooks: 0 state ({ notice, enabled })
      const [state, setState] = useState(() => ({ notice: updateNoticeBus.notice, enabled: updateNoticeBus.enabled }))
      useEffect(() => updateNoticeBus.subscribe(setState), [])
      useEffect(() => {
        let alive = true
        api.get('/status')
          .then((s) => { if (alive) updateNoticeBus.sync(!!(s && s.settings && s.settings.notifyRemoteUpdate), s && s.updateNotice) })
          .catch(() => { /* 启动期接口暂不可用时静默忽略 */ })
        return () => { alive = false }
      }, [])
      useEffect(() => {
        if (!state.enabled || typeof EventSource !== 'function') return
        let es
        try { es = new EventSource(API + '/events') } catch { return }
        const onNotice = (e) => {
          try {
            const msg = JSON.parse(e.data)
            updateNoticeBus.setNotice(msg && msg.notice ? msg.notice : null)
          } catch { /* ignore */ }
        }
        es.addEventListener('update-notice', onNotice)
        return () => { es.removeEventListener('update-notice', onNotice); es.close() }
      }, [state.enabled])

      const n = state.enabled ? state.notice : null
      if (!n) return null
      const dismiss = () => {
        updateNoticeBus.setNotice(null)
        void api.post('/update-notice/dismiss', { repo: n.repo, branch: n.branch, commit: n.commit }).catch(() => {})
      }
      return h('div', { className: 'dmmc-toast', role: 'status', 'aria-live': 'polite', 'data-window-drag-exclude': '' },
        h('style', null, OVERLAY_STYLE),
        h('div', { className: 'dmmc-toast-head' },
          h('span', { className: 'dmmc-toast-title' }, t('remoteUpdateTitle')),
          h('span', { className: 'dmmc-toast-badge' }, n.branch)),
        h('div', { className: 'dmmc-toast-body' }, t('remoteUpdateBody', { branch: n.branch, commit: String(n.commit || '').slice(0, 7), n: n.total || 0 })),
        h('div', { className: 'dmmc-toast-actions' },
          h('button', { type: 'button', className: 'dmmc-toast-btn', onClick: dismiss }, t('dismiss'))))
    }

    // ── 注册 ───────────────────────────────────────────────────────────────────

    module.exports = {
      inject: ['slots'],
      // 仅供离线渲染测试使用（test/client-render.test.mjs）；运行时由 apply 注册槽位
      __components: { outcomeText, SettingsPage, Overview, SyncCard, DeviceTransferCard, UrlSync, GithubConfig, GithubLogin, RepoRow, GatePanel, BranchSection, PlanList, SyncBadge, RefreshPolicy, UpdateNoticeOverlay },
      __updateNoticeBus: updateNoticeBus,
      /** 测试用：替换「跳转到合并会话」的实现（运行时由 apply 接上宿主服务）。 */
      __setOpenSessionImpl: (impl) => { openSessionImpl = typeof impl === 'function' ? impl : async () => false },
      apply(ctx) {
        let t = (key, vars) => {
          let out = ZH[key] ?? key
          if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
          return out
        }
        try {
          const locale = ctx.locale || (typeof ctx.get === 'function' ? ctx.get('locale') : null)
          if (locale && typeof locale.register === 'function') {
            const disposeZh = locale.register(NS, 'zh', ZH)
            const disposeEn = locale.register(NS, 'en', EN)
            const prevTGlobal = tGlobal
            const bound = typeof locale.bind === 'function' ? locale.bind(NS) : null
            if (bound) {
              t = (key, vars) => {
                let out = bound(key) || key
                if (vars) for (const [k, v] of Object.entries(vars)) out = out.split('{' + k + '}').join(String(v))
                return out
              }
              tGlobal = t
            }
            ctx.effect(() => () => {
              if (typeof disposeZh === 'function') disposeZh()
              if (typeof disposeEn === 'function') disposeEn()
              tGlobal = prevTGlobal
            }, 'dsh-mm-config: locale')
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
            }, function DshMmConfigSettingsSection(props) {
              return h(SettingsPage, { t, close: props && props.close })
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
            }, function DshMmConfigSettingsIcon(props) {
              const sz = (props && props.size) || 16
              return h('svg', { viewBox: '0 0 36 36', width: sz, height: sz, 'aria-hidden': true },
                h('path', { fill: 'currentColor', d: 'M10.2 22.4h13.6a4.6 4.6 0 0 0 .9-9.1 7.2 7.2 0 0 0-13.9-2.1 5.2 5.2 0 0 0-.6 11.2z', opacity: 0.9 }),
                h('circle', { cx: 24.5, cy: 24.5, r: 4.6, fill: 'none', stroke: 'currentColor', strokeWidth: 2.2 }))
            }))
          } catch { /* 图标槽位缺席不影响主页面 */ }
        }, 'dsh-mm-config: settings icon')
        // 全局浮层提醒：开启「更新提醒」且后台 / 手动刷新检测到远端有新提交时，在任意页面弹出提醒
        ctx.effect(() => {
          try {
            return ctx.slots.inject('shell.overlay', () => ctx.slots.register({
              name: 'shell.overlay',
              id: 'dsh-mm-config.update-notice',
              order: 96,
              label: () => t('title'),
              inject: () => ({}),
            }, function DshMmConfigUpdateOverlay() {
              return h(UpdateNoticeOverlay, { t })
            }))
          } catch { /* 浮层槽位缺席不影响主页面 */ }
        }, 'dsh-mm-config: update overlay')

        // 智能合并创建的会话：接上宿主的 uiWorkspace 服务来跳转（可选服务：拿不到就不跳，会话仍在侧栏「未分组」里）
        openSessionImpl = async (sessionId) => {
          const get = (name) => (typeof ctx.get === 'function' ? ctx.get(name) : null)
          const ui = get('uiWorkspace')
          if (!ui || typeof ui.openSession !== 'function') return false
          const sessions = get('sessions')
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          for (let attempt = 0; attempt < 6; attempt++) {
            try {
              ui.openSession(sessionId)
              return true
            } catch (e) {
              if (!/unknown session/i.test(String(e && e.message || e))) throw e
            }
            // 会话刚创建：客户端列表可能还没收到它的加入通知（通知与 HTTP 响应谁先到没有保证）——
            // 先拉一次会话列表，之后每隔一会儿重试，等通知落地
            if (attempt === 0 && sessions) {
              const refresh = typeof sessions.refresh === 'function' ? sessions.refresh
                : typeof sessions.refreshList === 'function' ? sessions.refreshList : null
              if (refresh) await refresh.call(sessions).catch(() => {})
            } else {
              await sleep(200)
            }
          }
          return false
        }
      },
    }

    return module.exports
  }
})
