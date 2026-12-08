/**
 * dsh-mm-config — 应用场景（scenario）与仓库分支的映射。
 *
 * 纯函数模块（无 IO，便于单测）：
 *  - 默认场景「main」 ↔ 分支 main
 *  - 其它场景「xxx」 ↔ 分支 release/xxx
 *  - 场景名校验遵循 git 分支命名限制（只放行字母/数字/- _ .，以字母数字开头）
 */

'use strict'

const DEFAULT_SCENARIO = 'main'
const RELEASE_PREFIX = 'release/'
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/** 场景名 → 分支名。空名视作默认场景。 */
function branchForScenario(name) {
  const n = String(name || '').trim()
  return !n || n === DEFAULT_SCENARIO ? DEFAULT_SCENARIO : RELEASE_PREFIX + n
}

/** 分支名 → 场景名；不属于场景体系的分支返回 null。 */
function scenarioOfBranch(branch) {
  const b = String(branch || '')
  if (b === DEFAULT_SCENARIO) return DEFAULT_SCENARIO
  if (!b.startsWith(RELEASE_PREFIX)) return null
  const name = b.slice(RELEASE_PREFIX.length)
  return name && scenarioOfBranch(name) === null ? name : null
}

/** 新建场景名校验：合法返回 null，否则返回中文错误文案。 */
function validateScenarioName(name) {
  const n = String(name || '').trim()
  if (!n) return '场景名不能为空'
  if (n === DEFAULT_SCENARIO) return `「${DEFAULT_SCENARIO}」是默认场景，不能作为新场景名`
  if (!NAME_RE.test(n)) return '场景名只允许字母、数字、- _ .，且以字母或数字开头（1-64 字符）'
  if (n.includes('..') || /\.lock$/.test(n)) return '场景名不能包含「..」或以「.lock」结尾'
  if (/^[0-9]+$/.test(n)) return '场景名不能全是数字（会与 git 的提交号混淆）'
  return null
}

/**
 * 由远端分支清单生成场景列表（恒含默认场景）。
 * @param {string[]} branches 远端分支名
 * @param {string} current 当前场景名
 */
function listScenariosFromBranches(branches, current) {
  const remote = new Set(Array.isArray(branches) ? branches : [])
  const names = new Set([DEFAULT_SCENARIO])
  for (const b of remote) {
    const s = scenarioOfBranch(b)
    if (s) names.add(s)
  }
  const cur = String(current || '').trim() || DEFAULT_SCENARIO
  if (!names.has(cur)) names.add(cur) // 本地记录的场景远端还没有（尚未推送）也要列出来
  return [...names]
    .sort((a, b) => (a === DEFAULT_SCENARIO ? -1 : b === DEFAULT_SCENARIO ? 1 : a.localeCompare(b)))
    .map((name) => ({
      name,
      branch: branchForScenario(name),
      current: name === cur,
      hasRemote: remote.has(branchForScenario(name)),
    }))
}

module.exports = {
  DEFAULT_SCENARIO,
  RELEASE_PREFIX,
  branchForScenario,
  scenarioOfBranch,
  validateScenarioName,
  listScenariosFromBranches,
}
