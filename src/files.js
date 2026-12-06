/**
 * dsh-mm-config — 备份文件集（枚举 / 打包 / 解析 / 回写 / 快照）。
 *
 * 备份范围 = 配置类文件：
 *  - settings.yaml（宿主设置）
 *  - profiles/<name>/ 下的 cordis.yml / cordis.patch.yml / package.json /
 *    pnpm-lock.yaml / pnpm-workspace.yaml（插件清单与配置，可据 lockfile 重装）
 *  - skills/**（若存在）
 *  - .credentials.yaml（凭据库）—— 默认排除，仅当用户显式开启 includeCredentials
 *
 * 永不进入备份：本插件自己的数据目录（dsh-mm-config/，含快照与镜像仓库）、
 * dsh-mm-sync 的镜像目录、sessions / attachments / cache / node_modules 等
 * 大目录（根本不在 include 清单里，无需排除规则兜底）。
 */

'use strict'

const fsSync = require('node:fs')
const fsP = require('node:fs/promises')
const { join, resolve, sep } = require('node:path')
const { homedir } = require('node:os')
const crypto = require('node:crypto')
const { writeZip, readZip } = require('./zip.js')

const PLUGIN_ID = 'dsh-mm-config'
const MANIFEST_NAME = 'manifest.json'

const DEFAULT_INCLUDES = [
  'settings.yaml',
  'profiles/*/cordis.yml',
  'profiles/*/cordis.patch.yml',
  'profiles/*/package.json',
  'profiles/*/pnpm-lock.yaml',
  'profiles/*/pnpm-workspace.yaml',
  'skills/**',
]

/** 排除恒生效（extraIncludes 也不能捞回来）——防误打包机密/大目录。 */
const DEFAULT_EXCLUDES = [
  '.credentials.yaml',
  'dsh-mm-config/**',
  'dsh-mm-sync/**',
  '**/.DS_Store',
  '**/Thumbs.db',
  '**/desktop.ini',
]

const MAX_FILE_BYTES = 32 * 1024 * 1024
const MAX_TOTAL_BYTES = 512 * 1024 * 1024
const MAX_FILES = 20000

function dshHome() {
  return process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(homedir(), '.dsh')
}

function dataDir() { return join(dshHome(), PLUGIN_ID) }
function snapshotsDir() { return join(dataDir(), 'snapshots') }
function repoDir() { return join(dataDir(), 'repo') }

function sha1(buf) { return crypto.createHash('sha1').update(buf).digest('hex') }

// ── glob（相对路径、正斜杠）────────────────────────────────────────────────

