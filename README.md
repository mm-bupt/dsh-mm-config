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

### 云同步（GitHub，推荐）

设置页「云同步」卡片：**标题行**放同步方式（不启用 / GitHub / Git 仓库 URL）、实时同步状态徽标（已同步 · 场景名 / N 处未同步 / 尚未同步）和操作按钮（推送 / 恢复 / 重新检查）；下方「配置」区默认**收起**，点击展开后按「登录 → 仓库 → 场景」排列，可随时修改。任何执行中的操作都会在标题行下方显示转圈与「正在执行：…」。首次登录成功且尚未选仓库时，配置区自动展开并显示步骤引导。

1. **登录 GitHub**（Device Flow）：点「登录 GitHub」→ 浏览器打开 GitHub 授权页 → 输入插件显示的一次性代码 → 完成。
   基于插件内置的、已申请的 OAuth App（Client ID 在 `src/github-app.js`），**不需要 Client Secret、不需要回调地址**。
   令牌只存宿主凭据库，永不进设置 / 备份 / 仓库。
2. **仓库（下拉）**：列出你的仓库（标注私有/公开）；默认 `dsh-mm-config-repo`——账号下没有它会标注「不存在，可新建」，选中即出现创建面板（**默认私有**；改为公开会给出「信息泄露」强提醒并二次确认）。也可选「＋ 新建其它仓库…」自定义名称/所有者。
   选择已有的公开仓库同样会提醒并要求显式确认；开启了「包含凭据库」时公开仓库一律拒绝。
3. **应用场景**：场景对应仓库分支——默认场景 `main` ↔ `main`，其它场景 ↔ `release/<场景名>`。
   - 场景列表末尾是「＋ 新建场景」按钮，点击展开表单：场景名 + 继承自（默认当前场景）+ 创建
   - 新建场景默认**继承当前场景的配置**（以所选场景分支为起点创建新分支并推送，本地配置不变）
   - 切换场景 = 切到该分支并把分支里的配置回写本地（写前自动拍 `pre-switch-*` 安全快照）
   - **切换闸门**：若当前本地配置相对当前场景有未同步的更改（或从未同步过），必须先「立即同步（推送到当前场景）」或「放弃本地更改」才允许切换

同步语义（**没有「云端实例」概念**）：

- 场景分支的 `config/` 目录就是这份配置本身：`config/settings.yaml`、`config/profiles/...`、`config/skills/...` + `config/manifest.json`
- **推送**（本机 → 云端）：全量镜像本机备份范围内的文件到 `config/`（删除不再存在的文件），commit + push；内容相同则不产生提交
- **恢复**（云端 → 本机）：把当前场景分支的 `config/` 回写本地（写前自动安全快照，重启生效）
- **多设备**：多台设备选择同一个场景，推送/恢复即共享同一份配置；别处推送后本机会显示「N 处未同步」，点「恢复」拉取
- **同步状态**：自动检查并显示在标题行；推送/恢复/切换后自动刷新；悬停徽标可见「新增 / 修改 / 云端多出」明细
- 旧版按设备分目录的 `backup/<实例>/` 布局会在下一次推送时自动清理

### 云同步（普通 Git 仓库 URL）

自建 / 未知托管方的通用接入：填 https 仓库地址 + 访问令牌（token 只写不回读，存宿主凭据库）与分支；因无法校验私有性，保存前需显式勾选风险确认。此模式没有场景概念，分支自由填写。

token 不进 git 命令行参数、不落 `.git/config`，经 `GIT_ASKPASS` 环境变量注入；Windows 下对 git 子进程注入 `MSYS_NO_PATHCONV=1`（仅此子进程）。

### 备份范围（可在设置页调整）

默认包含：

- `settings.yaml`
- `profiles/*/cordis.yml`、`cordis.patch.yml`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`（插件清单与配置，可据 lockfile 重装）
- `skills/**`（若存在）

默认排除：`.credentials.yaml`（凭据库，**开启「包含凭据库」才备份，请谨慎**）、本插件与 dsh-mm-sync 的数据目录、系统垃圾文件。会话、附件、缓存、node_modules 等大目录本就不在范围内。另可用 glob 追加包含/排除规则。

## 机密存放

GitHub token、git token 全部存进宿主凭据服务（`~/.dsh/.credentials.yaml`），**永不进入**设置、备份包与 git 仓库。OAuth App 的 Client ID 不是机密（Device Flow 无 secret），可用环境变量 `DSH_MMC_GITHUB_CLIENT_ID` 或设置页「高级」里的 Client ID 覆盖内置值。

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
npm test               # 离线测试（含 Device Flow mock、组件渲染、场景流端到端）
npm run build:client   # 改了 client/index.js 必须重建 client/bundle.js
```

## 注意

- **升级到 0.3.1 前若用过旧版登录**：旧版把凭据写成了非法键（`dsh-mm-config:token:github` / `dsh-mm-config:app:*` / `dsh-mm-config:git`），会让 dsh 启动失败并报 `credential key ... must be "<scope>/<id>"`。请打开 `~/.dsh/.credentials.yaml`，删掉 `records:` 下这些键后重启 dsh，再重新登录一次。新版使用规范键 `dsh-mm-config/github-token`、`dsh-mm-config/git-token`，并在写入前校验。
- 恢复 / 导入 / 切换场景 / 拉取回写的配置**重启 dsh 后生效**（profile 配置在启动时装配）
- 内置 OAuth App 需在 GitHub → Settings → Developer settings → OAuth Apps 中勾选 **Enable Device Flow**，否则登录时会提示「尚未启用 Device Flow」
- 场景功能仅用于 GitHub 模式；普通 Git 仓库 URL 模式保留自由填写的分支