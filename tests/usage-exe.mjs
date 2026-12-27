// What the real app costs: memory, graphics memory, GPU and CPU, at rest, per style, in Vespera and after leaving it.
// Throwaway data, muted, never the installed app.   node tests/usage-exe.mjs [exe] [out.json] [styles|vespera|all]
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe = 'src-tauri/target/release/hibiq.exe', out, what = 'all'] = process.argv.slice(2)
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-use-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const app = await launch(exe, { dataDir }), pid = app.child.pid
const ps = `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$cpu = { (Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum }
$c0 = & $cpu; $w = [Diagnostics.Stopwatch]::StartNew()
$eng = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 4 -ErrorAction SilentlyContinue).CounterSamples
$c1 = & $cpu; $ms = $w.Elapsed.TotalMilliseconds
$mem = (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples
$mine = { param($s) $s | Where-Object { $_.InstanceName -match '^pid_(\\d+)_' -and $ids -contains [int]$matches[1] } }
$p = Get-Process -Id $ids -ErrorAction SilentlyContinue
$gpuIds = @($all | Where-Object { $ids -contains $_.ProcessId -and $_.CommandLine -match '--type=gpu-process' } | ForEach-Object ProcessId)
$tm = (Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $ids -contains $_.IDProcess } | Measure-Object WorkingSetPrivate -Sum).Sum
@{ taskman = [math]::Round($tm / 1MB); mb = [math]::Round(($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB); shown = [math]::Round(($p | Measure-Object WorkingSet64 -Sum).Sum / 1MB)
   gpuProc = [math]::Round(($p | Where-Object { $gpuIds -contains $_.Id } | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)
   vram = [math]::Round(((& $mine $mem) | Measure-Object CookedValue -Sum).Sum / 1MB)
   gpu = [math]::Round(((& $mine $eng) | Measure-Object CookedValue -Sum).Sum / 4, 1)
   cpu = [math]::Round(($c1 - $c0) / $ms / [Environment]::ProcessorCount * 100, 1) } | ConvertTo-Json -Compress`
const rows = []
const take = async (name) => { const r = JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 120000 })); rows.push({ name, ...r }); console.log(name.padEnd(28), `task manager ${r.taskman} MB  all ${r.mb} MB  gpu process ${r.gpuProc}  working set ${r.shown}  vram ${r.vram}  gpu ${r.gpu}%  cpu ${r.cpu}%`); if (out) writeFileSync(out, JSON.stringify(rows, null, 1)) }
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await sleep(8000); await take('start page')
await demo(w).click(); await sleep(2500)
const style = async (id) => { await w.evaluate((s) => window.__hibiqSetStyle(s), id); await sleep(9000) }
await style('karaoke'); await take('karaoke, first')
if (what !== 'vespera') {
  for (const id of ['neon', 'aurora', 'depth', 'vinyl', 'koi', 'particles', 'caredit', 'typegarden', 'branches', 'drive', 'classic-depth', 'paint', 'constellation', 'ipod']) { await style(id); await take(id) }
  await style('karaoke'); await take('karaoke, after all'); await sleep(30000); await take('karaoke, 30 s later')
}
if (what !== 'styles') for (const g of (process.argv[5] ?? 'high,medium,low,low,low').split(',')) {
  await w.evaluate((x) => localStorage.setItem('vespera.gfx', x), g); await style('ipod'); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(1000)
  await w.locator('.ipod-menu').click()
  await w.waitForFunction(() => { const c = document.querySelector('.world iframe')?.contentWindow; return c?.vespera?.on && c.document.querySelector('#start').classList.contains('off') }, null, { timeout: 120000 }); await sleep(12000)
  const drawn = await w.evaluate(() => document.querySelector('.world iframe').contentWindow.vespera.look().drawn), fps = drawn ?? await w.evaluate(() => new Promise((r) => { const c = document.querySelector('.world iframe').contentWindow; let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 3000 ? c.requestAnimationFrame(f) : r(Math.round(n / 3)) }; c.requestAnimationFrame(f) }))
  await take(`Vespera ${g} (${fps} fps)`)
  await w.keyboard.press('Escape'); await sleep(400); await w.keyboard.press('Escape'); await w.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 10000 })
  await sleep(5000); await take('left it, 5 s'); await sleep(25000); await take('left it, 30 s')
}
await app.close(); process.exit(0)
