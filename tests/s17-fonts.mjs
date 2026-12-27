// Section 17 (fonts): screenshots of the styles whose faces changed, plus the open menu, at 1600x900.
//   BASE=http://127.0.0.1:5191 node tests/s17-fonts.mjs   -> reference/s17-fonts/
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = 'reference/s17-fonts'
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (!sessionStorage.getItem('s17')) { sessionStorage.setItem('s17', '1'); localStorage.clear() } })
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(2500)
const fonts = async () => p.evaluate(() => ({ loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).sort(), bodyFont: getComputedStyle(document.body).fontFamily }))
for (const id of ['karaoke', 'editorial', 'reel', 'neon']) {
  await p.evaluate((s) => window.__hibiqSetStyle(s), id)
  await p.waitForTimeout(3000)
  await p.screenshot({ path: `${OUT}/${id}.png` })
  console.log(id, JSON.stringify(await fonts()))
}
// open the menu from the hamburger
await p.evaluate(() => window.__hibiqSetStyle('editorial'))
await p.waitForTimeout(1500)
const t = await p.locator('#menu-btn').boundingBox()
await p.mouse.click(t.x + t.width / 2, t.y + t.height / 2)
await p.waitForTimeout(1800)
await p.screenshot({ path: `${OUT}/menu-open.png` })
console.log('errors', errs.length ? errs : 'none')
await b.close()
