// Computed-style snapshot of every element in each of the 27 styles at 1280x800.
// Usage: HIBIQ_TEST_PORT_BASE=9300 node tests/rounds/css-snapshot.mjs <out.json> [style,style]
//        node tests/rounds/css-snapshot.mjs --diff baseline.json after.json [baseline-run2.json]
// Animations and transitions are frozen, and size-derived properties are skipped, so two runs of
// the same CSS match. Elements are grouped by tag + class list; each group keeps the set of
// distinct style hashes, so the snapshot does not depend on how many lyric lines are on screen.
import { demo } from '../_demo.mjs'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

if (process.argv[2] === '--diff') {
  // optional third file: a second baseline run of the same CSS; groups that differ between the two baselines are timing noise
  const [a, b, n] = [process.argv[3], process.argv[4], process.argv[5]].map((f) => (f ? JSON.parse(readFileSync(f, 'utf8')) : null))
  const noisy = (id, k) => { if (!n) return false; const x = new Set(a.styles[id]?.[k] ?? []), y = n.styles[id]?.[k] ?? []; return !y.some((h) => x.has(h)) }
  let bad = 0
  for (const id of Object.keys(a.styles)) {
    const x = a.styles[id], y = b.styles[id] ?? {}
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const xs = new Set(x[k] ?? []), ys = new Set(y[k] ?? [])
      // a group present in only one run is a timing difference (a lyric line, a hover state): report, don't fail
      if (!x[k] || !y[k]) { console.log(`only-in-${x[k] ? 'A' : 'B'}  ${id}  ${k}`); continue }
      const sameSome = [...xs].some((h) => ys.has(h))
      if (!sameSome && noisy(id, k)) { console.log(`noise ${id}  ${k}`); continue }
      if (!sameSome) {
        bad++
        let more = ''
        const da = a.debug?.[id], db = b.debug?.[id]
        if (da && db) {
          const pa = Object.entries(da).find(([n]) => n.startsWith(k + '#'))?.[1], pb = Object.entries(db).find(([n]) => n.startsWith(k + '#'))?.[1]
          if (pa && pb) { const A = Object.fromEntries(pa.split(';').map((x) => x.split(/:(.*)/s))), B = Object.fromEntries(pb.split(';').map((x) => x.split(/:(.*)/s))); more = '  props: ' + Object.keys(A).filter((q) => A[q] !== B[q]).join(',') }
        }
        console.log(`DIFF  ${id}  ${k}${more}`)
      }
    }
  }
  console.log(bad ? `${bad} groups differ` : 'snapshots match')
  process.exit(bad ? 1 : 0)
}

const { launch, sleep } = await import('../tauri-launch.mjs')
const { winSetRect } = await import('./win32.mjs')
const OUT = process.argv[2] ?? 'reference/3.9-rounds/round-2/css-baseline/baseline.json'
const STYLES = ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','typegarden','code','paint','particles','depth','vinyl','koi','caredit','ipod','classic-reel','classic-kinetic','classic-depth','punch']
const only = process.argv[3] ? process.argv[3].split(',') : STYLES
const app = await launch(process.env.HIBIQ_EXE ?? 'src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-css-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const DPR = await w.evaluate(() => devicePixelRatio)
await demo(w).click({ timeout: 30000 })
await sleep(2500)
for (let i = 0; i < 3; i++) {
  const g = await w.evaluate(() => [innerWidth, innerHeight])
  if (g[0] === 1280 && g[1] === 800) break
  const info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(1280 * DPR), Math.round(800 * DPR))
  await sleep(900)
}
if (!process.env.NOFREEZE) await w.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}' })
// layout-derived or animated values: they change with text, scroll position, idle state and time, not with the CSS rules
const SKIP = new Set(['width', 'height', 'inline-size', 'block-size', 'perspective-origin', 'transform-origin', 'min-width', 'min-height', 'max-width', 'max-height',
  'top', 'left', 'right', 'bottom', 'inset-block-start', 'inset-block-end', 'inset-inline-start', 'inset-inline-end', 'margin-top', 'margin-left', 'margin-right', 'margin-bottom',
  'margin-block-start', 'margin-block-end', 'margin-inline-start', 'margin-inline-end', 'opacity', 'transform', 'translate', 'rotate', 'scale', 'filter', 'backdrop-filter', '-webkit-backdrop-filter',
  'visibility', 'pointer-events', 'cursor', 'will-change', 'clip-path', 'mask-position', 'mask-size', '-webkit-mask-position', '-webkit-mask-size', 'background-position', 'background-position-x', 'background-position-y',
  'text-indent', 'stroke-dashoffset', 'stroke-dasharray', 'd', 'x', 'y', 'cx', 'cy', 'r', 'grid-template-columns', 'grid-template-rows', 'flex-basis'])
// the style root and the player chrome; the closed menu's card grid crashes the renderer in getComputedStyle on depth
const SCOPE = '.style-wrap, .style-wrap *'
const snap = ([skip, SCOPE]) => {
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
  const out = {}
  const skipSet = new Set(skip)
  for (const el of document.querySelectorAll(SCOPE)) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue
    const cs = getComputedStyle(el)
    let s = ''
    const live = (el.getAttribute('style') || '').includes('--') // inline custom properties drive its gradients
    for (let i = 0; i < cs.length; i++) { const p = cs[i]; if (!p.startsWith('--') && !skipSet.has(p) && !(live && p === 'background-image')) s += p + ':' + cs.getPropertyValue(p) + ';' }
    const cls = typeof el.className === 'string' ? el.className.trim().replace(/\s+/g, ' ') : ''
    const key = el.tagName.toLowerCase() + (cls ? '.' + cls.split(' ').sort().join('.') : '')
    ;(out[key] ??= new Set()).add(hash(s))
    if (window.__dbg) (window.__dbg[key + '#' + hash(s)] ??= s)
    for (const ps of ['::before', '::after']) {
      const pc = getComputedStyle(el, ps)
      if (pc.content && pc.content !== 'none' && pc.content !== 'normal') {
        let t = ''
        const pl = live || !!el.closest('.imsg')
        for (let i = 0; i < pc.length; i++) { const p = pc[i]; if (!p.startsWith('--') && !skipSet.has(p) && !(pl && /^(background-image|box-shadow|opacity|filter|-webkit-mask-image|mask-image)$/.test(p))) t += p + ':' + pc.getPropertyValue(p) + ';' }
        ;(out[key + ps] ??= new Set()).add(hash(t))
      }
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]))
}
const result = { size: '1280x800', styles: {}, debug: {} }
try {
  for (const id of only) {
    await w.evaluate((id) => window.__hibiqSetStyle(id), id)
    await sleep(3500)
    if (process.env.SNAP_DEBUG) await w.evaluate(() => { window.__dbg = {} })
    // sample twice a second apart and merge, so a line change between samples is covered
    const a = await w.evaluate(snap, [[...SKIP], SCOPE])
    await sleep(1200)
    const b = await w.evaluate(snap, [[...SKIP], SCOPE])
    const m = { ...a }
    for (const [k, v] of Object.entries(b)) m[k] = [...new Set([...(m[k] ?? []), ...v])].sort()
    result.styles[id] = m
    if (process.env.SNAP_DEBUG) result.debug[id] = await w.evaluate(() => window.__dbg)
    console.log(id, Object.keys(m).length, 'groups')
  }
} finally {
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(result))
  await app.close()
}
