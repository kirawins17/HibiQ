import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const BASE = 'http://127.0.0.1:5173', OUT = 'reference/screens/v2/chrome'
import { mkdirSync } from 'node:fs'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--use-gl=angle'] })
const errs = []
for (const [w, h, tag] of [[1600, 900, 'desk'], [390, 844, 'phone']]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(BASE); await p.evaluate(() => localStorage.clear()); await p.reload()
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${OUT}/connect-${tag}.png`, fullPage: false })
  await demo(p).click()
  await p.waitForTimeout(3000)
  await p.mouse.move(w / 2, h / 2)
  await p.screenshot({ path: `${OUT}/demo-${tag}.png` })
  await p.keyboard.press('p'); await p.waitForTimeout(500)
  await p.screenshot({ path: `${OUT}/panel-style-${tag}.png` })
  for (const t of ['Light', 'Words']) {
    await p.getByRole('tab', { name: t }).click(); await p.waitForTimeout(250)
    await p.screenshot({ path: `${OUT}/panel-${t.toLowerCase()}-${tag}.png` })
  }
  await p.close()
}
console.log('errors:', errs.length, errs.slice(0, 2))
await b.close()
