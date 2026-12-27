// What every style costs in the real app: Task Manager memory, everything it has reserved, graphics memory, CPU by
// process, GPU and frame rate. The window is kept drawing (focus and occlusion), or a covered one would look cheap.
//   node tests/cost-exe.mjs <exe> <out.json> [style,style]      throwaway data, muted, never the installed app
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, out, only] = process.argv.slice(2)
const ALL = 'karaoke,reel,notify,lock,drive,pass,ladder,editorial,kinetic,neon,aurora,constellation,branches,typegarden,code,ascii,paint,particles,depth,vinyl,koi,caredit,stretch,scrawl,ipod,classic-reel,classic-kinetic,classic-depth,punch'
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-cost-')); cpSync(process.env.COST_PACKS ?? 'release/packs', join(dataDir, 'packs'), { recursive: true })
const port = (Number(process.env.HIBIQ_TEST_PORT_BASE) || 9500) + Math.floor(Math.random() * 90)
const app = await launch(exe, { dataDir, port, env: { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio --autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion ${process.env.COST_ARGS ?? ''}` } })
const pid = app.child.pid
const ps = `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$kind = @{}; foreach ($x in $ids) { $cl = ($all | Where-Object ProcessId -eq $x).CommandLine; $kind[[int]$x] = if ($cl -match '--type=([\\w-]+)') { $matches[1] } elseif ($x -eq ${pid}) { 'app' } else { 'browser' } }
$snap = { $h = @{}; Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $h[[int]$_.Id] = $_.TotalProcessorTime.TotalMilliseconds }; $h }
$a = & $snap; $w = [Diagnostics.Stopwatch]::StartNew()
$eng = (Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 6 -ErrorAction SilentlyContinue).CounterSamples
$b = & $snap; $ms = $w.Elapsed.TotalMilliseconds
$vm = (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples
$mine = { param($s) $s | Where-Object { $_.InstanceName -match '^pid_(\\d+)_' -and $ids -contains [int]$matches[1] } }
$ws = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | ForEach-Object { $ws[[int]$_.IDProcess] = $_.WorkingSetPrivate }
$cpu = @{}; $ram = @{}; foreach ($x in $ids) { $k = $kind[[int]$x]; $cpu[$k] += [math]::Max(0, $b[[int]$x] - $a[[int]$x]) / $ms / [Environment]::ProcessorCount * 100; $ram[$k] += $ws[[int]$x] / 1MB }
$g = & $mine $eng
@{ cpu = $cpu; ram = $ram; commit = ((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB); vram = ((& $mine $vm) | Measure-Object CookedValue -Sum).Sum / 1MB
   gpu3d = (($g | Where-Object InstanceName -match 'engtype_3D') | Measure-Object CookedValue -Sum).Sum / 6; gpuVideo = (($g | Where-Object InstanceName -match 'Video') | Measure-Object CookedValue -Sum).Sum / 6 } | ConvertTo-Json -Compress`
const enc = Buffer.from(ps, 'utf16le').toString('base64')
const { execFile } = await import('node:child_process')
const probe = () => new Promise((res, rej) => execFile('powershell', ['-NoProfile', '-EncodedCommand', enc], { encoding: 'utf8', timeout: 120000 }, (e, o) => e ? rej(e) : res(JSON.parse(o))))
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await cdp.send('Performance.enable')
await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) })
await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(4000)
await w.locator('#hibiq-caption [title=Maximize]').click({ force: true }).catch(() => {}); await sleep(12000)
const rows = [], sum = (o) => Object.values(o).reduce((a, b) => a + b, 0), r1 = (v) => Math.round(v * 10) / 10
const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
const take = async (name) => {
  const fps = w.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 5000 ? requestAnimationFrame(f) : r(n / 5) }; requestAnimationFrame(f) }))
  const a = await met(), p = await probe(), b = await met(), s = b.Timestamp - a.Timestamp, d = (k) => r1((b[k] - a[k]) / s * 100)
  const row = { name, ram: Math.round(sum(p.ram)), commit: Math.round(p.commit), vram: Math.round(p.vram), cpu: r1(sum(p.cpu)), gpu: r1(p.gpu3d), video: r1(p.gpuVideo), fps: Math.round(await fps), script: d('ScriptDuration'), style: d('RecalcStyleDuration'), layout: d('LayoutDuration'), task: d('TaskDuration'), heap: Math.round(b.JSHeapUsedSize / 1048576), by: Object.fromEntries(Object.entries(p.ram).map(([k, v]) => [k, `${Math.round(v)} MB ${r1(p.cpu[k])}%`])) }
  rows.push(row); writeFileSync(out, JSON.stringify(rows, null, 1))
  console.log(`${name.padEnd(18)} ram ${String(row.ram).padStart(4)}  reserved ${String(row.commit).padStart(4)}  vram ${String(row.vram).padStart(4)}  cpu ${String(row.cpu).padStart(5)}%  gpu ${String(row.gpu).padStart(5)}%  ${row.fps} fps | page thread: script ${row.script} style ${row.style} layout ${row.layout} all ${row.task} | gpu proc ${row.by['gpu-process']}  page ${row.by.renderer}`)
}
try {
  console.log('size', JSON.stringify(await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])))
  await take('start page')
  await demo(w).click(); await sleep(6000)
  for (const id of (only || ALL).split(',')) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), id); await sleep(600)
    await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 30000 }).catch(() => console.log('  the loader stayed up'))
    await sleep(11000) // its own clean-up comes 5 s after it stands
    if (await w.evaluate(() => performance.now() && document.hidden)) console.log('  HIDDEN')
    await take(id).catch((e) => console.log(id, 'failed', String(e).slice(0, 200)))
  }
} finally { await app.close() }
process.exit(0)
