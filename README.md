# dsh-mm-config

DeepSeek Harness（dsh）配置管理插件：配置**备份导出 / 导入**、本地快照、**云同步**（Git）。

入口：**设置 → 配置管理**。

## 功能

### 备份与导出

- **立即快照**：把配置类文件打成 zip 存到本机 `~/.dsh/dsh-mm-config/snapshots/`（滚动保留 30 份，可配置）
- **导出备份**：同样内容直接下载为 zip（`dsh-mm-config-backup-<时间戳>.zip`）
- 快照可**恢复 / 下载 / 删除**；恢复前自动拍一份 `pre-restore-*` 安全快照

### 备份导入

- 选择本插件导出的 zip → **预览**文件清单与逐文件影响（新增 / 覆盖 / 相同，敏感文件⚠提示）→ 确认导入
- 导入前自动拍 `pre-import-*` 安全快照
- 路径安全校验（拒绝绝对路径、`..` 穿越），逐文件 sha1 校验

### 云同步（GitHub / Gitee，推荐）

设置页「云同步」卡片：**标题行**放同步方式（不启用 / GitHub / Gitee / Git 仓库 URL）、实时同步状态徽标（已同步 · 场景名 / N 处未同步 / 尚未同步）和操作按钮（推送 / 恢复 / 重新检查）；下方「配置」区默认**收起**，点击展开后按「登录 → 仓库 → 场景」排列，可随时修改。任何执行中的操作都会在标题行下方显示转圈与「正在执行：…」。首次登录成功且尚未选仓库时，配置区自动展开并显示步骤引导。

1. **登录 GitHub**（Device Flow）：点「登录 GitHub」→ 浏览器打开 GitHub 授权页 → 输入插件显示的一次性代码 → 完成。
   基于插件内置的、已申请的 OAuth App（Client ID 在 `src/github-app.js`），**不需要 Client Secret、不需要回调地址**。
   令牌只存宿主凭据库，永不进设置 / 备份 / 仓库。
   **令牌自动续期**：GitHub 的访问令牌默认 8 小时过期（2027-01-05 起新注册的 OAuth App 只签发会过期的令牌）。
   登录时一并申请 `offline_access` 并保存刷新令牌；到期前自动续期，REST 返回 401 或 git 认证失败时也会续期一次并重试，
   账号旁显示「⟳ 令牌自动续期」徽标。续期经宿主 `credentials.modifyRecord` 在跨进程锁内完成（刷新令牌一次性，
   多个 dsh 进程同时发现过期也只续一次）。只有刷新令牌被撤销或 6 个月未使用时，才会提示重新登录。
2. **仓库（输入筛选）**：在输入框里输入即按 `owner/repo` 过滤你的仓库（不区分大小写；精确命中已有仓库时不过滤，聚焦即见全列表并高亮当前项）。列表最后一项恒为「＋ 新建」：输入的名字（`owner/repo`，或只打名字建在自己名下）在账号下不存在时直接以它新建——默认 `dsh-mm-config-repo` 不存在时输入框里就是它，一进页面即可一键创建（**默认私有**；改为公开会给出「信息泄露」强提醒并二次确认）。选择已有的公开仓库同样会提醒并要求显式确认；开启了「包含凭据库」时公开仓库一律拒绝。
3. **应用场景**：场景对应仓库分支——默认场景 `main` ↔ `main`，其它场景 ↔ `release/<场景名>`。

**Gitee 与 GitHub 同一套流程**（登录 → 选仓库 → 场景分支 → 推送 / 恢复），差别只在登录方式：

