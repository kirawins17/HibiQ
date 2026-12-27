import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const tier of [0, 1, 2]) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } }); const p = await ctx.newPage()
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'neon' }, version: 5 })) })
  await p.goto(`http://127.0.0.1:${process.argv[2] ?? 5178}`)
  await demo(p).click(); await p.waitForTimeout(2500)
  await p.evaluate((t) => window.__hibiqGpu.tiers.set('neon', t), tier)
  await p.waitForTimeout(800)
  const fps = () => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round(n / 3)) }; requestAnimationFrame(f) }))
  const a = await fps(); const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await p.waitForTimeout(1200)
  console.log('tier', tier, 'fps', a, 'throttled', await fps())
  await ctx.close()
}
await b.close()
