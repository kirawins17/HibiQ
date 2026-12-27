// Round 3 profile for R2-P2: the same style in Electron and in Tauri, profiled the same way.
// For each app: play the silent demo, pick the style, settle, then over the same 8 s window take a
// V8 CPU profile of the page (CDP Profiler) and the whole process tree's CPU (tests/tauri-win32.mjs).
// The profile splits page JS time by function and by file; the tree CPU minus page JS is what
// Chromium itself spends (style, layout, paint, raster, GPU, compositor).
//   node tests/rounds/r311-3-profile.mjs [style=particles] [runs=2] [out]
import { demo } from '../_demo.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { treeStats, killTree } from '../tauri-win32.mjs'

const STYLE = process.argv[2] ?? 'particles'
const RUNS = Number(process.argv[3] ?? 2)
const OUT = process.argv[4] ?? 'reference/3.11/rounds/round-3/profile'
const EXE = 'src-tauri/target/release/hibiq.exe'
mkdirSync(OUT, { recursive: true })
const quiet = JSON.stringify({ hotkeys: false, trayNote: true, closeToTray: true })

async function open(kind) {
  const profile = mkdtempSync(join(tmpdir(), `hibiq-prof-${kind[0]}-`))
  writeFileSync(join(profile, 'shell.json'), quiet)
  if (kind === 'electron') {
    const e = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + profile], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
    const w = await e.firstWindow()
    const pid = e.process().pid
    return { w, pid, close: async () => { await Promise.race([e.close().catch(() => {}), sleep(5000)]); killTree(pid) } }
  }
  const a = await launch(EXE, { dataDir: profile })
  const w = await a.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  return { w, pid: a.child.pid, close: async () => { await a.close().catch(() => {}); killTree(a.child.pid) } }
}

function summarize(p) {
  // self time per node from the samples
  const byId = new Map(p.nodes.map((n) => [n.id, n]))
  const self = new Map()
  for (let i = 0; i < p.samples.length; i++) self.set(p.samples[i], (self.get(p.samples[i]) ?? 0) + (p.timeDeltas[i] ?? 0))
  const fn = new Map(), file = new Map()
  let total = 0, idle = 0, gc = 0, program = 0
  for (const [id, us] of self) {
    const n = byId.get(id), f = n.callFrame
    total += us
    if (f.functionName === '(idle)') { idle += us; continue }
    if (f.functionName === '(garbage collector)') gc += us
    if (f.functionName === '(program)') program += us
    const k = `${f.functionName || '(anon)'} ${(f.url || '').split('/').pop()}:${f.lineNumber}`
    fn.set(k, (fn.get(k) ?? 0) + us)
    const u = (f.url || f.functionName).split('/').pop().replace(/-[A-Za-z0-9_]{8}\.js$/, '.js')
    file.set(u, (file.get(u) ?? 0) + us)
  }
  const ms = (us) => Math.round(us / 100) / 10
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, us]) => ({ k, ms: ms(us) }))
  return { wallMs: ms(total), busyMs: ms(total - idle), gcMs: ms(gc), programMs: ms(program), jsMs: ms(total - idle - gc - program), topFunctions: top(fn, 15), topFiles: top(file, 8) }
}

const all = []
for (let run = 1; run <= RUNS; run++) {
  for (const kind of ['electron', 'tauri']) {
    const a = await open(kind)
    const { w } = a
    await demo(w).click({ timeout: 60000 })
    await sleep(4000)
    await w.evaluate((id) => window.__hibiqSetStyle(id), STYLE)
    await sleep(8000)
    const cdp = await w.context().newCDPSession(w)
    await cdp.send('Profiler.enable')
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
    const t0 = treeStats(a.pid), s0 = Date.now()
    await cdp.send('Profiler.start')
    await sleep(8000)
    const { profile } = await cdp.send('Profiler.stop')
    const t1 = treeStats(a.pid), s1 = Date.now()
    const treeCpuPct = Math.round(((t1.cpuSec - t0.cpuSec) / ((s1 - s0) / 1000)) * 1000) / 10
    const sum = summarize(profile)
    // page main thread busy as % of one core over the window
    const pageBusyPct = Math.round((sum.busyMs / ((s1 - s0))) * 1000) / 10
    const r = { kind, run, style: STYLE, treeCpuPct, pageBusyPct, ...sum }
    console.log(JSON.stringify({ kind, run, treeCpuPct, pageBusyPct, jsMs: sum.jsMs, gcMs: sum.gcMs, programMs: sum.programMs, top: sum.topFiles.slice(0, 4) }))
    all.push(r)
    await a.close()
    await sleep(1500)
  }
}
writeFileSync(join(OUT, `profile-${STYLE}.json`), JSON.stringify(all, null, 1))
