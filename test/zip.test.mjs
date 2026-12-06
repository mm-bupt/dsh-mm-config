import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { writeZip, readZip, crc32 } = require('../src/zip.js')

test('zip 往返：多文件、UTF-8 名、二进制、空文件', () => {
  const bin = randomBytes(4096)
  const entries = [
    { name: 'manifest.json', data: Buffer.from('{"a":1}\n'), mtime: new Date('2026-01-02T03:04:06') },
    { name: 'files/settings.yaml', data: Buffer.from('键: 值\n中文内容\n') },
    { name: 'files/profiles/desktop/cordis.patch.yml', data: bin },
    { name: 'files/empty.txt', data: Buffer.alloc(0) },
  ]
  const buf = writeZip(entries)
  const out = readZip(buf)
  assert.equal(out.length, 4)
  assert.equal(out[0].name, 'manifest.json')
  assert.equal(out[1].data.toString('utf8'), '键: 值\n中文内容\n')
  assert.deepEqual(out[2].data, bin)
  assert.equal(out[3].data.length, 0)
  // deflate 与原样两种 method 都应被正确处理（随机数据压不动 → store）
})

test('zip 往返：内容可被系统工具识别（结构完整性抽查）', () => {
  const buf = writeZip([{ name: 'a/b.txt', data: Buffer.from('hello'.repeat(1000)) }])
  // EOCD
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50)
  assert.equal(buf.readUInt16LE(buf.length - 22 + 10), 1)
  const out = readZip(buf)
  assert.equal(out[0].data.toString(), 'hello'.repeat(1000))
})

test('readZip 拒绝非 zip / 损坏数据', () => {
  assert.throws(() => readZip(Buffer.from('not a zip')))
  const buf = writeZip([{ name: 'x.txt', data: Buffer.from('abc') }])
  // 破坏条目数据（'x.txt' 的本地数据起于 30 + 5 字节文件名处）→ 中央目录 CRC 应对不上
  const broken = Buffer.from(buf)
  broken[35] ^= 0xff
  assert.throws(() => readZip(broken), /CRC|损坏|不符/)
})

test('crc32 与已知值一致', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xCBF43926)
})
