// Car edit alone, on the normal and the low-end (4x CPU, 1366x768) profiles, against
// the production build (vite preview on :4173). Edits needs the internet (YouTube).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const bc = await b.newBrowserCDPSession()
const cpu = async () => { const { processInfo } = await bc.send('SystemInfo.getProcessInfo'); return processInfo.filter((x) => x.type === 'renderer').reduce((a, x) => a + x.cpuTime, 0) }
for (const low of [false, true]) {
  const ctx = await b.newContext({ viewport: low ? { width: 1366, height: 768 } : { width: 1600, height: 900 } })
  const p = await ctx.newPage()
  const cdp = await ctx.newCDPSession(p)
  if (low) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })) })
  await p.goto(process.env.BASE ?? 'http://localhost:4173')
  await demo(p).click()
  await p.waitForTimeout(12000)
  const c0 = await cpu(), w0 = Date.now()
  const ts = await p.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 4000 ? requestAnimationFrame(f) : r(ts) }; requestAnimationFrame(f) }))
  const c1 = await cpu()
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
  console.log(`${low ? 'low   ' : 'normal'} fps ${Math.round((dts.length * 1000) / (ts.at(-1) - ts[0]))} p95 ${dts[Math.floor(dts.length * 0.95)].toFixed(1)} ms  renderer cpu ${Math.round(((c1 - c0) / ((Date.now() - w0) / 1000)) * 100)}%`)
  await ctx.close()
}
await b.close()
