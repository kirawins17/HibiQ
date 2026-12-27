// Which layer of a style costs what in the real app: hides one thing at a time and reads GPU, CPU and the page thread.
//   node tests/layers-exe.mjs <exe> style,style      throwaway data, muted, never the installed app
import { demo } from './_demo.mjs'
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, styles] = process.argv.slice(2)
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-lay-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const port = (Number(process.env.HIBIQ_TEST_PORT_BASE) || 9600) + Math.floor(Math.random() * 90)
const app = await launch(exe, { dataDir, port, env: { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio --autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion` } })
const ps = `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = @(${app.child.pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$cpu = { (Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum }
$a = & $cpu; $w = [Diagnostics.Stopwatch]::StartNew()
$s = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples 3 -ErrorAction SilentlyContinue).CounterSamples | Where-Object { $_.InstanceName -match '^pid_(\\d+)_' -and $ids -contains [int]$matches[1] }
'{0:N1}|{1:N1}' -f (($s | Measure-Object CookedValue -Sum).Sum / 3), (((& $cpu) - $a) / $w.Elapsed.TotalMilliseconds / [Environment]::ProcessorCount * 100)`
const enc = Buffer.from(ps, 'utf16le').toString('base64')
const read = () => new Promise((r, j) => execFile('powershell', ['-NoProfile', '-EncodedCommand', enc], { encoding: 'utf8' }, (e, o) => e ? j(e) : r(o.trim())))
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await cdp.send('Performance.enable')
await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) })
await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(3000)
await w.locator('#hibiq-caption [title=Maximize]').click({ force: true }).catch(() => {})
console.log('frames', JSON.stringify(await w.evaluate(async () => {
  const f = document.createElement('iframe'); document.body.append(f); f.style.cssText = 'position:fixed;width:9px;height:9px;top:0;left:0;z-index:9'
  const run = (raf) => new Promise((r) => { const d = []; let l = 0; const s = performance.now(), k = (t) => { if (l) d.push(+(t - l).toFixed(1)); l = t; performance.now() - s < 3000 ? raf(k) : r(d) }; raf(k) })
  const hist = (d) => { const h = {}; d.forEach((x) => { const k = Math.round(x); h[k] = (h[k] ?? 0) + 1 }); return { fps: +(1000 / (d.reduce((a, b) => a + b) / d.length)).toFixed(1), h } }
  const out = { native: hist(await run(f.contentWindow.requestAnimationFrame.bind(f.contentWindow))), capped: hist(await run(requestAnimationFrame)) }; f.remove(); return out
})))
await demo(w).click(); await sleep(6000)
const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
const take = async (name) => { await sleep(700); const a = await met(), r = await read(), b = await met(); console.log(`  ${name.padEnd(46)} gpu|cpu ${r.padStart(12)}   page thread ${((b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp) * 100).toFixed(1)}`) }
for (const id of styles.split(',')) {
  await w.evaluate((s) => window.__hibiqSetStyle(s), id); await sleep(600)
  await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 30000 }).catch(() => {}); await sleep(9000)
  console.log('\n== ' + id)
  const info = await w.evaluate(() => {
    const nm = (e) => e ? (e.tagName.toLowerCase() + '.' + (e.className?.baseVal ?? e.className ?? '').toString().trim().split(/\s+/).slice(0, 2).join('.')).replace(/\.$/, '') : '?'
    const an = {}
    for (const a of document.getAnimations()) { if (a.playState !== 'running') continue; const t = a.effect?.target, p = [...new Set((a.effect?.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k)))].filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).join('+'); const k = `${nm(t)}${a.effect?.pseudoElement ?? ''} ${a.animationName ?? 'transition'} [${p}] ${a.effect?.getTiming?.().iterations}`; an[k] = (an[k] ?? 0) + 1 }
    const el = []
    for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e), r = e.getBoundingClientRect(), v = []; if (r.width * r.height < 400 || s.visibility === 'hidden' || s.display === 'none') continue
      if (s.backdropFilter !== 'none') v.push('backdrop ' + s.backdropFilter.slice(0, 40)); if (s.filter !== 'none') v.push('filter ' + s.filter.slice(0, 40)); if (s.mixBlendMode !== 'normal') v.push('blend ' + s.mixBlendMode); if (s.maskImage !== 'none') v.push('mask'); if (/CANVAS|VIDEO/.test(e.tagName)) v.push(`${e.width}x${e.height}`); if (v.length) el.push(`${nm(e)} ${Math.round(r.width)}x${Math.round(r.height)} ${v.join(', ')}`) }
    return { an, el }
  })
  for (const [k, n] of Object.entries(info.an)) console.log(`  anim x${n} ${k}`)
  const seen = {}; info.el.forEach((x) => (seen[x] = (seen[x] ?? 0) + 1)); for (const [k, n] of Object.entries(seen).slice(0, 45)) console.log(`  layer x${n} ${k}`)
  await take('everything')
  const sel = [...new Set(info.el.map((x) => x.split(' ')[0]))].slice(0, 16)
  const off = async (name, css) => { await w.evaluate((c) => { const s = document.createElement('style'); s.id = '__off'; s.textContent = c; document.head.append(s) }, css); await take(name); await w.evaluate(() => document.getElementById('__off').remove()) }
  await off('no backdrop-filter', '*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}')
  await off('no filter', '*,*::before,*::after{filter:none!important}')
  await off('no css animations', '*,*::before,*::after{animation-play-state:paused!important}')
  await off('no blend', '*{mix-blend-mode:normal!important}')
  for (const s of sel) await off('hidden: ' + s, `${s.replace(/\[|\]|:|\//g, '\\$&')}{display:none!important}`).catch(() => {})
  await take('everything again')
}
await app.close(); process.exit(0)
