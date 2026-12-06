/**
 * dsh-mm-config — 极简 ZIP 读写（无第三方依赖）。
 *
 * 只实现本插件需要的子集：
 *  - 写：method 8（deflate，经 zlib.deflateRawSync），UTF-8 文件名（GP bit 11），
 *    无 data descriptor（尺寸/CRC 预先已知），无 zip64。
 *  - 读：从 EOCD 定位中央目录，逐条解压；拒绝 zip64 / 加密 / 多卷 / 未知方法。
 *  - 防御上限：条目数、解压后总字节数（防 zip bomb）。
 */

'use strict'

const zlib = require('node:zlib')

const MAX_ENTRIES = 50000
const MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024
const MAX_ENTRY_UNCOMPRESSED = 128 * 1024 * 1024
const U32_MAX = 0xffffffff

// ── CRC32 ──────────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// ── DOS 日期时间 ───────────────────────────────────────────────────────────

function dosDateTime(date) {
  const d = date instanceof Date ? date : new Date()
  const time = ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | ((d.getSeconds() >> 1) & 0x1f)
  const day = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | (((d.getMonth() + 1) & 0xf) << 5) | (d.getDate() & 0x1f)
  return { time, day }
}

function fromDosDateTime(time, day) {
  const year = ((day >> 9) & 0x7f) + 1980
  const month = ((day >> 5) & 0xf) - 1
  const date = day & 0x1f
  const hours = (time >> 11) & 0x1f
  const minutes = (time >> 5) & 0x3f
  const seconds = (time & 0x1f) * 2
  return new Date(year, month, date, hours, minutes, seconds)
}

// ── 写 ─────────────────────────────────────────────────────────────────────

/**
 * @param {Array<{name: string, data: Buffer, mtime?: Date}>} entries
 * @returns {Buffer}
 */
function writeZip(entries) {
  if (!Array.isArray(entries)) throw new Error('writeZip: entries must be an array')
  if (entries.length > MAX_ENTRIES) throw new Error(`writeZip: too many entries (${entries.length})`)
  const chunks = []
  const central = []
  let offset = 0
  for (const entry of entries) {
    const name = String(entry.name || '')
    if (!name || name.includes('\\')) throw new Error(`writeZip: bad entry name: ${JSON.stringify(name)}`)
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data || '')
    const crc = crc32(data)
    let method = 8
    let payload = zlib.deflateRawSync(data, { level: 6 })
    if (payload.length >= data.length) { method = 0; payload = data } // 压不动就直存
    if (data.length > U32_MAX || payload.length > U32_MAX) throw new Error('writeZip: zip64 not supported')
    const { time, day } = dosDateTime(entry.mtime)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)          // version needed
    local.writeUInt16LE(0x0800, 6)      // UTF-8 names
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(day, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(payload.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)          // extra len
    chunks.push(local, nameBuf, payload)

    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)             // version made by
    cd.writeUInt16LE(20, 6)             // version needed
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(method, 10)
    cd.writeUInt16LE(time, 12)
    cd.writeUInt16LE(day, 14)
    cd.writeUInt32LE(crc, 16)
    cd.writeUInt32LE(payload.length, 20)
    cd.writeUInt32LE(data.length, 24)
    cd.writeUInt16LE(nameBuf.length, 28)
    // extra/comment/disk/int-attr/ext-attr 全 0
    cd.writeUInt32LE(offset, 42)        // local header offset
    central.push(Buffer.concat([cd, nameBuf]))

    offset += 30 + nameBuf.length + payload.length
  }
  const cdBuf = Buffer.concat(central)
  if (offset > U32_MAX || cdBuf.length > U32_MAX) throw new Error('writeZip: zip64 not supported')
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...chunks, cdBuf, eocd])
}

// ── 读 ─────────────────────────────────────────────────────────────────────

/**
 * @param {Buffer} buf
 * @returns {Array<{name: string, data: Buffer, mtime: Date}>}
 */
function readZip(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf || [])
  if (buf.length < 22) throw new Error('不是有效的 ZIP 文件（过小）')
  // 从尾部扫 EOCD（允许最长 64KiB 注释）
  let eocdAt = -1
  const scanFrom = Math.max(0, buf.length - 22 - 65536)
  for (let i = buf.length - 22; i >= scanFrom; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocdAt = i; break }
  }
  if (eocdAt === -1) throw new Error('不是有效的 ZIP 文件（缺少目录结尾记录）')
  const diskNo = buf.readUInt16LE(eocdAt + 4)
  const cdDisk = buf.readUInt16LE(eocdAt + 6)
  if (diskNo !== 0 || cdDisk !== 0) throw new Error('不支持多卷 ZIP')
  const total = buf.readUInt16LE(eocdAt + 10)
  const cdSize = buf.readUInt32LE(eocdAt + 12)
  const cdOffset = buf.readUInt32LE(eocdAt + 16)
  if (total === 0xffff || cdSize === U32_MAX || cdOffset === U32_MAX) throw new Error('不支持 ZIP64')
  if (total > MAX_ENTRIES) throw new Error(`ZIP 条目过多（${total}）`)
  if (cdOffset + cdSize > buf.length) throw new Error('ZIP 中央目录越界（文件可能损坏）')

  const out = []
  let p = cdOffset
  let totalUsize = 0
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 中央目录损坏')
    const flags = buf.readUInt16LE(p + 8)
    const method = buf.readUInt16LE(p + 10)
    const time = buf.readUInt16LE(p + 12)
    const day = buf.readUInt16LE(p + 14)
    const crc = buf.readUInt32LE(p + 16)
    const csize = buf.readUInt32LE(p + 20)
    const usize = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const localOffset = buf.readUInt32LE(p + 42)
    if (flags & 0x1) throw new Error('不支持加密的 ZIP 条目')
    if (method !== 0 && method !== 8) throw new Error(`不支持的压缩方法（${method}）`)
    if (usize > MAX_ENTRY_UNCOMPRESSED) throw new Error(`ZIP 条目过大（${usize} 字节）`)
    totalUsize += usize
    if (totalUsize > MAX_TOTAL_UNCOMPRESSED) throw new Error('ZIP 解压后总大小超限')
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8')

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('ZIP 本地头损坏')
    const lNameLen = buf.readUInt16LE(localOffset + 26)
    const lExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataAt = localOffset + 30 + lNameLen + lExtraLen
    if (dataAt + csize > buf.length) throw new Error('ZIP 数据越界（文件可能损坏）')
    const packed = buf.slice(dataAt, dataAt + csize)
    const data = method === 0 ? Buffer.from(packed) : zlib.inflateRawSync(packed, { maxOutputLength: MAX_ENTRY_UNCOMPRESSED })
    if (data.length !== usize) throw new Error(`条目 ${name} 解压大小不符`)
    if ((crc32(data) >>> 0) !== (crc >>> 0)) throw new Error(`条目 ${name} CRC 校验失败`)

    out.push({ name, data, mtime: fromDosDateTime(time, day) })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

module.exports = { writeZip, readZip, crc32, MAX_ENTRIES, MAX_TOTAL_UNCOMPRESSED, MAX_ENTRY_UNCOMPRESSED }
