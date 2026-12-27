// what fills the page's load: long tasks, script time, resource timings (one cold start, fresh profile)
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-pcload-')) })
const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
const cdp = await w.context().newCDPSession(w)
await cdp.send('Performance.enable')
await demo(w).waitFor({ state: 'visible' })
await sleep(500)
const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
const r = await w.evaluate(() => new Promise((res) => {
  const lt = []
  try { new PerformanceObserver((l) => lt.push(...l.getEntries().map((e) => [Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }) } catch {}
  setTimeout(() => res({ lt, nav: performance.getEntriesByType('navigation')[0].toJSON(), paint: performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]) }), 300)
}))
console.log('metrics s:', JSON.stringify({ script: m.ScriptDuration, task: m.TaskDuration, layout: m.LayoutDuration, style: m.RecalcStyleDuration }))
console.log('longtasks [start,dur] ms:', JSON.stringify(r.lt))
console.log('paint', JSON.stringify(r.paint), 'dom', Math.round(r.nav.domContentLoadedEventEnd), 'load', Math.round(r.nav.loadEventEnd))
await a.close()
