// Every curated style on the demo song: renders, frame rate, switch time, console errors; screenshots to reference/screens/v2/styles.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = 'reference/screens/v2/styles'
mkdirSync(OUT, { recursive: true })
const only = process.argv[2]?.split(',')
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
await p.goto(BASE)
await p.evaluate(() => localStorage.clear())
await p.reload()
await demo(p).click()
const ids = ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','code','paint','particles','depth','vinyl','koi','caredit','classic-reel','classic-kinetic','classic-depth','punch']
const rows = []
for (const [k, id] of ids.entries()) {
  const before = errors.length
  const t0 = Date.now()
  if (k > 0) await p.keyboard.press('ArrowRight') // the app's own next-style key
  await p.waitForFunction((id) => document.querySelector('.app')?.getAttribute('data-style') === id && !document.querySelector('.style-loading') && document.querySelector('.style-wrap')?.firstElementChild, id, { timeout: 15000 })
  const sw = Date.now() - t0
  if (only && !only.includes(id)) continue
  await p.mouse.move(800, 450)
  await p.waitForTimeout(id === 'depth' || id === 'vinyl' || id === 'ship' ? 3500 : 2600)
  await p.screenshot({ path: `${OUT}/${id}.png` })
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r((n * 1000) / (performance.now() - t0)) }; requestAnimationFrame(f) }))
  rows.push({ id, switchMs: sw, fps: Math.round(fps), errors: errors.slice(before) })
  console.log(`${id.padEnd(14)} switch ${String(sw).padStart(5)} ms  ${Math.round(fps)} fps ${errors.length > before ? 'ERR ' + errors[before].slice(0, 160) : ''}`)
}
writeFileSync('reference/styles20-results.json', JSON.stringify(rows, null, 2))
await b.close()
