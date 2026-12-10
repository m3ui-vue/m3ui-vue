// Finds blocks of code repeated across src/ files, to catch logic that should live in one shared helper.
// Usage: node scripts/find-duplicates.mjs [window=12] [top=40]
//        node scripts/find-duplicates.mjs 12 0 components/MMenu.vue components/MContextMenu.vue  (lines shared by two files)
// Lines are whitespace-normalized; blank lines, comments, imports and lone brackets are skipped. A pair's score is
// how many distinct `window`-line runs the two files share; 1-3 is usually boilerplate, 10+ is worth a helper.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'

const root = new URL('../src/', import.meta.url).pathname
const W = Number(process.argv[2] ?? 12)
const TOP = Number(process.argv[3] ?? 40)
const [fileA, fileB] = process.argv.slice(4)
const SKIP_DIRS = new Set(['__tests__', 'data', 'locales'])
const TRIVIAL = new Set(['}', '})', '{', ');', '</div>', '<div>', '>', '/>', '</template>', '<template>'])

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(p, out) }
    else if (/\.(vue|ts)$/.test(name)) out.push(p)
  }
  return out
}

const index = new Map() // hash -> [{ file, line }]
for (const file of walk(root)) {
  const lines = []
  readFileSync(file, 'utf8').split('\n').forEach((raw, i) => {
    const s = raw.trim().replace(/\s+/g, ' ')
    if (s.length < 4 || TRIVIAL.has(s) || /^(\/\/|\*|\/\*|import |<!--)/.test(s)) return
    lines.push([i + 1, s])
  })
  for (let k = 0; k + W <= lines.length; k++) {
    const h = createHash('md5').update(lines.slice(k, k + W).map(l => l[1]).join('\n')).digest('hex')
    if (!index.has(h)) index.set(h, [])
    index.get(h).push({ file: relative(root, file), line: lines[k][0] })
  }
}

const pairs = new Map() // "a\tb" -> Set(hash)
for (const [h, locs] of index) {
  const files = [...new Set(locs.map(l => l.file))].sort()
  if (files.length < 2 || files.length > 6) continue
  for (let i = 0; i < files.length; i++) {
    for (let j = i + 1; j < files.length; j++) {
      const key = `${files[i]}\t${files[j]}`
      if (!pairs.has(key)) pairs.set(key, new Set())
      pairs.get(key).add(h)
    }
  }
}

if (fileA && fileB) {
  const hashes = pairs.get([fileA, fileB].sort().join('\t')) ?? new Set()
  for (const f of [fileA, fileB]) {
    const starts = [...hashes].flatMap(h => index.get(h).filter(l => l.file === f).map(l => l.line)).sort((a, b) => a - b)
    console.log(`${f}: runs start at lines ${starts.join(', ') || '(none)'}`)
  }
}
else {
  ;[...pairs].sort((a, b) => b[1].size - a[1].size).slice(0, TOP || Infinity)
    .forEach(([key, hs]) => console.log(String(hs.size).padStart(4), key.replace('\t', '  ')))
}
