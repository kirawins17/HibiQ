// Screenshots of the bottom now-playing bar at several sizes and styles.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const sizes = [[420, 800], [1366, 768], [1600, 900], [3840, 2160]]
const styles = (process.env.STYLES || 'reel,drive,vinyl,karaoke,koi').split(',')
const b = await chromium.launch({ args: ['--mute-audio'] })
let fail = 0
for (const [w, h] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(2500)
  for (const s of styles) {
    await p.evaluate((id) => window.__hibiqSetStyle(id), s)
    await p.mouse.move(w / 2, h / 2)
    await p.mouse.move(w / 2 + 5, h / 2 + 5)
    await p.waitForTimeout(1500)
    await p.screenshot({ path: `reference/transport-${w}-${s}.png` })
    const r = await p.evaluate(() => { const e = document.querySelector('.transport')?.getBoundingClientRect(); return e && { l: e.left, r: e.right, t: e.top, b: e.bottom } })
    console.log(w, s, JSON.stringify(r))
    if (!r || r.l < 0 || r.r > w) fail++
  }
  if (w === 420) {
    await p.getByRole('button', { name: 'More controls' }).click()
    await p.waitForTimeout(400)
    await p.screenshot({ path: 'reference/transport-420-more.png' })
    await p.keyboard.press('Escape')
  }
  await p.waitForTimeout(3600)
  await p.screenshot({ path: `reference/transport-${w}-idle.png` })
  console.log(w, 'idle opacity', await p.evaluate(() => getComputedStyle(document.querySelector('.transport')).opacity), 'errors', errs)
  await p.close()
}
await b.close()
process.exit(fail ? 1 : 0)
