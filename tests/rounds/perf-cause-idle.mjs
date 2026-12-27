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
  if ($a.Name -like 'msedgewebview2*') { if ($c -match '--type=([a-z-]+)') { $r = $matches[1]; if ($c -match '--utility-sub-type=([\\w\\.]+)') { $r += ':' + ($matches[1] -replace 'network.mojom.|storage.mojom.|',''); } } else { $r = 'browser' } }
  [pscustomobject]@{ pid = $id; role = $r; cpu = $p.TotalProcessorTime.TotalSeconds; mb = [math]::Round($p.PrivateMemorySize64/1MB) } }
$o | ConvertTo-Json -Compress`))
const arr = (x) => (Array.isArray(x) ? x : [x])
const dir = (await import('node:fs')).mkdtempSync((await import('node:path')).join((await import('node:os')).tmpdir(), 'hibiq-pcidle-'))
const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: dir })
const root = a.child.pid
const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
const CSS = {
  canvas: 'canvas{display:none!important}',
  backdrop: '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
  anim: '*,*::before,*::after{animation:none!important;transition:none!important}',
}
let rafPatch = null
const results = []
for (const cond of CONDS) {
  await w.reload({ waitUntil: 'load' })
  const parts = cond === 'all' ? ['raf', 'canvas', 'backdrop', 'anim'] : [cond]
  if (parts.includes('raf')) await w.evaluate(() => { window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0 })
  for (const p of parts) if (CSS[p]) await w.addStyleTag({ content: CSS[p] })
  await demo(w).waitFor({ state: 'visible', timeout: 30000 })
  await sleep(8000)
  const wins = []
  for (let k = 0; k < 3; k++) {
    const s1 = snap(root), t1 = Date.now()
    await sleep(WIN)
    const s2 = snap(root), t2 = Date.now()
    const m1 = new Map(arr(s1).map((x) => [x.pid, x]))
    const by = {}
    let total = 0
    for (const x of arr(s2)) { const b = m1.get(x.pid); if (!b) continue; const pct = ((x.cpu - b.cpu) / ((t2 - t1) / 1000)) * 100; by[x.role] = (by[x.role] ?? 0) + pct; total += pct }
    by.TOTAL = total; by.nproc = arr(s2).length
    wins.push(by)
  }
  const med = (f) => { const v = wins.map(f).sort((p, q) => p - q); return v[v.length >> 1] }
  const roles = [...new Set(wins.flatMap((x) => Object.keys(x)))]
  const summary = Object.fromEntries(roles.map((r) => [r, Math.round(med((x) => x[r] ?? 0) * 10) / 10]))
  results.push({ cond, wins, median: summary })
  console.log(cond, JSON.stringify(summary))
  if (cond === CONDS[0]) { const dump = await w.evaluate(() => ({ canvases: [...document.querySelectorAll('canvas')].map((c) => `${c.className}:${c.width}x${c.height}`), bf: [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return (s.backdropFilter && s.backdropFilter !== 'none') }).length, anims: document.getAnimations().length, wd: navigator.webdriver, intro: sessionStorage.getItem('hibiq.intro-played') })); console.log(JSON.stringify(dump)) }
}
writeFileSync(`${OUT}/idle-${Date.now()}.json`, JSON.stringify(results, null, 1))
await a.close()
