// Takes the styles out of a finished build and turns each into a download (docs/packages.md).
//   HIBIQ_PACKS_URL=https://... npm run build      (no address: nothing is taken out, every style ships)
// What only a style needs leaves dist/ and goes to release/packs/ under the name of its own SHA-256.
// dist/packs.json, built into the exe, says which files make up each style; the exe checks every byte
// against it. A file two styles share is stored and downloaded once.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const base = process.env.HIBIQ_PACKS_URL?.replace(/\/+$/, '')
if (!base) process.exit(0)
const OUT = 'release/packs', D = 'dist'
/** always in the app (3.16): every light style (tier 'light' in src/styles/index.ts), which includes what it
 *  opens on (reel) and what it falls back to (karaoke). The medium and heavy ones are downloads. */
const BUILT_IN = [...readFileSync('src/styles/index.ts', 'utf8').matchAll(/id: '([\w-]+)'[^\n]*?tier: 'light'/g)].map((m) => m[1])
for (const must of ['reel', 'karaoke']) if (!BUILT_IN.includes(must)) throw new Error(`packs: ${must} has to stay in the app`)
/** pictures and sounds the code asks for by address, which the bundler does not follow */
const FILES = {
  drive: ['drive/'],
  caredit: ['stills/'],
  scrawl: ['stills/', 'scenes/tetons/photo.webp'],
  aurora: ['scenes/tetons/'],
  branches: ['scenes/branches/'],
  koi: ['scenes/koi/'],
  vinyl: ['scenes/vinyl/'],
  depth: ['fonts/bricolage'],
  'classic-depth': ['fonts/bricolage'],
  // the valley behind the Click Wheel is its own download: 30 MB nobody needs to see the player
  vespera: ['vespera/'],
}
/** used by the app itself as well (src/ui/circle.css) */
const KEEP = ['scenes/vinyl/record.webp', 'scenes/vinyl/sheen.webp']

const man = JSON.parse(readFileSync(join(D, '.vite/manifest.json'), 'utf8'))
const src = readFileSync('src/styles/index.ts', 'utf8')
const entry = Object.keys(man).find((k) => man[k].isEntry)
const lazy = Object.fromEntries([...src.matchAll(/id: '([\w-]+)'.*?import\('\.\/(\w+)'\)/g)].map((m) => [m[1], `src/styles/${m[2]}.tsx`]))
/** a module and all it can load, short of the app's own entry */
const closure = (k, dynamic, seen = new Set()) => {
  if (seen.has(k) || (k === entry && seen.size)) return seen
  seen.add(k)
  for (const i of [...(man[k].imports ?? []), ...(dynamic ? (man[k].dynamicImports ?? []) : [])]) closure(i, dynamic, seen)
  return seen
}
const filesOf = (keys) => new Set([...keys].flatMap((k) => [man[k].file, ...(man[k].css ?? []), ...(man[k].assets ?? [])]))
const core = filesOf(closure(entry, false))
const styles = new Set(Object.values(lazy))
for (const k of man[entry].dynamicImports ?? []) if (!styles.has(k)) for (const f of filesOf(closure(k, true))) core.add(f)
// the styles that stay in the app bring their code too, and whatever chunk they share with a download
for (const id of BUILT_IN) if (lazy[id]) for (const f of filesOf(closure(lazy[id], true))) core.add(f)

const all = readdirSync(D, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => !f.startsWith('.vite') && statSync(join(D, f)).isFile())
/** what the styles that stay in the app ask for by address: never moved out, whoever else wants it */
const builtInFiles = BUILT_IN.flatMap((id) => FILES[id] ?? [])
const packs = {}
for (const id of new Set([...Object.keys(lazy), ...Object.keys(FILES)])) {
  if (BUILT_IN.includes(id)) continue
  const own = new Set(lazy[id] ? [...filesOf(closure(lazy[id], true))].filter((f) => !core.has(f)) : [])
  for (const p of FILES[id] ?? []) {
    const match = all.filter((f) => f.startsWith(p) && !KEEP.includes(f))
    if (!match.length) throw new Error(`packs: nothing matches ${p} for ${id}`)
    // a file a built-in style also needs stays in the app (Scrawl's stills, which Car edit also brings)
    const hit = match.filter((f) => !builtInFiles.some((q) => f.startsWith(q)))
    hit.forEach((f) => own.add(f))
  }
  packs[id] = [...own].sort()
}

// the check that matters: nothing may ask for a file that only another style brings
const taken = new Set(Object.values(packs).flat())
const text = (fs) => fs.filter((f) => /\.(js|css|html)$/.test(f) && !f.startsWith('vespera/')).map((f) => [f, readFileSync(join(D, f), 'utf8')])
/** addresses in the code: a whole file, or a folder it puts a name after */
const asks = (code) => [...taken].filter((f) => code.includes(f) || (f.startsWith('assets/') && code.includes(`./${f.slice(7)}`)) || /^(drive|stills|vespera)\//.test(f) && code.includes(`${f.split('/')[0]}/\${`))
const bad = []
// the entry and the styles' loader name every style's files on purpose; what runs at once must not need them
for (const [f, code] of text(all.filter((f) => !taken.has(f)))) {
  const named = asks(code).filter((x) => !x.startsWith('assets/') && !x.startsWith('vespera/'))
  if (named.length) bad.push(`${f} (always in the app) asks for ${named.slice(0, 3).join(', ')}`)
}
for (const [id, list] of Object.entries(packs)) for (const [f, code] of text(list)) {
  const missing = asks(code).filter((x) => !list.includes(x) && !(x.startsWith('vespera/') && id === 'ipod'))
  if (missing.length) bad.push(`${id}: ${f} asks for ${missing.slice(0, 3).join(', ')}`)
}
// a built-in style's own code may not load a chunk that left with a download (3.16 round 1: Drive, Whiplash
// and Scrawl said "Unexpected token '<'", the app's page standing in for a shared chunk)
const builtInCode = new Set(BUILT_IN.filter((id) => lazy[id]).flatMap((id) => [...filesOf(closure(lazy[id], true))]))
for (const [f, code] of text([...builtInCode])) {
  const named = asks(code).filter((x) => x.startsWith('assets/'))
  if (named.length) bad.push(`${f} (a built-in style) loads ${named.slice(0, 3).join(', ')}, which left with a download`)
}
if (bad.length) throw new Error('packs: files in the wrong place\n  ' + bad.join('\n  '))

rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const index = { base, packs: {} }
for (const [id, list] of Object.entries(packs)) {
  index.packs[id] = list.map((f) => {
    const b = readFileSync(join(D, f)), sha = createHash('sha256').update(b).digest('hex')
    if (!existsSync(join(OUT, sha))) writeFileSync(join(OUT, sha), b)
    return [f, sha, b.length]
  })
}
for (const f of taken) rmSync(join(D, f))
rmSync(join(D, '.vite'), { recursive: true })
writeFileSync(join(D, 'packs.json'), JSON.stringify(index))
const mb = (n) => (n / 1e6).toFixed(2).padStart(6) + ' MB'
for (const [id, l] of Object.entries(index.packs).sort((a, b) => b[1].reduce((n, x) => n + x[2], 0) - a[1].reduce((n, x) => n + x[2], 0))) console.log(mb(l.reduce((n, x) => n + x[2], 0)), id.padEnd(16), l.length, 'files')
const left = readdirSync(D, { recursive: true }).map((f) => join(D, f)).filter((f) => statSync(f).isFile()).reduce((n, f) => n + statSync(f).size, 0)
console.log(mb(left), 'stays in the app;', readdirSync(OUT).length, `files in ${OUT}`)
