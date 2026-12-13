/**
 * dsh-mm-config — 仓库分支（直接读写真实 Git 分支）。
 *
 * 纯函数模块（无 IO，便于单测）：
 *  - 默认分支为 main，不强加前缀；仓库的所有远端分支均直接展示与切换
 *  - 分支名校验遵循 git 分支命名限制（字母/数字/- _ . 与 /，每段以字母或数字开头）
 */

'use strict'

const DEFAULT_BRANCH = 'main'
const SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const MAX_BRANCH_LEN = 100

/** 分支名校验：合法返回 null，否则返回中文错误文案。 */
function validateBranchName(name) {
  const n = String(name || '').trim()
  if (!n) return '分支名不能为空'
  if (n.length > MAX_BRANCH_LEN) return `分支名不能超过 ${MAX_BRANCH_LEN} 个字符`
  if (n.startsWith('/') || n.endsWith('/') || n.includes('//')) return '分支名不能以「/」开头或结尾，也不能包含连续的「/」'
  if (n.includes('..') || n.includes('@{')) return '分支名不能包含「..」或「@{」'
  const segs = n.split('/')
  for (const seg of segs) {
    if (!SEGMENT_RE.test(seg)) return '分支名只允许字母、数字、- _ . 与 /，每段须以字母或数字开头'
    if (/\.lock$/i.test(seg)) return '分支名不能以「.lock」结尾'
  }
  if (/^[0-9]+$/.test(n)) return '分支名不能全是数字（会与 git 的提交号混淆）'
  return null
}

/**
 * 由远端分支清单生成分支列表（恒含当前分支；main 排在最前，其余按名称排序）。
 * @param {string[]} branches 远端分支名
 * @param {string} current 当前分支名
 */
function listBranches(branches, current) {
  const remote = new Set(Array.isArray(branches) ? branches.filter(Boolean) : [])
  const cur = String(current || '').trim() || DEFAULT_BRANCH
  const names = new Set(remote)
  names.add(cur) // 本地选中的分支远端还没有（尚未推送）也要列出来
  return [...names]
    .sort((a, b) => (a === DEFAULT_BRANCH ? -1 : b === DEFAULT_BRANCH ? 1 : a.localeCompare(b)))
    .map((name) => ({
      name,
      current: name === cur,
      hasRemote: remote.has(name),
    }))
}

module.exports = {
  DEFAULT_BRANCH,
  validateBranchName,
  listBranches,
}