function globToRegExp(glob) {
  const src = String(glob || '').trim().replace(/\\/g, '/').replace(/^\/+/, '')
  let re = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (c === '*') {
      if (src[i + 1] === '*') {
        // `**/` 可匹配零级目录（a/**/b 也匹配 a/b）
        if (src[i + 2] === '/') { re += '(?:.*/)?'; i += 2 } else { re += '.*'; i += 1 }
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp('^' + re + '$')
}

/** glob 的不含通配符的最长前缀目录（walk 起点）。 */
function staticPrefix(glob) {
  const segs = String(glob || '').replace(/\\/g, '/').split('/')
  const out = []
  for (const seg of segs) {
    if (/[*?]/.test(seg)) break
    out.push(seg)
  }
  // 末段若是文件（无通配）也应退回父目录由正则判定
  return out.join('/')
}

function parseLines(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('#'))
}

// ── 文件集枚举 ─────────────────────────────────────────────────────────────

/**
 * @returns {{files: Array<{path, abs, size, mtimeMs, sha1}>, skipped: Array<{path, reason}>}}
 */
function enumerateFiles(root, options = {}) {
  const includeCredentials = options.includeCredentials === true
  const includes = [
    ...DEFAULT_INCLUDES,
    ...(includeCredentials ? ['.credentials.yaml'] : []),
    ...parseLines(options.extraIncludes),
  ]
  const excludes = [
    // includeCredentials 开启时，凭据库条目从恒排除清单里拿掉（用户显式选择）
    ...DEFAULT_EXCLUDES.filter((x) => x !== '.credentials.yaml' || !includeCredentials),
    ...parseLines(options.extraExcludes),
  ]
  const includeRes = includes.map(globToRegExp)
  const excludeRes = excludes.map(globToRegExp)

  const files = []
  const skipped = []
  const seen = new Set()
  let totalBytes = 0

  const consider = (abs, rel) => {
    const path = rel.split(sep).join('/')
    if (seen.has(path)) return
    if (!includeRes.some((re) => re.test(path))) return
    if (excludeRes.some((re) => re.test(path))) return
    seen.add(path)
    let st
    try { st = fsSync.statSync(abs) } catch { return }
    if (!st.isFile()) return
    if (st.size > MAX_FILE_BYTES) { skipped.push({ path, reason: `超过单文件上限 ${MAX_FILE_BYTES / 1024 / 1024}MB` }); return }
    files.push({ path, abs, size: st.size, mtimeMs: st.mtimeMs })
    totalBytes += st.size
  }

  const walk = (dirAbs, dirRel, depth) => {
    if (depth > 8) return
    if (files.length >= MAX_FILES || totalBytes >= MAX_TOTAL_BYTES) return
    let entries
    try { entries = fsSync.readdirSync(dirAbs, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      const abs = join(dirAbs, ent.name)
      const rel = dirRel ? dirRel + '/' + ent.name : ent.name
      if (ent.isDirectory()) walk(abs, rel, depth + 1)
      else if (ent.isFile()) consider(abs, rel)
      // 符号链接不跟随（防跳出 .dsh）
    }
  }

  // 按每个 include 的静态前缀起走，避免全量扫描 .dsh
  const roots = new Set()
  for (const glob of includes) {
    const prefix = staticPrefix(glob)
    // 前缀本身可能是文件（settings.yaml）或目录（profiles、skills）
    const key = prefix
    if (roots.has(key)) continue
    roots.add(key)
    const abs = join(root, ...prefix.split('/'))
    try {
      const st = fsSync.statSync(abs)
      if (st.isDirectory()) walk(abs, prefix, 0)
      else if (st.isFile()) consider(abs, prefix)
    } catch { /* 不存在的前缀跳过 */ }
  }

  files.sort((a, b) => (a.path < b.path ? -1 : 1))
  return { files, skipped }
}

// ── 打包 / 解析 ────────────────────────────────────────────────────────────

function buildManifest(meta) {
  return {
    plugin: PLUGIN_ID,
    version: 1,
    kind: meta.kind || 'export',           // export | snapshot | repo
    instanceId: meta.instanceId || null,
    host: meta.host || null,
    createdAt: new Date().toISOString(),
    pluginVersion: meta.pluginVersion || null,
    includeCredentials: meta.includeCredentials === true,
    files: meta.files.map((f) => ({ path: f.path, size: f.size, sha1: f.sha1 })),
  }
}

/** 把文件集打成备份 zip。files 项需含 abs（从磁盘读）或 data。 */
function buildBackupZip(files, meta) {
  const entries = []
  const manifestFiles = []
  for (const f of files) {
    const data = f.data !== undefined ? f.data : fsSync.readFileSync(f.abs)
    const digest = sha1(data)
    manifestFiles.push({ path: f.path, size: data.length, sha1: digest })
    entries.push({ name: 'files/' + f.path, data, mtime: f.mtimeMs ? new Date(f.mtimeMs) : undefined })
  }
  const manifest = buildManifest({ ...meta, files: manifestFiles })
  entries.unshift({ name: MANIFEST_NAME, data: Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8') })
  return { buffer: writeZip(entries), manifest }
}

/** 相对路径安全检查：拒绝绝对路径、盘符、反斜杠、.. 段。返回规范化 posix 路径或 null。 */
function sanitizeRelPath(raw) {
  if (typeof raw !== 'string' || !raw) return null
  let p = raw.replace(/\\/g, '/')
  if (p.startsWith('/') || /^[a-zA-Z]:\//.test(p) || p.startsWith('//')) return null
  const segs = p.split('/')
  if (segs.some((s) => s === '..' || s === '' || s === '.')) {
    // 折叠 . 段、拒绝 ..
    const out = []
    for (const s of segs) {
      if (s === '..') return null
      if (s === '.' || s === '') continue
      out.push(s)
    }
    p = out.join('/')
  }
  if (!p) return null
  return p
}

/**
 * 解析备份 zip → { manifest, files: [{path, data, sha1}] }。
 * 校验：manifest 标识、路径安全、逐文件 sha1。
 */
function readBackupZip(buf) {
  const entries = readZip(buf)
  const manifestEntry = entries.find((e) => e.name === MANIFEST_NAME)
  if (!manifestEntry) throw new Error('备份包缺少 manifest.json（不是本插件的备份？）')
  let manifest
  try { manifest = JSON.parse(manifestEntry.data.toString('utf8')) } catch { throw new Error('manifest.json 损坏') }
  if (!manifest || manifest.plugin !== PLUGIN_ID) throw new Error('不是 dsh-mm-config 的备份包')

  const declared = new Map()
  for (const f of Array.isArray(manifest.files) ? manifest.files : []) {
    const p = sanitizeRelPath(f && f.path)
    if (p && typeof f.sha1 === 'string') declared.set(p, f)
  }
  const files = []
  for (const e of entries) {
    if (e.name === MANIFEST_NAME) continue
    if (!e.name.startsWith('files/')) continue
    const rel = sanitizeRelPath(e.name.slice('files/'.length))
    if (!rel) throw new Error(`备份包含非法路径：${JSON.stringify(e.name)}`)
    const digest = sha1(e.data)
    const decl = declared.get(rel)
    if (decl && decl.sha1 && decl.sha1 !== digest) throw new Error(`备份包校验失败：${rel}`)
    files.push({ path: rel, data: e.data, sha1: digest, size: e.data.length })
  }
  files.sort((a, b) => (a.path < b.path ? -1 : 1))
  return { manifest, files }
}

// ── 回写计划 / 执行 ────────────────────────────────────────────────────────

const SENSITIVE_PATTERNS = [
  { re: /^settings\.yaml$/, warn: 'settings.yaml 是本机核心设置，覆盖后需重启生效' },
  { re: /^profiles\/[^/]+\/cordis\.patch\.yml$/, warn: '插件配置（cordis.patch.yml）被覆盖后需重启生效' },
  { re: /^profiles\/[^/]+\/cordis\.yml$/, warn: 'profile 入口（cordis.yml）被覆盖后需重启生效' },
  { re: /^profiles\/[^/]+\/package\.json$/, warn: '插件清单（package.json）被覆盖后需重启并重装依赖' },
  { re: /^profiles\/[^/]+\/pnpm-lock\.yaml$/, warn: '依赖锁文件被覆盖后需重启并重装依赖' },
  { re: /^\.credentials\.yaml$/, warn: '凭据库将被覆盖——请确认来源可信' },
]

function sensitiveWarning(path) {
  for (const { re, warn } of SENSITIVE_PATTERNS) if (re.test(path)) return warn
  return null
}

/** 对比本地，生成回写计划：new / overwrite / same。 */
function planApply(root, files) {
  return files.map((f) => {
    const abs = join(root, ...f.path.split('/'))
    let action = 'new'
    try {
      const cur = fsSync.readFileSync(abs)
      action = sha1(cur) === f.sha1 ? 'same' : 'overwrite'
    } catch { /* 不存在 → new */ }
    return { path: f.path, action, size: f.size, warn: sensitiveWarning(f.path) }
  })
}

/** 执行回写。返回写入的相对路径列表（same 的不写）。 */
async function applyFiles(root, files, plan) {
  const written = []
  const skip = new Set((plan || []).filter((p) => p.action === 'same').map((p) => p.path))
  for (const f of files) {
    if (skip.has(f.path)) continue
    const abs = join(root, ...f.path.split('/'))
    // 双保险：拼出的绝对路径必须仍在 root 内
    const resolvedAbs = resolve(abs)
    if (resolvedAbs !== root && !resolvedAbs.startsWith(root + sep)) throw new Error(`路径越界：${f.path}`)
    await fsP.mkdir(join(resolvedAbs, '..'), { recursive: true })
    await fsP.writeFile(resolvedAbs, f.data, f.path === '.credentials.yaml' ? { mode: 0o600 } : undefined)
    written.push(f.path)
  }
  return written
}

// ── 本地快照 ───────────────────────────────────────────────────────────────

function sanitizeSnapshotName(name) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|一-鿿]+/g, '-')
    .replace(/^[.\-]+|[.\-]+$/g, '')   // 去掉首尾的点/横线（防 `..` 形态残留）
    .replace(/\.{2,}/g, '-')           // 折叠连续点（`..` 是父目录语义）
    .slice(0, 60)
  return cleaned || ''
}

function snapshotFileName(name) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '').replace('T', '-').slice(0, 15)
  const label = sanitizeSnapshotName(name)
  return label ? `${stamp}-${label}.zip` : `${stamp}.zip`
}

