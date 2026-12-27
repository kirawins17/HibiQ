// Paint (watercolour plates): screenshots at three moments for two album palettes, a clip, and fps
// normal and in the low profile (4x CPU throttle, low power on, 1366x768).
// Usage: node tests/paint.mjs [port] [--clip]   -> reference/paint33/<palette>-<n>.png
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const BASE = `http://127.0.0.1:${process.argv[2] ?? 5182}`
const clip = process.argv.includes('--clip')
mkdirSync('reference/paint33', { recursive: true })
// custom glow colours stand in for album art; font override = the proposed new default
const PALETTES = { magenta: ['#ff2a9d', '#7a4bff'], ocean: ['#18a4d6', '#2a5bd7'] }
const settings = (extra = {}) => ({ state: { style: 'paint', overrides: { paint: { font: 'instrument' } }, ...extra }, version: 5 })
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t0))) }; requestAnimationFrame(f) }))
let fail = 0
const open = async (ctxOpts, state) => {
  const ctx = await b.newContext(ctxOpts)
  await ctx.addInitScript((s) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify(s)) } }, state)
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(BASE)
  await demo(p).click()
  await p.evaluate(() => window.__hibiqSetStyle('paint'))
  await p.addStyleTag({ content: '.transport,.menu-btn,.notice,.toast,.lyrics-pill{opacity:0!important}' })
  return [ctx, p, errs]
}
for (const [name, [a, bb]] of Object.entries(PALETTES)) {
  const [ctx, p, errs] = await open({ viewport: { width: 1600, height: 900 }, ...(clip && name === 'magenta' ? { recordVideo: { dir: 'reference/clips/s33-paint', size: { width: 1280, height: 720 } } } : {}) }, settings({ glowLook: 'custom', glowA: a, glowB: bb }))
  await p.waitForTimeout(3500)
  for (let n = 0; n < 3; n++) { await p.waitForTimeout(n ? 9000 : 0); await p.mouse.move(1599, 899); await p.screenshot({ path: `reference/paint33/${name}-${n}.png` }) }
  if (clip && name === 'magenta') await p.waitForTimeout(2000)
  console.log(name, errs.length ? 'FAIL' : 'PASS', 'page errors', JSON.stringify(errs.slice(0, 3)))
  if (errs.length) fail++
  await ctx.close()
}
{
  const [ctx, p] = await open({ viewport: { width: 1366, height: 768 } }, settings())
  await p.waitForTimeout(2500)
  const n = await fps(p); console.log(n >= 55 ? 'PASS' : 'FAIL', 'fps normal', n); if (n < 55) fail++
  await ctx.close()
}
{
  const [ctx, p] = await open({ viewport: { width: 1366, height: 768 } }, settings({ lowPower: 'on' }))
  await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.waitForTimeout(2500)
  const n = await fps(p); console.log(n >= 28 ? 'PASS' : 'FAIL', 'fps low (4x CPU, low power)', n); if (n < 28) fail++
  await ctx.close()
}
await b.close()
process.exit(fail ? 1 : 0)
