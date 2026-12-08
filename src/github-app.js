/**
 * dsh-mm-config — 已申请的 GitHub OAuth App（Device Flow，不需要 Client Secret）。
 *
 *  - 插件内置 Client ID，用户只需「登录 GitHub」→ 在浏览器输入一次性用户码完成授权。
 *  - 可用环境变量 DSH_MMC_GITHUB_CLIENT_ID 或设置项 githubClientId 覆盖（便于自建/测试）。
 *  - Device Flow 不需要回调地址、不需要本地回环服务器，也不存在 secret 泄露面。
 */

'use strict'

module.exports = {
  /** 已申请的 OAuth App Client ID（GitHub OAuth App，Device Flow） */
  CLIENT_ID: 'Ov23liTbKbfgSy94oODm',
  /** 授权范围：repo（读写私有/公开仓库，用于推送/拉取备份与创建仓库） */
  SCOPE: 'repo',
  ENV_CLIENT_ID: 'DSH_MMC_GITHUB_CLIENT_ID',
  DEVICE_CODE_URL: 'https://github.com/login/device/code',
  TOKEN_URL: 'https://github.com/login/oauth/access_token',
  VERIFY_URL: 'https://github.com/login/device',
  API_BASE: 'https://api.github.com',
  API_VERSION: '2022-11-28',
}
