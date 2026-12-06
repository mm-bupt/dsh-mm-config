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

### 云同步（Git）

三种接入方式：

1. **普通 Git 仓库（URL）**：填 https 仓库地址 + 访问令牌（token 只写不回读，存宿主凭据库）；自建/未知托管方因无法校验仓库私有性，保存前需显式勾选风险确认
2. **GitHub**：填你自己注册的 OAuth App 的 Client ID / Client Secret（回调地址 `http://127.0.0.1:53198/oauth/callback/github`），点「登录 GitHub」完成授权，然后从**你的仓库列表**里选择一个（只允许私有仓库），或一键**新建私有仓库**
3. **Gitee**：同上，回调地址 `http://127.0.0.1:53198/oauth/callback/gitee`（Gitee 要求与应用注册的回调地址完全一致）

同步语义：

- **推送**（本机 → 云端）：备份写到仓库 `backup/<本机实例ID>/`（各机各写各的目录，互不覆盖），commit + push
- **恢复**（云端 → 本机）：列出云端实例，可预览影响，确认后回写（写前自动安全快照，重启生效）
- token 不进 git 命令行参数、不落 `.git/config`，经 `GIT_ASKPASS` 环境变量注入；Windows 下对 git 子进程注入 `MSYS_NO_PATHCONV=1`（仅此子进程）

### 备份范围（可在设置页调整）

默认包含：

- `settings.yaml`
- `profiles/*/cordis.yml`、`cordis.patch.yml`、`package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`（插件清单与配置，可据 lockfile 重装）
- `skills/**`（若存在）

默认排除：`.credentials.yaml`（凭据库，**开启「包含凭据库」才备份，请谨慎**）、本插件与 dsh-mm-sync 的数据目录、系统垃圾文件。会话、附件、缓存、node_modules 等大目录本就不在范围内。另可用 glob 追加包含/排除规则。

## 机密存放

OAuth token、OAuth 应用 secret、git token 全部存进宿主凭据服务（`~/.dsh/.credentials.yaml`），**永不进入**设置、备份包与 git 仓库。

## 安装

```bash
# 本地源码目录安装
dsh plugin --profile desktop add file:E:\2-Project\1-github\dsh-mm-config
```

装完重启 dsh（或在插件管理里启用），打开 **设置 → 配置管理**。

## 开发

```bash
npm install            # 安装 @deepseek-ai/schemastery（设置 schema）
npm run check          # 语法检查（src + client）
npm test               # 离线测试
npm run build:client   # 改了 client/index.js 必须重建 client/bundle.js
```

## 注意

- 恢复 / 导入 / 拉取回写的配置**重启 dsh 后生效**（profile 配置在启动时装配）
- OAuth 需要你自己在 [GitHub](https://github.com/settings/developers) / [Gitee](https://gitee.com/oauth/applications) 注册 OAuth 应用；插件不内置任何官方应用凭据
- Gitee 的 access_token 有效期 1 天，插件会在用前自动用 refresh_token 刷新
