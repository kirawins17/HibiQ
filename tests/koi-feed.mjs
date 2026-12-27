// Koi: double-click tosses food; nearby koi turn toward it and eat it (the pellets disappear).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'koi' }, version: 5 })) })
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}`)
await demo(p).click()
await p.waitForFunction(() => window.__koi?.ready, null, { timeout: 20000 })
await p.waitForTimeout(2500)
await p.mouse.dblclick(1000, 450)
await p.waitForTimeout(700)
await p.screenshot({ path: 'reference/koi-feed-1.png' })
// count pellet-coloured pixels around the toss point, now and later
const count = () => p.evaluate(() => window.__koiFood.length)
const a = await count()
await p.waitForTimeout(9000)
await p.screenshot({ path: 'reference/koi-feed-2.png' })
const z = await count()
console.log(a >= 4 ? 'PASS' : 'FAIL', `food scattered (${a} pellets)`)
console.log(z < a * 0.6 ? 'PASS' : 'FAIL', `koi ate it (${a} -> ${z} pellets)`)
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
