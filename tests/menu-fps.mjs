// fps with the menu open (style section, hovering thumbnails), normal and at 4x CPU throttle, at 1366x768.
// Also measures the app with the menu shut as a baseline for the machine's load.
//   BASE=http://127.0.0.1:5177 node tests/menu-fps.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(2500)
const cdp = await p.context().newCDPSession(p)
const fps = () => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; f() }))
const hover = async () => { for (let k = 0; k < 3; k++) for (const i of [0, 1, 2]) { const c = await p.locator('.sp-body .sp-thumb').nth(i).boundingBox(); if (c) await p.mouse.move(c.x + c.width * (0.2 + 0.3 * k), c.y + c.height * 0.5, { steps: 6 }) } }
for (const rate of [1, 4]) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  const shut = await fps()
  await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
  const open = await fps()
  const h = fps(); await hover(); const hov = await h
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200)
  console.log(`${rate}x: menu shut ${shut.toFixed(1)} fps, open ${open.toFixed(1)}, open + hovering ${hov.toFixed(1)}`)
}
await b.close()
