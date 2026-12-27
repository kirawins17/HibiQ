// One change at a time, on and off, over the same seconds of the demo song in the real app.
//   node tests/ab-exe.mjs <exe> plan.json     plan: { style: { name: "css", ... } }
import { demo } from './_demo.mjs'
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, planFile] = process.argv.slice(2)
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-lay-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const port = (Number(process.env.HIBIQ_TEST_PORT_BASE) || 9600) + Math.floor(Math.random() * 90)
const app = await launch(exe, { dataDir, port, env: { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio --autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion` } })
const ps = `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = @(${app.child.pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$cpu = { (Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum }
$a = & $cpu; $w = [Diagnostics.Stopwatch]::StartNew()
$s = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 8 -ErrorAction SilentlyContinue).CounterSamples | Where-Object { $_.InstanceName -match '^pid_(\\d+)_' -and $ids -contains [int]$matches[1] }
'{0:N1}|{1:N1}' -f (($s | Measure-Object CookedValue -Sum).Sum / 8), (((& $cpu) - $a) / $w.Elapsed.TotalMilliseconds / [Environment]::ProcessorCount * 100)`
const enc = Buffer.from(ps, 'utf16le').toString('base64')
const read = () => new Promise((r, j) => execFile('powershell', ['-NoProfile', '-EncodedCommand', enc], { encoding: 'utf8' }, (e, o) => e ? j(e) : r(o.trim())))
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await cdp.send('Performance.enable')
await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) })
await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(3000)
await w.locator('#hibiq-caption [title=Maximize]').click({ force: true }).catch(() => {})
await demo(w).click(); await sleep(6000)
const plan = JSON.parse(readFileSync(planFile, 'utf8')), ROUNDS = Number(process.env.AB_ROUNDS ?? 2)
const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
for (const [id, tries] of Object.entries(plan)) {
  await w.evaluate((s) => window.__hibiqSetStyle(s), id); await sleep(600)
  await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 30000 }).catch(() => {}); await sleep(9000)
  const got = {}
  for (let r = 0; r < ROUNDS; r++) for (const [name, css] of [['as it is', ''], ...Object.entries(tries)]) {
    await w.evaluate((c) => { document.getElementById('__off')?.remove(); const s = document.createElement('style'); s.id = '__off'; s.textContent = c; if (c.startsWith('js:')) { s.textContent = ''; (0, eval)(c.slice(3)) } document.head.append(s); dispatchEvent(new Event('hibiq-demo')) }, css)
    await sleep(5000)
    const a = await met(), v = (await read()).split('|').map(Number), b = await met()
    ;(got[name] ??= []).push([...v, (b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp) * 100])
  }
  console.log('\n== ' + id)
  for (const [n, v] of Object.entries(got)) { const m = (i) => (v.reduce((s, x) => s + x[i], 0) / v.length).toFixed(1).padStart(5); console.log(`  ${n.padEnd(30)} gpu ${m(0)}  cpu ${m(1)}  page ${m(2)}   (${v.map((x) => x[0].toFixed(0) + '/' + x[1].toFixed(1)).join('  ')})`) }
}
await app.close(); process.exit(0)
