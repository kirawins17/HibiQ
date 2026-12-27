// Drive & Listen engines, rendered offline in the dev page: every car's loudness, the random start when a
// car is picked, no click at the start, and a picker screenshot. Usage: node tests/engine-cars.mjs [url] (see tests/url.mjs)
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.goto(BASE)
await demo(p).click()
await p.evaluate(() => window.__hibiqSetStyle('drive'))
await p.waitForSelector('.drive', { timeout: 30000 })
await p.waitForFunction(() => typeof window.__engineRender === 'function', null, { timeout: 60000 })
// other edits in the dev server reload the page: wait for the engine again and retry
const ready = async () => {
  if (!(await p.locator('.drive').count())) { await demo(p).click().catch(() => {}); await p.evaluate(() => window.__hibiqSetStyle('drive')) }
  await p.waitForFunction(() => typeof window.__engineRender === 'function', null, { timeout: 60000 })
}
const render = async (id) => {
  for (let i = 0; ; i++) {
    try { return await p.evaluate(([id]) => window.__engineRender(id, 12, true), [id]) } catch (e) { if (i > 5) throw e; await p.waitForTimeout(3000); await ready() }
  }
}
const ids = ['bmw', 'svj', '2jz', 'lfa', 's2k', 'r34']
const dir = process.env.ENGINE_WAV_DIR
if (dir) mkdirSync(dir, { recursive: true })
const loud = {}
for (const id of ids) {
  const starts = []
  let rmsAll = []
  for (let k = 0; k < 4; k++) {
    const r = await render(id)
    starts.push(r.start)
    const x = r.data.map((v) => v / 32767)
    // loudness of the driving part (after the answering rev), as RMS in dB
    const tail = x.slice(48000 * 3)
    rmsAll.push(10 * Math.log10(tail.reduce((s, v) => s + v * v, 0) / tail.length))
    // no click: it fades in from silence (first 5 ms), and no sample step in the first 100 ms stands out
    // from the steps around it. A click is a lone jump many times the local step size; the engine's own
    // bright material (some takes start brighter than the rest of the recording) stays near 1 to 3 times.
    // Comparing against a percentile of later steps mistook those bright takes for clicks.
    const st = []; for (let i = 1; i < 4800 + 145; i++) st.push(Math.abs(x[i] - x[i - 1]))
    let spike = 0, at = 0
    for (let i = 240; i < 4800; i++) {
      const near = []
      for (let j = i - 144; j <= i + 144; j++) if (Math.abs(j - i) > 3) near.push(st[j])
      near.sort((p, q) => p - q)
      const r = st[i] / Math.max(1e-4, near[Math.floor(near.length * 0.9)])
      if (r > spike) { spike = r; at = i }
    }
    const edge = Math.max(...x.slice(0, 240).map(Math.abs))
    if (k === 0) ok(edge < 0.005 && spike < 4, `${id} starts without a click (first 5 ms peak ${edge.toFixed(4)}, sharpest step ${spike.toFixed(1)}x its neighbours at ${(at / 48).toFixed(1)} ms)`)
    if (dir && k === 0) writeFileSync(`${dir}/${id}.raw`, Buffer.from(new Int16Array(r.data).buffer))
  }
  loud[id] = rmsAll.reduce((s, v) => s + v, 0) / rmsAll.length
  ok(new Set(starts.map((s) => s.toFixed(2))).size >= 3 && Math.max(...starts) - Math.min(...starts) > 0.4, `${id} starts at a random point: ${starts.map((s) => s.toFixed(2)).join(', ')} s`)
}
const old = ['bmw', 'svj', '2jz'].map((i) => loud[i])
const lo = Math.min(...old) - 2.5, hi = Math.max(...old) + 2.5
for (const id of ids) ok(loud[id] > lo && loud[id] < hi, `${id} loudness ${loud[id].toFixed(1)} dB (existing cars ${Math.min(...old).toFixed(1)} to ${Math.max(...old).toFixed(1)})`)
// the picker
await p.waitForTimeout(2000)
await p.mouse.move(600, 400); await p.mouse.move(610, 410)
await p.locator('.dc-engine > button').hover({ force: true })
await p.waitForTimeout(600)
const cars = await p.locator('.dc-car b').allInnerTexts()
ok(cars.length === 6 && cars.includes('Lexus LFA') && cars.includes('Honda S2000') && cars.includes('Skyline GT-R R34'), 'picker lists ' + cars.join(', '))
const card = await p.locator('.dc-card').boundingBox()
ok(card && card.y + card.height <= 900, `the picker fits the window (bottom ${card && Math.round(card.y + card.height)})`)
await p.screenshot({ path: 'reference/drive-engine-picker.png' })
await p.locator('.dc-card').screenshot({ path: 'reference/drive-engine-picker-card.png' })
ok(!errs.length, 'no page errors ' + (errs[0] ?? ''))
await b.close()
process.exit(fails ? 1 : 0)
