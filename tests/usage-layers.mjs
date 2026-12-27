// Which layer of HibiQ's own screen costs what: Karaoke in the real app, one layer switched off at a time.
//   node tests/usage-layers.mjs [exe]
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'), pid = app.child.pid
const ps = `$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId; $ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$mine = { param($s) $s | Where-Object { $_.InstanceName -match '^pid_(\\d+)_' -and $ids -contains [int]$matches[1] } }
$e = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 4 -ErrorAction SilentlyContinue).CounterSamples
$m = (Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples
'{0} {1}' -f [math]::Round(((& $mine $e) | Measure-Object CookedValue -Sum).Sum / 4, 1), [math]::Round(((& $mine $m) | Measure-Object CookedValue -Sum).Sum / 1MB)`
const take = (n) => { const [g, v] = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }).trim().split(' '); console.log(n.padEnd(44), `gpu ${g}%  vram ${v} MB`) }
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await demo(w).click(); await sleep(2500); await w.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(9000)
console.log(JSON.stringify(await w.evaluate(() => ({ size: [innerWidth, innerHeight, devicePixelRatio], canvases: [...document.querySelectorAll('canvas')].map((c) => { const r = c.getBoundingClientRect(); return `${c.closest('[class]:not(canvas)')?.className?.toString().slice(0, 40)} > ${c.className} ${c.width}x${c.height} on ${Math.round(r.width)}x${Math.round(r.height)}` }), blur: [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return (s.backdropFilter && s.backdropFilter !== 'none') || s.filter.includes('blur') || s.mixBlendMode !== 'normal' }).map((e) => { const r = e.getBoundingClientRect(); return `${e.className?.baseVal ?? e.className} ${Math.round(r.width)}x${Math.round(r.height)}` }).slice(0, 40), top: [...document.querySelector('.app').children].map((e) => e.className?.baseVal ?? e.className) })), null, 1))
take('everything on'); take('everything on, again')
const kids = await w.evaluate(() => [...document.querySelector('.app').children].map((e, i) => { e.dataset.k = i; return [i, String(e.className?.baseVal ?? e.className ?? e.tagName).slice(0, 34), getComputedStyle(e).display] }))
for (const [i, name, d] of kids) { if (d === 'none') continue; await w.evaluate((i) => { const e = document.querySelector(`[data-k="${i}"]`); if (e) { e.dataset.was = e.style.display; e.style.display = 'none' } }, i); await sleep(1200); take('without ' + (name || i)); await w.evaluate((i) => { const e = document.querySelector(`[data-k="${i}"]`); if (e) e.style.display = e.dataset.was }, i); await sleep(300) }
await w.evaluate(() => { for (const e of document.querySelectorAll('.app > *')) e.style.display = 'none' }); await sleep(1500); take('nothing on screen')
await app.close(); process.exit(0)
