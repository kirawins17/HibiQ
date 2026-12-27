// Whiplash fps at 1366x768: normal and 4x CPU throttle, with the GPU flags the other perf tests use.
//   PORT=5191 STYLE=ladder LOW=0|1 node tests/whiplash-fps.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const PORT = process.env.PORT || 5191
const STYLE = process.env.STYLE || 'ladder'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; requestAnimationFrame(f) }))
for (const throttle of [1, 4]) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.addInitScript(([style, low]) => {
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style, lowPower: low }, version: 5 }))
  }, [STYLE, throttle === 4 ? 'on' : process.env.LOW === '1' ? 'on' : 'off'])
  await p.goto(`http://127.0.0.1:${PORT}/`)
  await demo(p).click()
  await p.waitForTimeout(5000)
  if (throttle > 1) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
  const words = await p.evaluate(() => document.querySelectorAll('.wl-w.on').length)
  console.log(STYLE, throttle === 1 ? 'normal' : 'low 4x', 'fps', (await fps(p)).toFixed(1), 'landed words', words, 'errors', errs)
  await p.close()
}
await b.close()
