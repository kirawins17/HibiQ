// Screenshots of the menu's style section and the App section at phone, laptop, desktop and 4K sizes,
// plus a hovered thumbnail. -> reference/menu33/*.png
//   BASE=http://127.0.0.1:5177 node tests/menu-shots.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
mkdirSync('reference/menu33', { recursive: true })
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const [w, h] of [[420, 800], [1366, 768], [1600, 900], [3840, 2160]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  await p.addInitScript(() => localStorage.clear())
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(2000)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(1400)
  await p.screenshot({ path: `reference/menu33/style-${w}x${h}.png` })
  const c = await p.locator('.sp-body .sp-thumb').nth(1).boundingBox()
  await p.mouse.move(c.x + c.width * 0.75, c.y + c.height * 0.3, { steps: 5 })
  await p.waitForTimeout(700)
  await p.screenshot({ path: `reference/menu33/hover-${w}x${h}.png` })
  await p.locator('.mn-card:not([hidden])').evaluate((el) => el.scrollTo(0, 700))
  await p.waitForTimeout(500)
  await p.screenshot({ path: `reference/menu33/families-${w}x${h}.png` })
  await p.getByRole('tab', { name: 'App' }).click()
  await p.waitForTimeout(800)
  await p.screenshot({ path: `reference/menu33/app-${w}x${h}.png` })
  await p.close()
}
await b.close()
