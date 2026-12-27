// Koi preload: screenshot every 100 ms from mount, to check the pond fades in whole, nothing pops in.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const port = process.env.PORT ?? 5173
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off' }, version: 5 })))
await p.goto(`http://127.0.0.1:${port}`)
await demo(p).click()
await p.waitForTimeout(800)
await p.evaluate(() => window.__hibiqSetStyle('koi'))
for (let i = 0; i < 32; i++) {
  await p.screenshot({ path: `reference/koi-reveal/f${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 60 })
  await p.waitForTimeout(100)
}
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
