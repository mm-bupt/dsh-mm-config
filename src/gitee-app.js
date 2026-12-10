/**
 * dsh-mm-config — Gitee OAuth 应用（授权码模式 + 本机回环回调）。
 *
 *  - Gitee 不支持 Device Flow：用户点「登录 Gitee」→ 浏览器打开授权页 → Gitee 回调到本机
 *    http://127.0.0.1:<LOOPBACK_PORT>/oauth/callback/gitee（须与应用注册的回调地址完全一致）→ 插件用 code 换令牌。
 *  - 换令牌与续期都必须带 client_secret：Client ID 不是机密（可内置 / 设置覆盖），Client Secret 只存宿主凭据库。
 *  - access_token 有效期 1 天，refresh_token 可续期；续期逻辑与 GitHub 共用 oauth.js createTokenManager。
 */

'use strict'

module.exports = {
  /** 内置的 OAuth 应用 Client ID（插件作者为本插件注册的 Gitee 应用；可用环境变量或设置项覆盖） */
  CLIENT_ID: '91b11ab3afb9198ce7310d25603726db9dbf696d8f1cad884da5b72700066368',
  ENV_CLIENT_ID: 'DSH_MMC_GITEE_CLIENT_ID',
  AUTHORIZE_URL: 'https://gitee.com/oauth/authorize',
  TOKEN_URL: 'https://gitee.com/oauth/token',
  API_BASE: 'https://gitee.com/api/v5',
  /** 回环回调端口：Gitee 应用里登记的回调地址必须与 LOOPBACK_CALLBACK_URL 完全一致，所以不能随机 */
  LOOPBACK_PORT: 53198,
  LOOPBACK_PATH: '/oauth/callback/gitee',
  /** 授权范围（在 Gitee 应用后台勾选；user_info 取账号信息，projects 读写仓库） */
  SCOPE: 'user_info projects',
}
