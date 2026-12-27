// Text sharpness with the fisheye lens on, at 1080p, 1440p and 4K (as 1920x1080 at 2x).
// Saves a 1:1 crop of the current line for each, so edges can be judged at real pixels.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const style = process.argv[2] ?? 'karaoke'
const fish = Number(process.argv[3] ?? 1)
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const [w, h, dpr, tag] of [[1920, 1080, 1, '1080p'], [2560, 1440, 1, '1440p'], [1920, 1080, 2, '4k']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr })
  const p = await ctx.newPage()
  await p.addInitScript(([s, f]) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: s, overrides: { [s]: { fisheye: f } } }, version: 5 })) }, [style, fish])
  await p.goto('http://127.0.0.1:5173')
  await demo(p).click()
  await p.waitForTimeout(6500)
  await p.screenshot({ path: `reference/sharp-${style}-${tag}.png`, clip: { x: w * 0.08, y: h * 0.27, width: 420, height: 160 } })
  await ctx.close()
}
await b.close()
console.log('saved reference/sharp-' + style + '-*.png')
