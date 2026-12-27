// Branches cost + before/after look. Usage: node tests/branches-perf.mjs <label> [port]
// Fixed tree seed so before/after screenshots show the same tree. Outputs reference/branches32/<label>-*.png
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const STYLE = process.env.STYLE ?? 'branches'
const label = process.argv[2] ?? 'run'
const BASE = `http://127.0.0.1:${process.argv[3] ?? 5180}`
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const out = {}
for (const low of [false, true]) {
  const ctx = await b.newContext({ viewport: low ? { width: 1366, height: 768 } : { width: 1600, height: 900 } })
  await ctx.addInitScript(() => { globalThis.__branchesSeed = 4242; Math.random = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(99) })
  const q = await ctx.newPage()
  const errs = []
  q.on('pageerror', (e) => errs.push(e.message))
  const c = await ctx.newCDPSession(q)
  if (low) await c.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await c.send('Performance.enable')
  await q.goto(BASE)
  await demo(q).click()
  await q.waitForTimeout(500)
  await q.evaluate((id) => window.__hibiqSetStyle(id), STYLE)
  await q.waitForFunction((id) => !!document.querySelector(`.style-wrap[data-id="${id}"]`)?.firstElementChild, STYLE, { timeout: 20000 })
  await q.waitForTimeout(low ? 9000 : 8000)
  if (!low) { await q.screenshot({ path: `reference/branches32/${label}-a.png` }); await q.waitForTimeout(6000); await q.screenshot({ path: `reference/branches32/${label}-b.png` }) }
  const task = async () => (await c.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value
  // the machine is shared, so take several 5 s windows and report the quietest and the median
  const wins = []
  for (let n = 0; n < (process.env.WINDOWS ?? 3); n++) {
    const t0 = await task(); const w0 = Date.now()
    const ts = await q.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 5000 ? requestAnimationFrame(f) : r(ts) }; requestAnimationFrame(f) }))
    const cpu = ((await task()) - t0) / ((Date.now() - w0) / 1000) * 100
    const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
    wins.push({ fps: +((dts.length * 1000) / (ts.at(-1) - ts[0])).toFixed(1), p95fps: Math.round(1000 / dts[Math.floor(dts.length * 0.95)]), cpu: +cpu.toFixed(1) })
  }
  const byCpu = [...wins].sort((a, b) => a.cpu - b.cpu)
  out[low ? 'low' : 'normal'] = { bestCpu: byCpu[0].cpu, medianCpu: byCpu[byCpu.length >> 1].cpu, minFps: Math.min(...wins.map((w) => w.fps)), minP95fps: Math.min(...wins.map((w) => w.p95fps)), wins, errs: errs.slice(0, 3) }
  await ctx.close()
}
console.log(label, JSON.stringify(out))
await b.close()
