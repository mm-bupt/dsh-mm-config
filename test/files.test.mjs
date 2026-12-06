import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const F = require('../src/files.js')

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dmmc-'))
  const put = (rel, content) => {
    const abs = join(root, ...rel.split('/'))
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, content)
  }
  put('settings.yaml', 'theme: dark\n')
  put('profiles/desktop/cordis.patch.yml', '- id: x\n')
  put('profiles/desktop/package.json', '{"name":"p"}')
  put('profiles/web/cordis.yml', 'x: 1\n')
  put('profiles/desktop/node_modules/big/index.js', 'module.exports=1\n') // 不在范围
  put('sessions/s1/log.jsonl', '{}\n')                                   // 不在范围
  put('skills/foo/SKILL.md', '# foo\n')
  put('.credentials.yaml', 'secret: 1\n')
  put('dsh-mm-config/state.json', '{"x":1}\n')                           // 恒排除
  return root
}

test('默认范围：配置类文件在内，大目录/凭据/自身数据在外', () => {
  const root = fixture()
  try {
    const { files } = F.enumerateFiles(root, {})
    const paths = files.map((f) => f.path)
    assert.ok(paths.includes('settings.yaml'))
    assert.ok(paths.includes('profiles/desktop/cordis.patch.yml'))
    assert.ok(paths.includes('profiles/desktop/package.json'))
    assert.ok(paths.includes('profiles/web/cordis.yml'))
    assert.ok(paths.includes('skills/foo/SKILL.md'))
    assert.ok(!paths.some((p) => p.includes('node_modules')))
    assert.ok(!paths.some((p) => p.startsWith('sessions/')))
    assert.ok(!paths.includes('.credentials.yaml'))
    assert.ok(!paths.some((p) => p.startsWith('dsh-mm-config/')))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('includeCredentials 开启后凭据库进入范围；extra 规则生效', () => {
  const root = fixture()
  try {
    const withCred = F.enumerateFiles(root, { includeCredentials: true })
    assert.ok(withCred.files.some((f) => f.path === '.credentials.yaml'))
    const excluded = F.enumerateFiles(root, { extraExcludes: 'skills/**' })
    assert.ok(!excluded.files.some((f) => f.path.startsWith('skills/')))
    const included = F.enumerateFiles(root, { extraIncludes: 'sessions/**' })
    assert.ok(included.files.some((f) => f.path.startsWith('sessions/')))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('备份包往返：manifest + 逐文件 sha1 校验 + plan/apply', async () => {
  const root = fixture()
  const target = mkdtempSync(join(tmpdir(), 'dmmc-restore-'))
  try {
    const { files } = F.enumerateFiles(root, {})
    const { buffer, manifest } = F.buildBackupZip(files, { kind: 'export', instanceId: 'home-test1234' })
    assert.equal(manifest.plugin, 'dsh-mm-config')
    assert.equal(manifest.files.length, files.length)

    const parsed = F.readBackupZip(buffer)
    assert.equal(parsed.manifest.instanceId, 'home-test1234')
    assert.equal(parsed.files.length, files.length)

    const plan1 = F.planApply(target, parsed.files)
    assert.ok(plan1.every((p) => p.action === 'new'))
    const written = await F.applyFiles(target, parsed.files, plan1)
    assert.equal(written.length, files.length)
    assert.equal(readFileSync(join(target, 'settings.yaml'), 'utf8'), 'theme: dark\n')

    // 再来一次：全部 same，不写
    const plan2 = F.planApply(target, parsed.files)
    assert.ok(plan2.every((p) => p.action === 'same'))
    const written2 = await F.applyFiles(target, parsed.files, plan2)
    assert.equal(written2.length, 0)

    // 改一个本地文件 → overwrite，且 settings.yaml 带敏感提示
    writeFileSync(join(target, 'settings.yaml'), 'theme: light\n')
    const plan3 = F.planApply(target, parsed.files)
    const s = plan3.find((p) => p.path === 'settings.yaml')
    assert.equal(s.action, 'overwrite')
    assert.ok(s.warn)
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(target, { recursive: true, force: true })
  }
})

test('路径安全：拒绝穿越 / 绝对路径 / 盘符', () => {
  assert.equal(F.sanitizeRelPath('../evil'), null)
  assert.equal(F.sanitizeRelPath('a/../../evil'), null)
  assert.equal(F.sanitizeRelPath('/abs/path'), null)
  assert.equal(F.sanitizeRelPath('C:/evil'), null)
  assert.equal(F.sanitizeRelPath('a\\..\\evil'), null)
  assert.equal(F.sanitizeRelPath('profiles/desktop/cordis.yml'), 'profiles/desktop/cordis.yml')
  assert.equal(F.sanitizeRelPath('./a/./b.yaml'), 'a/b.yaml')
})

test('glob 匹配语义', () => {
  assert.ok(F.globToRegExp('profiles/*/cordis.yml').test('profiles/desktop/cordis.yml'))
  assert.ok(!F.globToRegExp('profiles/*/cordis.yml').test('profiles/a/b/cordis.yml'))
  assert.ok(F.globToRegExp('skills/**').test('skills/a/b/c.md'))
  assert.ok(F.globToRegExp('a/**/b').test('a/b'))
  assert.ok(F.globToRegExp('a/**/b').test('a/x/y/b'))
  assert.ok(F.globToRegExp('**/.DS_Store').test('x/y/.DS_Store'))
})

test('快照名消毒', () => {
  assert.equal(F.sanitizeSnapshotName('pre-restore'), 'pre-restore')
  assert.equal(F.sanitizeSnapshotName('../../etc'), '-etc'.replace(/^-+/, '') )
  assert.equal(F.sanitizeSnapshotName('我的快照'), '')
  assert.ok(F.snapshotFileName('x').endsWith('-x.zip'))
})
