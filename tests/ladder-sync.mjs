// Ladder with the demo: screenshot, short clip, fps normal and at 4x CPU throttle (1366x768).
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const PORT = process.env.PORT || 5181
const b = await chromium.launch({ args: ['--mute-audio'] })
const fps = async (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; requestAnimationFrame(f) }))
for (const low of [false, true]) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, ...(low || process.env.NOREC ? {} : { recordVideo: { dir: 'reference/clips/ladder-sync', size: { width: 1366, height: 768 } } }) })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await demo(p).click()
  await p.waitForFunction(() => typeof window.__hibiqSetStyle === 'function')
  await p.evaluate(() => window.__hibiqSetStyle('ladder'))
  await p.waitForSelector('.ladder-cur', { timeout: 20000 })
  if (low) { const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }) }
  else await p.waitForTimeout(6000)
  console.log(low ? 'low' : 'normal', 'fps', (await fps(p)).toFixed(1), 'errors', errs)
  if (!low) await p.screenshot({ path: 'reference/ladder-sync.png' })
  await ctx.close()
}
await b.close()
