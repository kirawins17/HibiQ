// Aurora: fps normal and 4x-throttled, and a short clip with the cursor sweeping around.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const URL = process.env.URL ?? 'http://127.0.0.1:5179'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t0))) }; requestAnimationFrame(f) }))
const open = async (opts, vp) => {
  const ctx = await b.newContext({ viewport: vp, ...opts }); const p = await ctx.newPage()
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'aurora' }, version: 5 })) } })
  await p.goto(URL); await demo(p).click(); await p.waitForTimeout(2500)
  return [ctx, p]
}
let fail = 0
{
  const [ctx, p] = await open({ recordVideo: { dir: 'reference/clips/s6-aurora', size: { width: 1280, height: 720 } } }, { width: 1280, height: 720 })
  for (let i = 0; i < 160; i++) { await p.mouse.move(640 + 560 * Math.sin(i / 14), 360 + 300 * Math.cos(i / 9)); await p.waitForTimeout(50) }
  await ctx.close()
}
{
  const [ctx, p] = await open({}, { width: 1366, height: 768 })
  await p.mouse.move(300, 300)
  const n = await fps(p); console.log(n >= 55 ? 'PASS' : 'FAIL', 'fps normal', n); if (n < 55) fail++
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await p.waitForTimeout(1500)
  const low = await fps(p); console.log(low >= 28 ? 'PASS' : 'FAIL', 'fps low (4x CPU)', low); if (low < 28) fail++
  await ctx.close()
}
await b.close(); process.exit(fail ? 1 : 0)
