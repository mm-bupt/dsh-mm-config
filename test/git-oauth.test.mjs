import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const G = require('../src/git.js')
const O = require('../src/oauth.js')

test('parseRepoUrl：github / gitee / generic / scp 形式', () => {
  assert.deepEqual(G.parseRepoUrl('https://github.com/foo/bar.git'), { kind: 'github', host: 'github.com', owner: 'foo', repo: 'bar' })
  assert.deepEqual(G.parseRepoUrl('https://gitee.com/foo/bar'), { kind: 'gitee', host: 'gitee.com', owner: 'foo', repo: 'bar' })
  assert.equal(G.parseRepoUrl('git@github.com:foo/bar.git').kind, 'github')
  assert.equal(G.parseRepoUrl('https://git.example.com/foo/bar.git').kind, 'generic')
  assert.equal(G.parseRepoUrl('not a url'), null)
})

test('git 用户名按托管方：github→x-access-token，其它→oauth2', () => {
  assert.equal(G.gitUsernameForUrl('https://github.com/a/b.git'), 'x-access-token')
  assert.equal(G.gitUsernameForUrl('https://gitee.com/a/b.git'), 'oauth2')
  assert.equal(G.gitUsernameForUrl('https://git.example.com/a/b.git'), 'oauth2')
})

test('httpsCloneUrl 只对已知托管方生成', () => {
  assert.equal(G.httpsCloneUrl('github', 'a/b'), 'https://github.com/a/b.git')
  assert.equal(G.httpsCloneUrl('gitee', 'a/b'), 'https://gitee.com/a/b.git')
  assert.equal(G.httpsCloneUrl('generic', 'a/b'), null)
})

test('authEnv：token 只进 env（askpass），无 token 时无 env', () => {
  const env = G.authEnvFor('tok123', 'oauth2')
  assert.equal(env.DSH_MMC_TOKEN, 'tok123')
  assert.equal(env.GIT_TERMINAL_PROMPT, '0')
  assert.ok(env.GIT_ASKPASS.endsWith('.askpass.sh'))
  assert.equal(G.authEnvFor('', 'oauth2'), undefined)
})

test('oauth：Gitee 鉴权走 query，GitHub 走 Bearer 头', () => {
  assert.match(O.apiUrl('gitee', '/user', 'tok'), /access_token=tok/)
  assert.match(O.apiUrl('github', '/user', 'tok'), /api\.github\.com\/user$/)
  assert.equal(O.PROVIDERS.github.authHeader('tok').authorization, 'Bearer tok')
  assert.deepEqual(O.PROVIDERS.gitee.authHeader('tok'), {})
})

test('oauth：仓库归一化（github / gitee 两种形态）', () => {
  const gh = O.normalizeRepo('github', { name: 'a', full_name: 'o/a', private: true, html_url: 'https://github.com/o/a', clone_url: 'https://github.com/o/a.git', updated_at: 'x', description: 'd' })
  assert.equal(gh.fullName, 'o/a')
  assert.equal(gh.private, true)
  const ge1 = O.normalizeRepo('gitee', { name: 'a', full_name: 'o/a', private: false, public: 0, html_url: 'https://gitee.com/o/a' })
  assert.equal(ge1.private, true) // public===0 即私有
  const ge2 = O.normalizeRepo('gitee', { name: 'a', full_name: 'o/a', private: false, public: 1, html_url: 'https://gitee.com/o/a' })
  assert.equal(ge2.private, false)
  assert.equal(ge2.cloneUrl, 'https://gitee.com/o/a.git')
})

test('oauth：createRepo 校验收仓库名', async () => {
  await assert.rejects(() => O.createRepo('github', 'tok', 'bad name!'), /仓库名/)
  await assert.rejects(() => O.createRepo('gitee', 'tok', ''), /仓库名/)
})

test('oauth：未知托管方报错', () => {
  assert.throws(() => O.providerOf('gitlab'), /未知/)
})
