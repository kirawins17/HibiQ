// Vinyl screenshots playing/paused + fps. PORT=5174 node tests/vinyl-look.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const URL = `http://127.0.0.1:${process.env.PORT ?? 5174}`
const b = await chromium.launch({ args: ['--mute-audio'] })
async function run(tag, throttle, w, h, clip) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, recordVideo: clip ? { dir: 'reference/clips/vinyl33', size: { width: 1280, height: 720 } } : undefined })
  const p = await ctx.newPage()
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'vinyl' }, version: 5 })))
  await p.goto(URL)
  await demo(p).click()
  if (throttle) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.waitForTimeout(4000)
  await p.screenshot({ path: `reference/vinyl33-${tag}-playing.png` })
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; requestAnimationFrame(f) }))
  console.log(tag, 'fps', fps.toFixed(1))
  if (clip) {
    await p.waitForTimeout(3000)
    await p.evaluate(() => document.querySelector('audio')?.pause())
    await p.keyboard.press('Space')
    await p.waitForTimeout(3000)
  }
  await p.screenshot({ path: `reference/vinyl33-${tag}-after.png` })
  await ctx.close()
}
await run('normal', false, 1600, 900, true)
await run('low', true, 1366, 768, false)
await b.close()
