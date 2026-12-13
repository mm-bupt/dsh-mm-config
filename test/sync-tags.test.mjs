/**
 * 同步版本标签 + 历史导出（git 层机制）：
 *   标签命名（分支 slug / UTC 时间戳）→ 远端标签列举（带注解标签取 peeled 提交）→ 祖先判定 →
 *   把某个提交的子目录树导出到仓库外的目录（临时索引，不碰镜像工作区）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'

const require = createRequire(import.meta.url)
const G = require('../src/git.js')

const GIT_ID = ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false']
const git = (args, cwd) => execFileSync('git', [...GIT_ID, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim()

function put(root, rel, content) {
  const abs = join(root, ...rel.split('/'))
  mkdirSync(join(abs, '..'), { recursive: true })
  writeFileSync(abs, content)
}

test('标签命名：分支 slug、命名空间与 UTC 时间戳', () => {
  assert.equal(G.tagSlugOf('main'), 'main')
  assert.equal(G.tagSlugOf('release/work'), 'release-work')
  assert.equal(G.tagSlugOf('feature/a b~c'), 'feature-a-b-c')
  assert.equal(G.tagSlugOf('.hidden'), 'hidden')
  assert.equal(G.tagSlugOf(''), 'branch')
  assert.equal(G.tagNamespace('release/work'), 'dsh-mm-config/release-work')
  assert.equal(G.newTagName('main', new Date(Date.UTC(2026, 11, 11, 14, 39, 20))), 'dsh-mm-config/main/v20261211-143920')
  // 合法 ref：不含空格 / ~ ^ : ? * [ \ ，不以 . 开头，不含 ..
  for (const b of ['main', 'release/work', 'a b', 'x.lock', '../../etc', '日本語']) {
    const name = G.newTagName(b)
    assert.ok(!/[\s~^:?*[\\\]]/.test(name) && !name.includes('..') && !name.split('/').some((s) => s.startsWith('.')), `非法 ref 名：${name}`)
  }
})

test('标签与历史导出：创建 / 推送 / 远端列举 / 祖先判定 / 导出某提交的子目录', async (t) => {
  const bare = mkdtempSync(join(tmpdir(), 'dmmc-tags-remote-'))
  const wt = mkdtempSync(join(tmpdir(), 'dmmc-tags-wt-'))
  const out = mkdtempSync(join(tmpdir(), 'dmmc-tags-out-'))
  t.after(() => { for (const d of [bare, wt, out]) rmSync(d, { recursive: true, force: true }) })
  git(['init', '--bare', '-b', 'main'], bare)
  const url = 'file://' + join(bare, '.').replace(/\\/g, '/')
  git(['clone', '-q', url, wt])

  put(wt, 'config/settings.yaml', 'theme: dark\n')
  put(wt, 'config/profiles/web/cordis.yml', 'x: 1\n')
  git(['add', '-A'], wt)
  git(['commit', '-q', '-m', 'c1'], wt)
  git(['push', '-q', '-u', 'origin', 'main'], wt)
  const c1 = git(['rev-parse', 'HEAD'], wt)

  // 远端此时没有任何标签
  assert.deepEqual(await G.remoteTags({ binary: 'git', url, branch: 'main' }), [])
  // 创建带注解标签并推送 → 远端列举给出 peeled 出来的提交
  const name = G.newTagName('main')
  await G.createTag({ binary: 'git', dir: wt, name, commit: c1, message: 'dsh-mm-config sync: main' })
  await G.pushTag({ binary: 'git', dir: wt, name })
  assert.deepEqual(await G.remoteTags({ binary: 'git', url, branch: 'main' }), [{ name, commit: c1 }])
  assert.deepEqual(await G.localTagsAt({ binary: 'git', dir: wt, branch: 'main', commit: c1 }), [name])
  // 别的分支命名空间互不可见
  assert.deepEqual(await G.remoteTags({ binary: 'git', url, branch: 'release/work' }), [])
  assert.deepEqual(await G.localTagsAt({ binary: 'git', dir: wt, branch: 'release/work', commit: c1 }), [])
  assert.match(git(['tag', '-n1', '-l', name], wt), /dsh-mm-config sync: main/, '带注解标签应带说明')

  // 第二个提交：c1 是 HEAD 的祖先；HEAD 不是 c1 的祖先
  put(wt, 'config/settings.yaml', 'theme: light\n')
  git(['add', '-A'], wt)
  git(['commit', '-q', '-m', 'c2'], wt)
  const c2 = git(['rev-parse', 'HEAD'], wt)
  assert.equal(await G.isAncestor({ binary: 'git', dir: wt, ancestor: c1, commit: c2 }), true)
  assert.equal(await G.isAncestor({ binary: 'git', dir: wt, ancestor: c2, commit: c1 }), false)
  assert.equal(await G.isAncestor({ binary: 'git', dir: wt, ancestor: 'deadbeef', commit: c2 }), false, '对象缺失 → false')
  assert.equal(await G.isAncestor({ binary: 'git', dir: wt, ancestor: '--all', commit: c2 }), false, '非哈希 → false，不拼进命令行')

  // 导出 c1 的 config/ 子树：得到 c1 当时的内容，镜像工作区不受影响，临时索引已删除
  const base = join(out, 'm-x', 'base')
  const indexFile = join(out, 'm-x', '.export.index')
  const n = await G.exportTree({ binary: 'git', dir: wt, treeIsh: `${c1}:config`, destDir: base, indexFile })
  assert.equal(n, 2)
  assert.equal(readFileSync(join(base, 'settings.yaml'), 'utf8'), 'theme: dark\n', '导出的是该提交当时的文件内容')
  assert.equal(readFileSync(join(base, 'profiles/web/cordis.yml'), 'utf8'), 'x: 1\n')
  assert.equal(existsSync(indexFile), false, '临时索引用完即删')
  assert.equal(readFileSync(join(wt, 'config/settings.yaml'), 'utf8'), 'theme: light\n', '镜像工作区不变')
  assert.equal(git(['status', '--porcelain'], wt), '', '镜像索引不变（无待提交改动）')
  // 不存在的树：抛出，临时索引也被清掉
  await assert.rejects(() => G.exportTree({ binary: 'git', dir: wt, treeIsh: `${c2}:nope`, destDir: join(out, 'm-y', 'base'), indexFile }), /git read-tree/)
  assert.equal(existsSync(join(out, 'm-y', '.export.index')), false)
})
