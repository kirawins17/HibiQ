import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio','--use-gl=angle','--enable-gpu','--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off' }, version: 5 })))
await p.goto('http://127.0.0.1:5184')
await demo(p).click()
await p.evaluate(() => window.__hibiqSetStyle('koi'))
await p.waitForFunction(() => window.__koi?.ready, null, { timeout: 30000 })
await p.waitForTimeout(2500)
await p.screenshot({ path: 'reference/screens/koi-s11-1366.png' })
await b.close()
