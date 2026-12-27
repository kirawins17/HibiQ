// Whiplash: a ~10 s clip of the demo at 1600x900 into reference/clips/ladder34/ (proposed defaults applied).
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const PORT = process.env.PORT || 5191
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: 'reference/clips/ladder34', size: { width: 1600, height: 900 } } })
const p = await ctx.newPage()
await p.addInitScript(() => {
  localStorage.clear()
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'ladder', lowPower: 'off', overrides: { ladder: { font: 'archivo', weight: 800, ambient: 0, leaks: 0 } } }, version: 5 }))
})
await p.goto(`http://127.0.0.1:${PORT}/`)
await demo(p).click()
await p.waitForSelector('.wl-w.on', { timeout: 30000 })
await p.waitForTimeout(10500)
await ctx.close()
console.log('saved', await p.video().path())
await b.close()
