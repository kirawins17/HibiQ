// Koi: click the water and check a ripple spreads from that point (and nothing errors).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'koi' }, version: 5 })) } })
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}`)
await demo(p).click()
await p.waitForFunction(() => window.__koi?.ready, null, { timeout: 20000 })
await p.waitForTimeout(2500)
await p.mouse.click(520, 430)
await p.waitForTimeout(250)
await p.mouse.click(1100, 600)
await p.waitForTimeout(900)
await p.screenshot({ path: 'reference/koi-tap.png' })
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
