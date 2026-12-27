// Per-style performance profile: switch time, fps (mean and 5th-percentile), frame-time p95,
// renderer and GPU process CPU, JS heap, live WebGL contexts and video elements. Then a hover sweep
// (must load nothing) and a 20-switch leak check.
//   node tests/perf.mjs [label] [--low]     (--low: 4x CPU throttle at 1366x768)
// Writes reference/perf/<label>.json. Run against the production build (vite preview).
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { args, baseUrl } from './url.mjs'
const BASE = baseUrl(4173) // the built preview
const label = args.find((a) => !a.startsWith('--')) ?? 'run'
const low = process.argv.includes('--low')
const only = process.env.ONLY?.split(',')
mkdirSync('reference/perf', { recursive: true })

const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info', '--js-flags=--expose-gc'] })
const ctx = await b.newContext({ viewport: low ? { width: 1366, height: 768 } : { width: 1600, height: 900 } })
// count WebGL contexts that are alive (created and not lost)
await ctx.addInitScript(() => {
  const live = new Set()
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const c = orig.call(this, type, ...a)
    if (c && /webgl/.test(String(type)) && !live.has(c)) {
      live.add(c)
      this.addEventListener('webglcontextlost', () => live.delete(c))
    }
    return c
  }
  window.__glCount = () => { for (const c of live) if (c.isContextLost()) live.delete(c); return live.size }
})
const p = await ctx.newPage()
const cdp = await ctx.newCDPSession(p)
await cdp.send('Performance.enable')
if (low) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
const bcdp = await b.newBrowserCDPSession()
const procCpu = async () => {
  const { processInfo } = await bcdp.send('SystemInfo.getProcessInfo')
  const sum = (t) => processInfo.filter((x) => x.type === t).reduce((a, x) => a + x.cpuTime, 0)
  return { renderer: sum('renderer'), gpu: sum('GPU') }
}
const errors = []
p.on('pageerror', (e) => errors.push(String(e.stack ?? e).split(/\r?\n/).slice(0, 4).join(' | ')))
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const chunks = []
p.on('request', (r) => { if (/\/assets\/.+\.js$/.test(r.url())) chunks.push(r.url().split('/').pop()) })

const t0 = Date.now()
await p.goto(BASE)
await p.evaluate(() => localStorage.clear())
await p.reload()
await demo(p).waitFor()
const bootMs = Date.now() - t0
await demo(p).click()

// registry order (ArrowRight walks it), read from src/styles/index.ts so new styles are always measured
const ids = [...readFileSync('src/styles/index.ts', 'utf8').matchAll(/\{ id: '([a-z-]+)'/g)].map((m) => m[1])
const shown = (id) => p.waitForFunction((id) => {
  const w = document.querySelector(`.style-wrap[data-id="${id}"]`) ?? (document.querySelector('.app')?.getAttribute('data-style') === id ? document.querySelector('.style-wrap') : null)
  return !!w?.firstElementChild && !document.querySelector('.style-loading')
}, id, { timeout: 20000 })
const frames = () => p.evaluate(() => new Promise((r) => {
  const ts = []; const s = performance.now()
  const f = (t) => { ts.push(t); t - s < 3000 ? requestAnimationFrame(f) : r(ts) }
  requestAnimationFrame(f)
}))
const heapMB = async () => {
  await cdp.send('HeapProfiler.collectGarbage')
  const { metrics } = await cdp.send('Performance.getMetrics')
  return +(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576).toFixed(1)
}
const rows = []
await shown('reel')
// steady-state numbers come from a fresh page per style, so one style's cost never bleeds into the next
const iso = async (id) => {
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
  await q.waitForTimeout(2500)
  const c0 = await procCpu(); const w0 = Date.now()
  const ts = await q.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 3000 ? requestAnimationFrame(f) : r(ts) }; requestAnimationFrame(f) }))
  const c1 = await procCpu(); const wall = (Date.now() - w0) / 1000
  await qc.send('HeapProfiler.collectGarbage')
  const { metrics } = await qc.send('Performance.getMetrics')
  const heap = +(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576).toFixed(1)
  await q.close()
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
  const p95 = dts[Math.floor(dts.length * 0.95)]
  return { fps: Math.round((dts.length * 1000) / (ts.at(-1) - ts[0])), fpsLow: Math.round(1000 / p95), p95ms: +p95.toFixed(1), cpu: Math.round(((c1.renderer - c0.renderer) / wall) * 100), gpu: Math.round(((c1.gpu - c0.gpu) / wall) * 100), heapMB: heap }
}
for (const [k, id] of ids.entries()) {
  const nChunks = chunks.length
  const s0 = Date.now()
  if (k > 0) await p.keyboard.press('ArrowRight')
  await shown(id)
  const switchMs = Date.now() - s0
  const loaded = chunks.slice(nChunks)
  if (only && !only.includes(id)) continue
  await p.mouse.move(800, 450)
  await p.waitForTimeout(1500)
  const c0 = await procCpu(); const w0 = Date.now()
  const ts = await frames()
  const c1 = await procCpu(); const wall = (Date.now() - w0) / 1000
  const dts = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
  const fps = (dts.length * 1000) / (ts.at(-1) - ts[0])
  const p95 = dts[Math.floor(dts.length * 0.95)]
  const row = {
    id, switchMs, chunks: loaded.length, fps: Math.round(fps), fpsLow: Math.round(1000 / p95), p95ms: +p95.toFixed(1),
    cpu: Math.round(((c1.renderer - c0.renderer) / wall) * 100), gpu: Math.round(((c1.gpu - c0.gpu) / wall) * 100),
    heapMB: await heapMB(),
    gl: await p.evaluate(() => window.__glCount()), videos: await p.evaluate(() => document.querySelectorAll('video').length),
  }
  if (process.env.ISO) Object.assign(row, await iso(id))
  rows.push(row)
  console.log(`${id.padEnd(15)} switch ${String(switchMs).padStart(5)}ms  fps ${String(row.fps).padStart(3)} (low ${String(row.fpsLow).padStart(3)})  cpu ${String(row.cpu).padStart(3)}%  gpu ${String(row.gpu).padStart(3)}%  heap ${row.heapMB}MB  gl ${row.gl}  vid ${row.videos}`)
}

