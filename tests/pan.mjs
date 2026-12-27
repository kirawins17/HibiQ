// Photo scenes (Aurora, Vinyl): sweep the mouse into every corner at three window sizes and
// screenshot, to prove the panning picture never shows an edge or a seam, and the cursor ribbon draws.
// usage: node tests/pan.mjs <style>
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const id = process.argv[2] ?? 'aurora'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errs = []
for (const [w, h] of [[1280, 720], [1600, 900], [2560, 1440]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.addInitScript((id) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id }, version: 5 })) } }, id)
  await p.goto('http://127.0.0.1:5173')
  await demo(p).click()
  await p.waitForTimeout(2500)
  // hold the pointer in each corner long enough for the eased pan to settle there
  for (const [x, y] of [[2, 2], [w - 2, h - 2], [w - 2, 2], [2, h - 2]]) {
    await p.mouse.move(x, y, { steps: 25 })
    await p.waitForTimeout(1500)
  }
  await p.mouse.move(w * 0.3, h * 0.5, { steps: 30 })
  await p.mouse.move(w * 0.55, h * 0.35, { steps: 12 })
  await p.screenshot({ path: `reference/pan-${id}-${w}.png` })
  await p.close()
}
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
