import { demo } from '../_demo.mjs'
﻿import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { killTree } from './tauri-win32.mjs'
const EXE = 'src-tauri/target/release/hibiq.exe'
const COLD_RUNS = 3
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const median = (xs) => { const a = xs.filter((x) => typeof x === 'number' && isFinite(x)).sort((p, q) => p - q); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const r1 = (x) => Math.round(x * 10) / 10
// one Tauri start to "start button visible": ms from spawn to navigation start, DOM ready, load end, button
async function coldOnce(exe, dataDir) {
  const t0 = Date.now()
  const a = await launch(exe, { dataDir })
  let pid = null
  try {
    pid = a.child.pid
    const w = await a.page(isMain)
    await demo(w).waitFor({ state: 'visible', timeout: 60000 })
    const buttonMs = Date.now() - t0
    await sleep(300)
    const pt = await w.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { origin: performance.timeOrigin, dom: n?.domContentLoadedEventEnd ?? null, load: n?.loadEventEnd ?? null } })
    return { navStartMs: pt.origin - t0, domReadyMs: pt.dom == null ? null : pt.origin + pt.dom - t0, loadEndMs: pt.load == null ? null : pt.origin + pt.load - t0, buttonMs }
  } finally {
    await a.close().catch(() => {})
    if (pid) killTree(pid)
  }
}
const coldMedian = (runs) => Object.fromEntries(['navStartMs', 'domReadyMs', 'loadEndMs', 'buttonMs'].map((k) => [k, r1(median(runs.map((r) => r[k])))]))


const out = {}
const warmDir = mkdtempSync(join(tmpdir(), 'hibiq-perf-warm-'))
writeFileSync(join(warmDir, 'shell.json'), JSON.stringify({ hotkeys: false, trayNote: true, closeToTray: true }))
await coldOnce(EXE, warmDir)
const warm = []; for (let i = 0; i < COLD_RUNS; i++) warm.push(await coldOnce(EXE, warmDir))
out.warm = { runs: warm, median: coldMedian(warm) }
const fresh = []; for (let i = 0; i < COLD_RUNS; i++) fresh.push(await coldOnce(EXE, mkdtempSync(join(tmpdir(), 'hibiq-perf-fresh-'))))
out.fresh = { runs: fresh, median: coldMedian(fresh) }
const fr = []
for (let i = 0; i < COLD_RUNS; i++) { const dir = mkdtempSync(join(tmpdir(), 'hibiq-perf-newexe-')); const copy = join(dir, 'hibiq.exe'); copyFileSync(EXE, copy); try { fr.push(await coldOnce(copy, join(dir, 'data'))) } catch (e) { console.log('newexe run failed: ' + e.message) } }
if (fr.length) out.newExe = { runs: fr, median: coldMedian(fr) }
console.log(JSON.stringify(out, null, 1))