async function listSnapshots() {
  const dir = snapshotsDir()
  let names = []
  try { names = await fsP.readdir(dir) } catch { return [] }
  const out = []
  for (const name of names) {
    if (!name.endsWith('.zip')) continue
    try {
      const st = await fsP.stat(join(dir, name))
      if (!st.isFile()) continue
      out.push({ name, size: st.size, createdAt: st.mtime.toISOString() })
    } catch { /* 忽略读不到的 */ }
  }
  out.sort((a, b) => (a.name < b.name ? 1 : -1))
  return out
}

/** 滚动保留 keep 份（按文件名倒序即时间倒序），超窗真删除。 */
async function pruneSnapshots(keep) {
  const n = Math.max(1, keep | 0 || 30)
  const list = await listSnapshots()
  const removed = []
  for (const item of list.slice(n)) {
    try { await fsP.unlink(join(snapshotsDir(), item.name)); removed.push(item.name) } catch { /* 忽略 */ }
  }
  return removed
}

async function readSnapshot(name) {
  const safe = sanitizeSnapshotName(String(name || '').replace(/\.zip$/i, ''))
  if (!safe) throw new Error('快照名非法')
  const file = join(snapshotsDir(), safe + '.zip')
  const buf = await fsP.readFile(file)
  return { name: safe + '.zip', buffer: buf, ...readBackupZip(buf) }
}

async function deleteSnapshot(name) {
  const safe = sanitizeSnapshotName(String(name || '').replace(/\.zip$/i, ''))
  if (!safe) throw new Error('快照名非法')
  await fsP.unlink(join(snapshotsDir(), safe + '.zip'))
}

module.exports = {
  PLUGIN_ID,
  MANIFEST_NAME,
  DEFAULT_INCLUDES,
  DEFAULT_EXCLUDES,
  MAX_FILE_BYTES,
  dshHome,
  dataDir,
  snapshotsDir,
  repoDir,
  sha1,
  globToRegExp,
  staticPrefix,
  parseLines,
  enumerateFiles,
  buildManifest,
  buildBackupZip,
  sanitizeRelPath,
  readBackupZip,
  sensitiveWarning,
  planApply,
  applyFiles,
  sanitizeSnapshotName,
  snapshotFileName,
  listSnapshots,
  pruneSnapshots,
  readSnapshot,
  deleteSnapshot,
}
