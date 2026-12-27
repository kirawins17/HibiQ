// Round 3 start-up probe (R2-P1): launches the exe N times with tests/tauri-launch.mjs and records
// the page's navigation marks, every IPC request (ipc.localhost) with its start and end, and the
// shell's own "t+Nms" start-up lines from its log in the throwaway data folder.
//   node tests/rounds/r311-3-startup.mjs <out-dir> [runs=3] [exe]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'

const OUT = process.argv[2] ?? 'reference/3.11/rounds/round-3/startup'
const RUNS = Number(process.argv[3] ?? 3)
const EXE = process.argv[4] ?? 'src-tauri/target/release/hibiq.exe'
mkdirSync(OUT, { recursive: true })
const med = (a) => { const s = a.filter((x) => typeof x === 'number').sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }

const runs = []
for (let i = 0; i < RUNS; i++) {
  const app = await launch(EXE)
  const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  await w.waitForLoadState('load')
  await sleep(2500)
  const r = await w.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const ipc = performance.getEntriesByType('resource').filter((e) => /ipc\.localhost/.test(e.name)).map((e) => ({ cmd: decodeURIComponent(e.name.split('/').pop()), start: Math.round(e.startTime), end: Math.round(e.responseEnd) }))
    const other = performance.getEntriesByType('resource').filter((e) => !/ipc\.localhost/.test(e.name))
    return { domReady: Math.round(nav.domContentLoadedEventEnd), loadEnd: Math.round(nav.loadEventEnd), lastResource: Math.round(Math.max(...other.map((e) => e.responseEnd))), ipc: ipc.sort((a, b) => a.start - b.start).slice(0, 12) }
  })
  await app.close()
  await sleep(600)
  const log = join(app.dataDir, 'logs', 'hibiq.log')
  r.marks = existsSync(log) ? readFileSync(log, 'utf8').split(/\r?\n/).filter((l) => /t\+\d+ms/.test(l)).map((l) => l.replace(/^.*?(t\+)/, '$1')) : []
  const first = r.ipc.find((x) => /win_ctl/.test(x.cmd)) ?? r.ipc[0]
  r.firstIpcMs = first ? first.end - first.start : null
  console.log(JSON.stringify({ run: i + 1, domReady: r.domReady, loadEnd: r.loadEnd, lastResource: r.lastResource, firstIpcMs: r.firstIpcMs }))
  runs.push(r)
}
const summary = {
  exe: EXE,
  domReady: med(runs.map((r) => r.domReady)),
  loadEnd: med(runs.map((r) => r.loadEnd)),
  lastResource: med(runs.map((r) => r.lastResource)),
  firstIpcMs: med(runs.map((r) => r.firstIpcMs)),
}
writeFileSync(join(OUT, 'startup.json'), JSON.stringify({ summary, runs }, null, 1))
console.log('median', JSON.stringify(summary))
