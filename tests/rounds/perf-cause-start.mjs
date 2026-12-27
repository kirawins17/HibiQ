// cold start phases: spawn -> log "start" (setup begins) -> setup end (last hotkey line) -> navigation start -> DOM ready -> load end -> start button.
// modes: fresh (new profile each run), warm (same profile as previous run), copy (fresh copy of the exe, new profile)
//   HIBIQ_TEST_PORT_BASE=9900 node tests/rounds/perf-cause-start.mjs --mode fresh --runs 3
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { mkdtempSync, readFileSync, copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir, loadavg } from 'node:os'
import { join } from 'node:path'
import { execSync } from 'node:child_process'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const mode = arg('mode', 'fresh'), runs = Number(arg('runs', 3))
let exe = 'src-tauri/target/release/hibiq.exe'
let shared = mkdtempSync(join(tmpdir(), 'hibiq-pc-warm-'))
const cpu = () => { try { return execSync('powershell -NoProfile -c "(Get-Counter \'\\Processor(_Total)\\% Processor Time\').CounterSamples.CookedValue"').toString().trim().slice(0, 5) } catch { return '?' } }
const out = []
for (let i = 1; i <= runs; i++) {
  if (mode === 'copy') {
    const d = mkdtempSync(join(tmpdir(), 'hibiq-pc-exe-')); copyFileSync(exe, join(d, 'hibiq.exe')); exe = join(d, 'hibiq.exe')
    for (const f of readdirSync('src-tauri/target/release')) if (/\.dll$/i.test(f)) copyFileSync(join('src-tauri/target/release', f), join(d, f))
  }
  const dir = mode === 'warm' ? shared : mkdtempSync(join(tmpdir(), 'hibiq-pc-'))
  const load = cpu()
  const t0 = Date.now()
  const a = await launch(exe, { dataDir: dir })
  const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
  await demo(w).waitFor({ state: 'visible', timeout: 60000 })
  const tBtn = Date.now() - t0
  const pt = await w.evaluate(() => ({ origin: performance.timeOrigin, n: performance.getEntriesByType('navigation')[0].toJSON() }))
  const lines = readFileSync(join(dir, 'logs', 'hibiq.log'), 'utf8').trim().split('\n').filter(Boolean)
  const ts = lines.map((l) => Date.parse(l.slice(0, 24)))
  // for warm mode the log accumulates: take the last 'start' line
  let si = -1; lines.forEach((l, k) => { if (l.includes(' start ')) si = k })
  const startAt = ts[si] - t0, setupEnd = ts[ts.length - 1] - t0
  out.push({ mode, run: i, cpuBefore: load, logStart: startAt, setupEnd, navStart: Math.round(pt.origin - t0), dom: Math.round(pt.origin + pt.n.domContentLoadedEventEnd - t0), load: Math.round(pt.origin + pt.n.loadEventEnd - t0), btn: tBtn })
  console.log(JSON.stringify(out[out.length - 1]))
  await a.close(); await sleep(1500)
}
