// Frame rate and switch time on the real GPU (headed Chromium, window parked off-screen).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const ids = (process.argv[2] ?? 'koi,aurora,depth,drive,particles').split(',')
const b = await chromium.launch({ headless: false, args: ['--window-position=-2400,0', '--window-size=1600,900', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.goto('http://127.0.0.1:5173')
console.log('renderer:', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown' }))
for (const id of ids) {
  await p.evaluate(([id, fish]) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id, overrides: fish ? { [id]: { fisheye: 1 } } : {} }, version: 5 })) }, [id, !!process.env.FISH])
  await p.reload()
  const t0 = Date.now()
  await demo(p).click()
  await p.waitForFunction(() => document.querySelector('.style-wrap')?.firstElementChild && !document.querySelector('.style-loading'))
  const sw = Date.now() - t0
  await p.waitForTimeout(2500)
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r((n * 1000) / (performance.now() - t0)) }; requestAnimationFrame(f) }))
  console.log(`${id.padEnd(12)} ready ${sw} ms  ${Math.round(fps)} fps`)
}
await b.close()
