// Steady-state cost per style, one page at a time and nothing else rendering:
// fps (mean, 95th-percentile frame), renderer and GPU-process CPU, JS heap.
//   node tests/perf-iso.mjs <label> [--low]   (--low: 4x CPU throttle at 1366x768)
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { baseUrl } from './url.mjs'
const BASE = baseUrl(4173) // the built preview
const label = process.argv[2] ?? 'iso'
const low = process.argv.includes('--low')
const ids = (process.env.ONLY?.split(',')) ?? ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','code','paint','particles','depth','vinyl','koi','caredit','classic-reel','classic-kinetic','classic-depth','punch']
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const bc = await b.newBrowserCDPSession()
const cpu = async () => { const { processInfo } = await bc.send('SystemInfo.getProcessInfo'); const s = (t) => processInfo.filter((x) => x.type === t).reduce((a, x) => a + x.cpuTime, 0); return { r: s('renderer'), g: s('GPU') } }
const rows = []
for (const id of ids) {
  const ctx = await b.newContext({ viewport: low ? { width: 1366, height: 768 } : { width: 1600, height: 900 } })
  const q = await ctx.newPage()
  const qc = await ctx.newCDPSession(q)
  if (low) await qc.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await qc.send('Performance.enable')
  await q.goto(BASE)
  await demo(q).click()
  await q.waitForTimeout(800)
  await q.evaluate((id) => window.__hibiqSetStyle(id), id)
  await q.waitForFunction((id) => !!document.querySelector(`.style-wrap[data-id="${id}"]`)?.firstElementChild, id, { timeout: 20000 })
  await q.mouse.move(800, 450)
  await q.waitForTimeout(3000)
  const c0 = await cpu(); const w0 = Date.now()
  const ts = await q.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 4000 ? requestAnimationFrame(f) : r(ts) }; requestAnimationFrame(f) }))
  const c1 = await cpu(); const wall = (Date.now() - w0) / 1000
  await qc.send('HeapProfiler.collectGarbage')
  const { metrics } = await qc.send('Performance.getMetrics')
  const tier = await q.evaluate(() => window.__hibiqGpu?.quality.tier ?? null)
  await ctx.close()
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
  const p95 = dts[Math.floor(dts.length * 0.95)]
  const row = { id, fps: Math.round((dts.length * 1000) / (ts.at(-1) - ts[0])), fps95: Math.round(1000 / p95), cpu: Math.round(((c1.r - c0.r) / wall) * 100), gpu: Math.round(((c1.g - c0.g) / wall) * 100), heapMB: +(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576).toFixed(1), tier }
  rows.push(row)
  console.log(id.padEnd(15), 'fps', String(row.fps).padStart(3), 'p95', String(row.fps95).padStart(3), 'cpu', String(row.cpu).padStart(3) + '%', 'gpu', String(row.gpu).padStart(3) + '%', 'heap', row.heapMB, 'tier', tier)
}
writeFileSync(`reference/perf/${label}${low ? '-low' : ''}.json`, JSON.stringify({ label, low, when: new Date().toISOString(), rows }, null, 2))
await b.close()
