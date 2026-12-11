// 临时校验脚本：client/index.js 中 t('key') 引用的键必须在 ZH / EN 都存在
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../client/index.js', import.meta.url), 'utf8')
const block = src.match(/const ZH = (\{[\s\S]*?\n\})\n\nconst EN = (\{[\s\S]*?\n\})\n/)
const ZH = new Function('return ' + block[1])()
const EN = new Function('return ' + block[2])()
const used = new Set([...src.matchAll(/\b(?:t|tGlobal)\('([A-Za-z0-9_]+)'/g)].map((x) => x[1]))
// 动态键：'plan' + Action（planNew/planOverwrite/planSame）；modeOff/modeUrl/modeGithub 经 Segmented options → t(key)；busy* 经 BUSY_LABEL 表
for (const k of ['planNew', 'planOverwrite', 'planSame', 'effectLive', 'effectRestart', 'modeOff', 'modeUrl', 'modeGithub', 'modeGitee', 'loginGithub', 'loginGitee', 'oauthScopeNote', 'oauthScopeNoteGitee', 'appMissing', 'appMissingGitee', 'loopbackHint', 'loopbackHintRemote']) used.add(k) // 三元表达式里的 t(cond ? 'a' : 'b') 正则抓不到
const DYNAMIC = new Set(['plan', 'effect', 'mode'])
const DYNAMIC_PREFIX = ['busy']
const zhKeys = new Set(Object.keys(ZH)), enKeys = new Set(Object.keys(EN))
const missZh = [...used].filter((k) => !zhKeys.has(k) && !DYNAMIC.has(k))
const missEn = [...used].filter((k) => !enKeys.has(k) && !DYNAMIC.has(k))
console.log('used keys:', used.size, '| ZH keys:', zhKeys.size, '| EN keys:', enKeys.size)
console.log('missing in ZH:', missZh)
console.log('missing in EN:', missEn)
console.log('ZH-only:', [...zhKeys].filter((k) => !enKeys.has(k)))
console.log('EN-only:', [...enKeys].filter((k) => !zhKeys.has(k)))
console.log('unused keys:', [...zhKeys].filter((k) => !used.has(k) && !DYNAMIC_PREFIX.some((p) => k.startsWith(p))))
// 占位符一致性：{x} 变量集合应一致
const vars = (s) => [...String(s).matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]).sort().join(',')
const bad = [...zhKeys].filter((k) => enKeys.has(k) && vars(ZH[k]) !== vars(EN[k]))
console.log('placeholder mismatch:', bad.map((k) => `${k}: zh(${vars(ZH[k])}) en(${vars(EN[k])})`))
if (missZh.length || missEn.length) process.exit(1)