- Gitee 不支持 Device Flow，走**授权码 + 本机回环回调**：点「登录 Gitee」→ 浏览器打开 Gitee 授权页 → Gitee 回调到 `http://127.0.0.1:53198/oauth/callback/gitee`（**须在 Gitee 应用的「回调地址」里登记为完全一致的值**；浏览器需与 dsh 在同一台机器）→ 插件用 code 换令牌。
- **浏览器不在 dsh 所在的机器上时（经反向代理 / 端口转发用 web 版）**：回调地址里的 `127.0.0.1:53198` 指向的是浏览器那台电脑，Gitee 的回调到不了 dsh，授权后会落在一个「无法访问」的页面上——这是正常的。按等待态里的提示，把**那个页面地址栏里的完整地址**（或其中的 code）粘贴回设置页，点「完成登录」或回车：插件在宿主里走同一条 state 校验 / 换令牌路径。授权码只能用一次，请尽快粘贴；过期了就点「打开 Gitee 授权页」重新授权，再粘贴新的回调地址。
- 换令牌与续期都**必须带 Client Secret**：Client ID 内置（可用环境变量 `DSH_MMC_GITEE_CLIENT_ID` 或设置覆盖），**Client Secret 在设置页「应用凭据」里填一次**，只存宿主凭据库（`dsh-mm-config/gitee-secret`），永不进设置 / 备份 / 仓库。
- Gitee 的 access_token 有效期 1 天，插件用 refresh_token 自动续期（与 GitHub 共用同一套令牌管理：到期前续、401 续期重试、续不了作废）。
- 应用后台需勾选 `user_info`、`projects` 两个权限；git 走 HTTPS，用户名 `oauth2`。
   - 场景列表末尾是「＋ 新建场景」按钮，点击展开表单：场景名 + 继承自（默认当前场景）+ 创建
   - 新建场景默认**继承当前场景的配置**（以所选场景分支为起点创建新分支并推送，本地配置不变）
   - 切换场景 = 切到该分支并把分支里的配置回写本地（写前自动拍 `pre-switch-*` 安全快照）
   - **切换闸门**：若当前本地配置相对当前场景有未同步的更改（或从未同步过），必须先「立即同步（推送到当前场景）」或「放弃本地更改」才允许切换

同步语义（**没有「云端实例」概念**）：

- 场景分支的 `config/` 目录就是这份配置本身：`config/settings.yaml`、`config/profiles/...`、`config/skills/...` + `config/manifest.json`
- **推送**（本机 → 云端）：全量镜像本机备份范围内的文件到 `config/`（删除不再存在的文件），commit + push；内容相同则不产生提交
- **恢复**（云端 → 本机）：把当前场景分支的 `config/` 回写本地（写前自动安全快照；profile 组合文件经 HMR 热生效，其它文件重启生效）
- **多设备**：多台设备选择同一个场景，推送/恢复即共享同一份配置；别处推送后本机会显示「N 处未同步」，点「恢复」拉取
- **同步状态 / 场景 / 仓库列表走宿主缓存**：这些要走 git 与 GitHub API，打开设置页不再现算——直接显示上次结果，后台默认**每 30 分钟自动刷新**。配置区（退出登录上方）的「刷新配置」下拉选手动 / 自动刷新：自动时可在输入框改间隔（5–1440 分钟，框内 ⊗ 恢复默认 30）；手动则只用标题行唯一的那个 ⟳ 手动刷新——点它**一次刷新全部三项**（悬停可见上次刷新时间）。改动即保存。推送 / 恢复 / 切换 / 选仓库 / 改备份范围后自动作废并重算。后台刷新失败时保留旧结果并明确提示「显示的是更早的结果」
- 旧版按设备分目录的 `backup/<实例>/` 布局会在下一次推送时自动清理

### 云同步（普通 Git 仓库 URL）

自建 / 未知托管方的通用接入：填 https 仓库地址 + 访问令牌（token 只写不回读，存宿主凭据库）与分支；因无法校验私有性，保存前需显式勾选风险确认。此模式没有场景概念，分支自由填写。

token 不进 git 命令行参数、不落 `.git/config`，经 `GIT_ASKPASS` 环境变量注入；Windows 下对 git 子进程注入 `MSYS_NO_PATHCONV=1`（仅此子进程）。
由本插件托管令牌时还会给 git 追加 `-c credential.helper=` 清空 helper 列表：git 取凭据时 credential helper（osxkeychain / manager / store）优先于 `GIT_ASKPASS`，否则宿主凭据库里之前存下的旧令牌会被优先用上、续期形同虚设；清空后令牌也不会被写进用户的凭据库。

### 备份范围（可在设置页调整）

默认包含：

