// idle CPU on the start page of the Tauri release exe: per-process split, and which candidate culprit matters.
// One app instance. Each condition: reload the page with the change in place, settle 8 s, then 3 windows of 8 s each.
// Per window CPU is % of one core, per process role (browser, gpu, renderer, utility, crashpad, hibiq, powershell).
//   HIBIQ_TEST_PORT_BASE=9900 node tests/rounds/perf-cause-idle.mjs [--conds base,raf,canvas,backdrop,anim,all] [--win 8]
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const WIN = Number(arg('win', 8)) * 1000
const CONDS = arg('conds', 'base,raf,canvas,backdrop,anim,all,base').split(',')
const OUT = 'reference/3.9-rounds/round-2/perf-cause'
mkdirSync(OUT, { recursive: true })
const PS = (cmd) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', maxBuffer: 1 << 24 })
// per-process total cpu seconds with role, for the tree of root pid
const snap = (root) => JSON.parse(PS(`
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
$ids = @(${root}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$o = foreach ($id in $ids) { $a = $all | Where-Object ProcessId -eq $id; $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if (-not $p) { continue }
  $c = [string]$a.CommandLine; $r = $a.Name
  if ($a.Name -like 'msedgewebview2*' -or $a.Name -like 'electron*') { if ($c -match '--type=([a-z-]+)') { $r = $matches[1]; if ($c -match '--utility-sub-type=([\\w\\.]+)') { $r += ':' + ($matches[1] -replace 'network.mojom.|storage.mojom.|',''); } } else { $r = 'browser' } }
  [pscustomobject]@{ pid = $id; role = $r; cpu = $p.TotalProcessorTime.TotalSeconds; mb = [math]::Round($p.PrivateMemorySize64/1MB) } }
$o | ConvertTo-Json -Compress`))
const arr = (x) => (Array.isArray(x) ? x : [x])
import { _electron as electron } from 'playwright'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const profile = mkdtempSync(join(tmpdir(), 'hibiq-pcel-'))
writeFileSync(join(profile, 'shell.json'), JSON.stringify({ hotkeys: false, trayNote: true, closeToTray: true }))
const e = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + profile], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
const w = await e.firstWindow()
const root = e.process().pid
const a = { close: async () => { await e.close().catch(() => {}) } }
await sleep(1)
const win = async (name, n = 3) => {
  const wins = []
  for (let k = 0; k < n; k++) {
    const s1 = snap(root), t1 = Date.now()
    await sleep(WIN)
    const s2 = snap(root), t2 = Date.now()
    const m1 = new Map(arr(s1).map((x) => [x.pid, x]))
    const by = {}; let total = 0
    for (const x of arr(s2)) { const b = m1.get(x.pid); if (!b) continue; const pct = ((x.cpu - b.cpu) / ((t2 - t1) / 1000)) * 100; by[x.role] = (by[x.role] ?? 0) + pct; total += pct }
    by.TOTAL = total; wins.push(by)
  }
  const med = (f) => { const v = wins.map(f).sort((p, q) => p - q); return v[v.length >> 1] }
  const roles = [...new Set(wins.flatMap((x) => Object.keys(x)))]
  const sum = Object.fromEntries(roles.map((r) => [r, Math.round(med((x) => x[r] ?? 0) * 10) / 10]))
  const ch = await w.evaluate(() => window.__hibiqLoopbackChunks | 0)
  console.log(name, JSON.stringify(sum), 'chunks so far', ch, 'totals/win', wins.map((x) => Math.round(x.TOTAL)).join(','))
  return sum
}
await demo(w).waitFor({ state: 'visible', timeout: 60000 }); await sleep(15000)
await win('electron base1'); await win('electron base2'); await win('electron base3')
console.log(JSON.stringify(await w.evaluate(() => ({ wd: navigator.webdriver, canv: [...document.querySelectorAll('canvas')].length, chunks: window.__hibiqLoopbackChunks|0 }))))
await a.close()
