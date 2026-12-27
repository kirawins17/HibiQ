// Koi fps: normal (1600x900) and low profile (4x CPU throttle, 1366x768), RUNS times each. PORTS=5175,5177
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const ports = (process.env.PORTS ?? process.env.PORT ?? '5175').split(',')
const runs = +(process.env.RUNS ?? 2)
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const fps = (p) => p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : res(n / 3) }; requestAnimationFrame(f) }))
const open = async (port, w, h, rate) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h } })
  const p = await ctx.newPage()
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off' }, version: 5 })))
  await p.goto(`http://127.0.0.1:${port}`)
  await demo(p).click()
  await p.waitForTimeout(500)
  await p.evaluate(() => window.__hibiqSetStyle('koi'))
  await p.waitForFunction(() => window.__koi?.ready, null, { timeout: 30000 })
  if (rate > 1) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate })
  await p.waitForTimeout(2000)
  const v = await fps(p)
  await ctx.close()
  return v.toFixed(1)
}
for (let i = 0; i < runs; i++) for (const port of ports) console.log(port, 'normal', await open(port, 1600, 900, 1), 'low', await open(port, 1366, 768, 4))
await b.close()
