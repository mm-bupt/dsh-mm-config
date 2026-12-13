/**
 * dsh-mm-config — Gitee OAuth 配置常量（支持「中转服务单点登录」与「自建应用直连回环」双模式）。
 *
 *  - 中转模式（connect，默认）：连接自建的 dsh-mm-config-connect-server，由服务端统一保管
 *    client_id / client_secret 并完成单点登录 302 重定向、换令牌与续期；插件仅需携带管理员签发的
 *    Bearer Token（只存宿主凭据库），无需本机回环端口与手动粘贴回调地址。
 *  - 直连模式（direct，高级兜底）：授权码模式 + 本机回环回调 http://127.0.0.1:<LOOPBACK_PORT>/oauth/callback/gitee，
 *    Client Secret 由用户填写并存宿主凭据库。
 *  - access_token 有效期 1 天，refresh_token 可续期；续期逻辑与 GitHub 共用 oauth.js createTokenManager。
 */

'use strict'

module.exports = {
  /** 默认的 Gitee OAuth 中转服务地址（dsh-mm-config-connect-server；可用环境变量或设置项覆盖，界面不展示固定 IP） */
  CONNECT_URL: 'https://39.96.114.109',
  /** 内置中转服务自签证书的 SHA-256 指纹固定（仅用于内置地址；若远端已换正规 CA 证书则直接走标准 TLS 校验） */
  CONNECT_CERT_SHA256: 'EF:49:71:4F:0F:E5:10:F5:CC:A4:46:3E:9A:74:67:19:47:BF:F9:3B:D4:9A:7B:D1:CD:74:BD:86:BC:45:CB:14',
  /** 应用服务器探测超时（毫秒）：期间遇瞬时失败自动重试，满超时后才判不可连 */
  CONNECT_PROBE_TIMEOUT_MS: 6000,
  ENV_CONNECT_URL: 'DSH_MMC_GITEE_CONNECT_URL',
  /** 直连模式内置的 OAuth 应用 Client ID（可用环境变量或设置项覆盖） */
  CLIENT_ID: '91b11ab3afb9198ce7310d25603726db9dbf696d8f1cad884da5b72700066368',
  ENV_CLIENT_ID: 'DSH_MMC_GITEE_CLIENT_ID',
  AUTHORIZE_URL: 'https://gitee.com/oauth/authorize',
  TOKEN_URL: 'https://gitee.com/oauth/token',
  API_BASE: 'https://gitee.com/api/v5',
  /** 直连模式回环回调端口：Gitee 应用里登记的回调地址必须与 LOOPBACK_CALLBACK_URL 完全一致，所以不能随机 */
  LOOPBACK_PORT: 53198,
  LOOPBACK_PATH: '/oauth/callback/gitee',
  /** 授权范围（在 Gitee 应用后台勾选；user_info 取账号信息，projects 读写仓库） */
  SCOPE: 'user_info projects',
}
