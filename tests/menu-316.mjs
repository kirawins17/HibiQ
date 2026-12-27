// The menu's four tabs, the mini player and the album view, for before/after pictures.  OUT=reference/3.16/after PORT=5341 node tests/menu-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.env.OUT ?? 'reference/3.16/after'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
await p.mouse.move(700, 450); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/player.png` })
await p.keyboard.press('Escape'); await p.waitForTimeout(1500); await p.screenshot({ path: `${OUT}/menu-style.png` })
const tabs = p.getByRole('tab'), n = await tabs.count()
for (let i = 0; i < n; i++) {
  const name = (await tabs.nth(i).innerText()).trim().split('\n').pop().toLowerCase()
  await tabs.nth(i).click(); await p.waitForTimeout(900)
  const card = p.locator('.mn-card:not([hidden])'); const h = await card.evaluate((e) => e.scrollHeight).catch(() => 0)
  for (let y = 0, k = 0; y < h && k < 6; y += 700, k++) { await card.evaluate((e, y) => e.scrollTo(0, y), y).catch(() => {}); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}/tab-${name}-${k}.png` }) }
}
console.log('tabs', await p.getByRole('tab').allInnerTexts(), errs)
await b.close()
