// Car edit's refresh: every press changes the picture within 0.1 s, however fast, and the next edit waits ready.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.14/car'; mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const open = async (mode, opt = {}) => {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 }, ...opt })).newPage()
  p.on('pageerror', (e) => { bad++; console.log('FAIL page error', e.message) })
  p.on('console', (m) => /WebGL|shader/i.test(m.text()) && console.log('console:', m.text().slice(0, 200)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((m) => { localStorage.setItem('hibiq.caredit.mode', m); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })) }, mode)
  await p.goto('http://127.0.0.1:5341'); await demo(p).click()
  await p.waitForSelector('canvas.still-gl', { timeout: 20000 })
  return p
}
// what is on screen: which edit, which photo, and the photo's actual pixels
const burst = (p, n, gap) => p.evaluate(async ([n, gap]) => {
  const c = document.createElement('canvas'); c.width = 24; c.height = 14; const g = c.getContext('2d', { willReadFrequently: true })
  const look = () => {
    const on = document.querySelector('.ed-slot.on iframe')
    if (on) return { key: 'edit ' + window.__hibiqEdits.now().id, px: null }
    g.drawImage(document.querySelector('canvas.still-gl'), 0, 0, 24, 14)
    return { key: 'photo ' + document.querySelector('.ce-tag')?.href, px: g.getImageData(0, 0, 24, 14).data }
  }
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  const out = []
  for (let i = 0; i < n; i++) {
    await frame(); const was = look(), t0 = performance.now()
    document.querySelector('.ce-refresh').click()
    let took = null
    while (performance.now() - t0 < Math.max(gap, 400)) {
      await frame(); const now = look()
      const diff = now.px && was.px ? now.px.reduce((s, v, k) => s + Math.abs(v - was.px[k]), 0) / now.px.length : 99
      if (now.key !== was.key && diff > 3) { took = performance.now() - t0; break }
    }
    out.push({ took, key: look().key })
    await new Promise((r) => setTimeout(r, Math.max(0, gap - (performance.now() - t0))))
  }
  return out
}, [n, gap])
const say = (r) => { const t = r.map((x) => x.took ?? 9999).sort((a, z) => a - z); return `median ${Math.round(t[t.length >> 1])} ms, slowest ${Math.round(t.at(-1))} ms` }

const s = await open('still'); await s.waitForTimeout(2500)
for (const [x, n] of [[60, 'left'], [800, 'mid'], [1540, 'right']]) { await s.mouse.move(x, 420); await s.waitForTimeout(1400); await s.screenshot({ path: `${OUT}/still-${n}.png` }) }
const r1 = await burst(s, 20, 150)
ok(r1.every((x) => x.took !== null && x.took <= 100), `Still: 20 quick presses, every one changed the photo (${say(r1)})`)
const fps = await s.evaluate(() => new Promise((r) => { const ts = []; const f = (t) => { ts.push(t); ts.length < 180 ? requestAnimationFrame(f) : r(Math.round(179000 / (ts.at(-1) - ts[0]))) }; requestAnimationFrame(f) }))
ok(fps >= 55, `Still runs at ${fps} fps`)
await s.context().close()

const p = await open('edits')
await p.screenshot({ path: `${OUT}/opening.png` })
const first = await p.waitForFunction(() => window.__hibiqEdits?.now().cur >= 0, null, { timeout: 60000 }).then(() => true, () => false); ok(first, 'the first edit comes on')
const warm = () => p.waitForFunction(() => { const n = window.__hibiqEdits.now(); return n.cur >= 0 }, null, { timeout: 60000 }).then(() => true, () => false)
await warm(); ok(await p.evaluate(() => window.__hibiqEdits.now().slots.filter((x) => x.on || x.ready).length) === 1, 'only the edit on screen is loaded, none waits behind it')
await p.mouse.move(700, 300); await p.waitForTimeout(1500); await p.screenshot({ path: `${OUT}/before.png` })
const one = await burst(p, 1, 900); ok(one[0].took !== null && one[0].took <= 100, `a press changes the picture at once (${Math.round(one[0].took)} ms, ${one[0].key})`)
await p.screenshot({ path: `${OUT}/after.png` })
ok(await warm(), 'and the next edit follows')
const r2 = await burst(p, 20, 150)
ok(r2.every((x) => x.took !== null && x.took <= 100), `Edits: 20 quick presses, every one changed the picture (${say(r2)}; ${r2.filter((x) => x.key.startsWith('photo')).length} photos)`)
await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/held.png` })
const back = Date.now(); ok(await p.waitForFunction(() => window.__hibiqEdits.now().cur >= 0, null, { timeout: 60000 }).then(() => true, () => false), `an edit takes over again by itself (${((Date.now() - back) / 1000).toFixed(1)} s later)`)
await p.waitForTimeout(800); await p.screenshot({ path: `${OUT}/back.png` })
console.log(JSON.stringify(await p.evaluate(() => window.__hibiqEdits.now())))
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