// hover sweep: open the panel, hover every style tile; nothing may load or render
await p.keyboard.press('Digit1'); await shown('reel'); await p.waitForTimeout(600)
await p.keyboard.press('p'); await p.waitForTimeout(700)
const tiles = p.locator('.sp-card')
const nTiles = await tiles.count()
const c0 = chunks.length
let styleChanged = 0
for (let i = 0; i < nTiles; i++) {
  await tiles.nth(i).hover({ force: true }).catch(() => {})
  await p.waitForTimeout(120)
  const ids = await p.evaluate(() => [...document.querySelectorAll('.style-wrap')].map((w) => w.getAttribute('data-id') ?? document.querySelector('.app').getAttribute('data-style')))
  if (ids.some((x) => x !== 'reel')) styleChanged++
}
const hover = { tiles: nTiles, chunksLoaded: chunks.length - c0, renderedOtherStyle: styleChanged }
console.log('hover sweep', hover)
await p.keyboard.press('Escape'); await p.waitForTimeout(500)

// leak check: 20 switches across heavy and video styles, then compare heap, contexts and videos
const cycle = ['depth', 'vinyl', 'koi', 'caredit', 'drive', 'particles', 'aurora', 'classic-depth', 'paint', 'branches']
const idx = (id) => ids.indexOf(id) + 1
const goto = async (id) => {
  // number keys reach 1-9; use the store hook for the rest
  await p.evaluate((id) => window.__hibiqSetStyle?.(id), id)
  await shown(id); await p.waitForTimeout(700)
}
const hasHook = await p.evaluate(() => typeof window.__hibiqSetStyle === 'function')
const leak = { hook: hasHook }
if (hasHook) {
  await goto('reel')
  leak.heapStart = await heapMB(); leak.glStart = await p.evaluate(() => window.__glCount())
  for (let i = 0; i < 20; i++) await goto(cycle[i % cycle.length])
  await goto('reel'); await p.waitForTimeout(1200)
  leak.heapEnd = await heapMB(); leak.glEnd = await p.evaluate(() => window.__glCount())
  leak.videosEnd = await p.evaluate(() => document.querySelectorAll('video').length)
  console.log('leak check', leak)
}
void idx
const out = { label, low, when: new Date().toISOString(), bootMs, rows, hover, leak, errors: errors.slice(0, 20) }
writeFileSync(`reference/perf/${label}${low ? '-low' : ''}.json`, JSON.stringify(out, null, 2))
console.log('boot', bootMs, 'ms; errors', errors.length)
await b.close()
