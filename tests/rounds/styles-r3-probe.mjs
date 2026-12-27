// Round 3 styles probe: targeted measurements for the Round 2 fixes. Usage: HIBIQ_TEST_PORT_BASE=9300 node tests/rounds/styles-r3-probe.mjs
import { demo } from '../_demo.mjs'
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
const OUT = 'reference/3.9-rounds/round-3/styles'
mkdirSync(join(OUT, 'probe'), { recursive: true })
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r3p-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const DPR = await w.evaluate(() => devicePixelRatio)
await demo(w).click({ timeout: 30000 })
await sleep(2500)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
  let got = [0, 0]
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
  }
  return got
}
// every visible leaf text box inside the style, vs nav and bar
const probe = (sel) => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) } }
  const nav = R('.dock-nav'), bar = R('.transport')
  const items = []
  const root = document.querySelector('.style-wrap') ?? document.body
  for (const e of root.querySelectorAll('*')) {
    const cs = getComputedStyle(e)
    if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.2) continue
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!own) continue
    const b = e.getBoundingClientRect()
    if (b.width < 2 || b.height < 2) continue
    items.push({ c: e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0], t: e.textContent.trim().slice(0, 18), l: Math.round(b.left), tp: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) })
  }
  const hit = (x) => (nav && x.tp < nav.b && x.b > nav.t && x.r > nav.l && x.l < nav.r ? 'NAV' : '') + (bar && x.b > bar.t && x.tp < bar.b && x.r > bar.l && x.l < bar.r ? 'BAR' : '')
  const flagged = items.filter((x) => hit(x)).map((x) => ({ ...x, hit: hit(x) }))
  const maxB = items.reduce((m, x) => Math.max(m, x.b), 0), minT = items.reduce((m, x) => Math.min(m, x.tp), 1e9)
  return { vw: innerWidth, vh: innerHeight, nav, bar, minT, maxB, n: items.length, flagged: flagged.slice(0, 8) }
}
const out = {}
async function shot(id, tag, name) { await w.screenshot({ path: join(OUT, 'probe', `${id}-${tag}${name ?? ''}.png`), timeout: 90000 }).catch(() => {}) }
async function setStyle(id) { await w.evaluate((id) => window.__hibiqSetStyle(id), id); await sleep(3500); await w.mouse.move(8, 300); await w.mouse.move(14, 306); await sleep(350) }
// kinetic: sample 3 times per size (lines change)
for (const [sw, sh] of [[1280, 800], [1920, 1080], [900, 600], [600, 900]]) {
  await setSize(sw, sh); await setStyle('kinetic')
  const tag = `${sw}x${sh}`; out['kinetic@' + tag] = []
  for (let k = 0; k < 5; k++) { out['kinetic@' + tag].push(await w.evaluate(probe)); if (k === 0) await shot('kinetic', tag); await sleep(2600) }
}
// drive widths
for (const [sw, sh] of [[1100, 700], [1280, 800], [1400, 800], [1000, 700]]) {
  await setSize(sw, sh); await setStyle('drive')
  const tag = `${sw}x${sh}`
  out['drive@' + tag] = await w.evaluate(() => {
    const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] }
    return { nav: R('.dock-nav'), credit: R('.drive-credit'), chip: R('.drive-chip, .drive-now, .drive-badge'), bar: R('.transport'), vw: innerWidth }
  })
  await shot('drive', tag)
}
// code 900x600 and lock 900x400
await setSize(900, 600); await setStyle('code'); await shot('code', '900x600')
out['code@900x600'] = await w.evaluate(() => {
  const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom), Math.round(e.scrollHeight), Math.round(e.clientHeight)] }
  return { ide: R('.ide'), crumbs: R('.ide-crumbs'), code: R('.ide-code'), status: R('.ide-status'), bar: R('.transport'), nav: R('.dock-nav') }
})
await setSize(900, 400); await setStyle('lock'); await shot('lock', '900x400')
out['lock@900x400'] = await w.evaluate(probe)
await setSize(1280, 800); await setStyle('lock'); out['lock@1280x800'] = await w.evaluate(probe)
// karaoke edge fade
await setSize(1280, 800); await setStyle('karaoke'); await shot('karaoke', '1280x800')
out['karaoke@1280x800'] = await w.evaluate(() => { const e = document.querySelector('.karaoke'); const cs = e && getComputedStyle(e); return { mask: cs?.maskImage ?? cs?.webkitMaskImage, rect: e && [...Object.values(e.getBoundingClientRect().toJSON())].map(Math.round) } })
// caredit caption
for (const [sw, sh] of [[1920, 1080], [1280, 800]]) {
  await setSize(sw, sh); await setStyle('caredit'); await shot('caredit', `${sw}x${sh}`)
  out['caredit@' + sw + 'x' + sh] = await w.evaluate(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] }; return { cap: R('.ed-lyrics'), line: R('.ed-lyrics > *'), bar: R('.transport'), vh: innerHeight } })
}
// dropzone frame: fire a dragenter
await setSize(1280, 800)
out.dropzone = await w.evaluate(async () => {
  window.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: new DataTransfer() }))
  document.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: new DataTransfer() }))
  await new Promise((r) => setTimeout(r, 400))
  const e = document.querySelector('.dropzone'); if (!e) return { found: false, css: null }
  const b = e.getBoundingClientRect(); return { found: true, rect: [b.left, b.top, b.right, b.bottom].map(Math.round), topSafe: getComputedStyle(e).top }
})
await shot('dropzone', '1280x800')
writeFileSync(join(OUT, 'probe', 'probe.json'), JSON.stringify(out, null, 1))
await app.close()
console.log('probe done')
