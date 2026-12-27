// Drive's stall watchdog: hold back YouTube's video stream so the first drive never starts, then let it
// through. The watchdog must skip to a fresh player and that one must roll.
//   node tests/drive-stall.mjs http://127.0.0.1:5196
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'

const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } })
let hold = true
const held = []
await ctx.route(/googlevideo\.com/, (r) => (hold ? held.push(r) : r.continue()))
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => {
  if (sessionStorage.getItem('seeded')) return
  sessionStorage.setItem('seeded', '1')
  localStorage.clear()
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'drive' }, version: 5 }))
})
await p.goto(BASE)
await demo(p).click()
const t0 = Date.now()
let stalls = null
while (Date.now() - t0 < 14000 && !stalls) {
  await p.waitForTimeout(500)
  stalls = await p.locator('.drive').getAttribute('data-stalls').catch(() => null)
}
const loading = await p.locator('.drive-fallback.loading').count()
console.log(stalls ? 'PASS' : 'FAIL', `the stalled drive was skipped after ${((Date.now() - t0) / 1000).toFixed(1)} s (held ${held.length} requests, loading road shown: ${!!loading})`)
hold = false
for (const r of held.splice(0)) r.abort().catch(() => {})
let rolling = false
const t1 = Date.now()
while (Date.now() - t1 < 25000 && !rolling) {
  await p.waitForTimeout(500)
  rolling = (await p.locator('.drive.rolling').count()) > 0
}
const frames = await p.locator('.drive iframe').count()
console.log(rolling ? 'PASS' : 'FAIL', `the fresh player rolls (${((Date.now() - t1) / 1000).toFixed(1)} s after release; ${frames} player frame${frames === 1 ? '' : 's'} on the page)`)
console.log(frames === 1 ? 'PASS' : 'FAIL', 'the wedged player was removed')
console.log(errs.length ? 'FAIL page errors ' + errs[0] : 'PASS no page errors')
await b.close()
process.exit(stalls && rolling && frames === 1 && !errs.length ? 0 : 1)