- `settings.yaml`
- `profiles/*/cordis.yml`、`cordis.patch.yml`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`（插件清单与配置，可据 lockfile 重装）
- `skills/**`（若存在）

默认排除：`.credentials.yaml`（凭据库，**开启「包含凭据库」才备份，请谨慎**）、本插件与 dsh-mm-sync 的数据目录、系统垃圾文件。会话、附件、缓存、node_modules 等大目录本就不在范围内。另可用 glob 追加包含/排除规则。

## 机密存放

GitHub / Gitee token（含刷新令牌）、Gitee Client Secret、git token 全部存进宿主凭据服务（`~/.dsh/.credentials.yaml`），**永不进入**设置、备份包与 git 仓库。OAuth App 的 Client ID 不是机密（Device Flow 无 secret），默认用内置值；需要自建/测试时可用环境变量 `DSH_MMC_GITHUB_CLIENT_ID` 或宿主插件配置里的 `githubClientId` 覆盖（设置页只有在完全没配 Client ID 时才显示填写入口，平时不展示 OAuth 应用设置）。

## 安装

```bash
# 本地源码目录安装
dsh plugin --profile desktop add file:E:\2-Project\1-github\dsh-mm-config
```

装完重启 dsh（或在插件管理里启用），打开 **设置 → 配置管理**。

## 开发

```bash
npm install            # 安装 @deepseek-ai/schemastery（设置 schema）
npm run check          # 语法检查（src + client）+ 文案键一致性
npm test               # 离线测试（含 Device Flow / 令牌续期 mock、组件渲染、场景流端到端）
npm run build:client   # 改了 client/index.js 必须重建 client/bundle.js
```

## 注意

- **「N 处未同步」是上次刷新时的比对结果**：宿主自己也会改写配置文件（例如模型页补写 `input` 能力、插件启停写入 `disabled` 标记），所以昨天推送过、今天显示未同步通常是真实的——点开悬停明细能看到是哪些文件，推送一次即可；想看此刻的最新差异就点标题行的 ⟳。
- **远端连不上时几秒内明确报错，并尽量绕开按 IP / 按时间窗的流量干扰**：git 同步直连 `github.com`，与仓库列表用的 `api.github.com` **不是同一地址**——API 能通不代表 git 能通（国内网络对 github.com 常按 IP 丢包、按时间窗卡死，DNS 轮转出的地址有的通有的不通，有的 TCP 能连但数据不通）。插件在每次同步前把解析出的全部地址逐个试（最多 3 个）：先 TCP 再对该地址发一次真实 HTTP(S) 请求（收到响应才算通），探通的那个用 `http.curloptResolve` 固定给随后的 git 命令；全都不通才报「无法连接 github.com:443 … 请为 git 配置代理」（失败只缓存 10 秒）。git 传输阶段再卡死（连续 20 秒低于 1 KB/s 即中止）、连接失败或 45 秒内未完成（libcurl 连接阶段没有超时，黑洞时只能靠这个上限）时，自动换地址**重试一次**；这些失败一律明确报错，不再被当成「分支不存在 / 尚未同步」吞掉。让 git 走代理：`git config --global http.proxy http://127.0.0.1:<端口>`（插件的 git 子进程沿用全局 git 配置；检测到 git 走代理时插件会跳过直连预检与固定地址，连通性交给代理）。
- **升级到 0.3.2 后请重新登录一次 GitHub**：0.3.1 及之前只保存访问令牌、丢弃了刷新令牌，并假设令牌不过期——而内置 OAuth App 签发的访问令牌 8 小时就过期，于是「昨天能用、今天 `GitHub HTTP 401: Bad credentials`」。旧令牌没有刷新令牌无从续期，插件检测到 401 后会作废它并提示重新登录；重新登录后即进入自动续期，不再需要反复登录。
- **升级到 0.3.1 前若用过旧版登录**：旧版把凭据写成了非法键（`dsh-mm-config:token:github` / `dsh-mm-config:app:*` / `dsh-mm-config:git`），会让 dsh 启动失败并报 `credential key ... must be "<scope>/<id>"`。请打开 `~/.dsh/.credentials.yaml`，删掉 `records:` 下这些键后重启 dsh，再重新登录一次。新版使用规范键 `dsh-mm-config/github-token`、`dsh-mm-config/git-token`，并在写入前校验。
- **恢复 / 导入 / 切换场景 / 拉取**回写的 **profile 组合文件**（`profiles/<p>/cordis.yml`、`cordis.patch.yml`、`package.json`、`~/.dsh/cordis.patch.yml`）**不用重启**：`cordis.patch.yml` 本身就在宿主 HMR 的监视列表里，其余几个插件会在写完后显式调一次 `hmr.reconcileProfile()`；**预览清单里就按文件标好**「热生效 / 需重启」并给一行汇总（切换场景、从云端恢复、恢复快照、导入都一样），切换完成后的提示再按实际结果说明——「已通过 HMR 热生效，无需重启」/「组合已热生效，其它文件重启后生效」/「N 个已加载模块需重启」/「需重启（原因）」/「HMR 未启用」。其它文件（`settings.yaml` 等）仍**重启 dsh 后生效**
- 内置 OAuth App 需在 GitHub → Settings → Developer settings → OAuth Apps 中勾选 **Enable Device Flow**，否则登录时会提示「尚未启用 Device Flow」
- 场景功能仅用于 GitHub 模式；普通 Git 仓库 URL 模式保留自由填写的分支