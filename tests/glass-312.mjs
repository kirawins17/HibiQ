// 3.12: the album switch on a real GPU, frame by frame. The page's clock is slowed so each screenshot
// lands on a known moment of the 1.35 s switch; then the same switch at full speed for length and frame rate.
//   PORT=5322 node tests/glass-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stages-2-5/glass'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.addInitScript(() => {
  const real = performance.now.bind(performance)
  let rate = 1, r0 = real(), v0 = r0
  const now = () => v0 + (real() - r0) * rate
  performance.now = now
  window.__rate = (x) => { v0 = now(); r0 = real(); rate = x }
})
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(3500)
const read = () => p.evaluate(() => { const g = document.querySelector('.glass-bands'); const t = document.querySelector('.glass-defs feTurbulence'); return { glass: !!g, rotate: g?.style.rotate, freq: t?.getAttribute('baseFrequency') } })
const turns = []
for (let run = 0; run < 4; run++) {
  await p.mouse.move(640, 300 + run)
  await p.evaluate(() => window.__rate(0.04))
  const t0 = await p.evaluate(() => performance.now())
  await p.keyboard.press('v')
  for (const at of [200, 450, 700, 950, 1250]) {
    await p.waitForFunction((x) => performance.now() >= x, t0 + at, { timeout: 60000 })
    if (at === 450) turns.push(await read())
    await p.screenshot({ path: `${OUT}/run${run}-${run % 2 ? 'to-lyrics' : 'to-album'}-${at}ms.png` })
  }
  await p.evaluate(() => window.__rate(1))
  await p.waitForTimeout(1500)
}
ok(turns.every((t) => t.glass), 'the glass runs (not the plain fade): ' + JSON.stringify(turns))
ok(new Set(turns.map((t) => Math.round(parseFloat(t.rotate) / 45))).size > 1, 'the wave starts from different sides')
// full speed: how long it lasts, how it runs, and that nothing is left behind
const speed = []
for (let i = 0; i < 6; i++) {
  await p.waitForTimeout(900)
  await p.keyboard.press('v')
  speed.push(await p.evaluate(() => new Promise((res) => {
    const t0 = performance.now(), d = []; let last = t0, seen = false
    const f = () => { const n = performance.now(); d.push(n - last); last = n; const on = !!document.querySelector('.glass-sweep'); seen ||= on; if ((seen && !on) || n - t0 > 4000) { d.sort((a, b) => a - b); return res({ ms: Math.round(n - t0), fps: Math.round(1000 * d.length / (n - t0)), p95: +d[Math.floor(d.length * 0.95)].toFixed(1) }) } requestAnimationFrame(f) }
    requestAnimationFrame(f)
  })))
}
console.log('full speed', JSON.stringify(speed))
ok(speed.every((s) => s.ms >= 1200 && s.ms <= 1700), 'each switch takes 1.2 to 1.6 s (plus a frame or two)')
await p.waitForTimeout(800)
ok(await p.evaluate(() => document.querySelectorAll('.view-layer').length === 1 && !document.querySelector('.view-layer').style.filter && !document.querySelector('.glass-sweep')), 'one view left, no filter, no glass')
ok(errs.length === 0, 'no page errors ' + errs.join(' | '))
await b.close()
process.exit(bad ? 1 : 0)
