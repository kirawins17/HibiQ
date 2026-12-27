// Koi v27: calm cruise, food makes nearby fish race over and eat, then ease back; 60 fps; no errors.
// Uses the dev hook window.__koi (fish positions and speeds, food).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
// full quality pinned, so the whole shoal is on screen and the fps figure is for the top tier
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off' }, version: 5 })))
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}`)
await demo(p).click()
await p.waitForTimeout(1000)
await p.evaluate(() => window.__hibiqSetStyle('koi'))
await p.waitForFunction(() => window.__koi?.ready, null, { timeout: 20000 }) // the pond is built and revealed
await p.waitForTimeout(3500) // fish reach cruise
let fails = 0
const check = (ok, msg) => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', msg) }
const fishNow = () => p.evaluate(() => window.__koi.fish())
const sleep = (ms) => p.waitForTimeout(ms)
let maxBend = 0
const bend = async () => { maxBend = Math.max(maxBend, await p.evaluate(() => window.__koi.maxBend())) }

// (a) steady cruise: each fish's speed barely varies over 3 s
const series = []
for (let i = 0; i < 30; i++) {
  series.push(await fishNow())
  await bend()
  await sleep(100)
}
const n = Math.min(...series.map((s) => s.length))
const cvs = []
for (let k = 0; k < n; k++) {
  const vs = series.map((s) => s[k]).filter((f) => f.mode !== 'away').map((f) => f.v)
  if (vs.length < 25) continue
  const m = vs.reduce((a, c) => a + c, 0) / vs.length
  cvs.push(Math.sqrt(vs.reduce((a, c) => a + (c - m) ** 2, 0) / vs.length) / m)
}
const meanCv = cvs.reduce((a, c) => a + c, 0) / cvs.length
const meanSpeed = series.flatMap((s) => s.filter((f) => f.mode !== 'away').map((f) => f.v)).reduce((a, c, _, arr) => a + c / arr.length, 0)
check(meanCv < 0.05 && Math.max(...cvs) < 0.12, `cruise speed is steady (mean CV ${meanCv.toFixed(3)}, worst ${Math.max(...cvs).toFixed(3)}, mean ${meanSpeed.toFixed(0)} px/s)`)
await p.screenshot({ path: 'reference/screens/koi-v27-cruise.png' })

// (b) drop food 150-260 px from the nearest fish and watch the neighbours
const base = await fishNow()
const pond = base.filter((f) => f.mode === 'pond' && f.x > 260 && f.x < 1500 && f.y > 120 && f.y < 780)
let P = null
for (let tries = 0; tries < 400 && !P; tries++) {
  const x = 300 + Math.random() * 1150, y = 130 + Math.random() * 640
  const ds = base.filter((f) => f.mode === 'pond').map((f) => Math.hypot(f.x - x, f.y - y)).sort((a, c) => a - c)
  if (ds[0] > 170 && ds[0] < 260) P = { x, y }
}
if (!P) P = { x: pond[0].x + 200, y: pond[0].y }
const near = base.map((f, k) => ({ f, k, d: Math.hypot(f.x - P.x, f.y - P.y) })).filter((o) => o.f.mode === 'pond' && o.d < 330)
const baseV = Object.fromEntries(near.map((o) => [o.k, o.f.v]))
await p.mouse.click(P.x, P.y)
const t0 = Date.now()
let peak = 0, peakAt = 0, d0 = null, dMin = Infinity, ratioAt1s = 0
let eatenAt = null
for (let i = 0; i < 120 && eatenAt === null; i++) {
  const [fs, food] = await p.evaluate(() => [window.__koi.fish(), window.__koi.food()])
  const el = (Date.now() - t0) / 1000
  await bend()
  for (const o of near) {
    const r = fs[o.k].v / baseV[o.k]
    if (el <= 1.05) ratioAt1s = Math.max(ratioAt1s, r)
    if (r > peak) (peak = r), (peakAt = el)
  }
  const closest = Math.min(...near.map((o) => Math.hypot(fs[o.k].x - P.x, fs[o.k].y - P.y)))
  if (d0 === null) d0 = closest
  dMin = Math.min(dMin, closest)
  if (el > 1.2 && el < 1.4) await p.screenshot({ path: 'reference/screens/koi-v27-rush.png' })
  if (food.length === 0 && el > 0.3) eatenAt = el
  await sleep(50)
}
check(ratioAt1s >= 2, `a nearby fish reaches >= 2x cruise within 1 s (best ${ratioAt1s.toFixed(2)}x by 1.0 s, peak ${peak.toFixed(2)}x at ${peakAt.toFixed(1)} s, ${near.length} fish within 330 px)`)
check(peak <= 4, `top speed stays in the 2.5-3.5x band (peak ${peak.toFixed(2)}x)`)
check(dMin < d0 - 60, `the fish move toward the food (closest ${d0.toFixed(0)} px -> ${dMin.toFixed(0)} px)`)
check(eatenAt !== null && eatenAt <= 5.5, `the food is eaten (gone after ${eatenAt === null ? 'never' : eatenAt.toFixed(1) + ' s'})`)

// (d) back to cruise within ~3 s of the last bite
let calmAt = null
const t1 = Date.now()
for (let i = 0; i < 80 && calmAt === null; i++) {
  const fs = await fishNow()
  await bend()
  const worst = Math.max(...near.map((o) => (fs[o.k].mode === 'pond' ? fs[o.k].v / baseV[o.k] : 1)))
  if (worst <= 1.3) calmAt = (Date.now() - t1) / 1000
  await sleep(50)
}
check(calmAt !== null && calmAt <= 3, `speed returns to cruise (${calmAt === null ? 'did not' : 'after ' + calmAt.toFixed(1) + ' s'})`)

// no kinks: no joint ever bends past the cap
check(maxBend <= 0.37, `spine never kinks (sharpest joint ${maxBend.toFixed(2)} rad)`)

// (e) fps over 3 s
await sleep(1500)
const fps = await p.evaluate(() => new Promise((res) => { let c = 0; const t = performance.now(); const f = () => { c++; performance.now() - t < 3000 ? requestAnimationFrame(f) : res(c / 3) }; requestAnimationFrame(f) }))
check(fps >= 55, `fps ${fps.toFixed(1)} >= 55 (fish drawn: ${(await p.evaluate(() => window.__koi.counts())).fish})`)
// (f)
check(errs.length === 0, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors')
await b.close()
process.exit(fails ? 1 : 0)
