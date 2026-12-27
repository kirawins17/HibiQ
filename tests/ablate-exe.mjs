// Which part of the page costs what in the real exe: measures the whole process tree's CPU and the
// page's own time split (script, style, layout, paint-ish rest) with one thing switched off at a time.
//   node tests/ablate-exe.mjs [exe] [--state start|playing] [--secs 6]
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d }
const exe = argv[0]?.endsWith('.exe') ? argv[0] : 'src-tauri/target/release/hibiq.exe'
const SECS = Number(opt('secs', '6')), STATE = opt('state', 'playing')
function tree(pid) {
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
foreach ($id in $ids) { $c = $all | Where-Object ProcessId -eq $id; $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) {
  $t = if ($c.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { 'other' }
  '{0}|{1}|{2}|{3}' -f $id, $t, $p.PrivateMemorySize64, $p.TotalProcessorTime.TotalSeconds } }`], { encoding: 'utf8' })
  return out.trim().split(/\r?\n/).map((l) => { const [id, kind, b, c] = l.split('|'); return { id, kind, mb: Number(b) / 1048576, cpu: Number(c) } })
}
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-abl-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await sleep(5000)
if (STATE === 'playing') { await demo(w).click(); await sleep(8000) }
const cdp = await w.context().newCDPSession(w); await cdp.send('Performance.enable')
console.log(await w.evaluate(() => JSON.stringify({
  canvases: [...document.querySelectorAll('canvas')].map((c) => ({ cls: (c.className?.baseVal ?? c.className) || c.parentElement?.className?.toString().slice(0, 30), w: c.width, h: c.height, css: `${c.clientWidth}x${c.clientHeight}`, gl: !!(c.getContext && (c.__gl ?? null)) })),
  anims: document.getAnimations().map((a) => ({ name: a.animationName ?? a.id ?? a.constructor.name, el: (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').toString().slice(0, 40), props: a.effect?.getKeyframes?.().flatMap((k) => Object.keys(k)).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)).filter((v, i, s) => s.indexOf(v) === i).join(',') })),
  backdrop: [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return s.backdropFilter && s.backdropFilter !== 'none' }).map((e) => e.className.toString().slice(0, 30)),
  dpr: devicePixelRatio, size: `${innerWidth}x${innerHeight}`,
}, null, 1)))
const measure = async (label) => {
  await sleep(1500)
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])), a = tree(app.child.pid)
  await sleep(SECS * 1000)
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])), b = tree(app.child.pid)
  const by = {}
  for (const p of b) { const q = a.find((x) => x.id === p.id); by[p.kind] = (by[p.kind] ?? 0) + (q ? p.cpu - q.cpu : 0) }
  const pct = (v) => ((v / SECS) * 100).toFixed(0).padStart(4)
  const d = (k) => m1[k] - m0[k]
  const mb = b.reduce((s, p) => s + p.mb, 0), gmb = b.filter((p) => p.kind === 'gpu-process').reduce((s, p) => s + p.mb, 0)
  console.log(`${label.padEnd(26)} total${pct(Object.values(by).reduce((x, y) => x + y, 0))}%  renderer${pct(by.renderer ?? 0)}%  gpu${pct(by['gpu-process'] ?? 0)}%  | script${pct(d('ScriptDuration'))}% style${pct(d('RecalcStyleDuration'))}% layout${pct(d('LayoutDuration'))}% task${pct(d('TaskDuration'))}% | ${mb.toFixed(0)} MB (gpu ${gmb.toFixed(0)})`)
}
const hide = (sel) => [`(window.__x=document.createElement('style')).textContent=${JSON.stringify(sel + '{visibility:hidden!important}')};document.head.append(window.__x)`, `window.__x.remove()`]
const css = (rule) => [`(window.__x=document.createElement('style')).textContent=${JSON.stringify(rule)};document.head.append(window.__x)`, `window.__x.remove()`]
const only = opt('only', '').split(',').filter(Boolean)
const steps = [
  ['ambient canvas', ...hide('canvas.ambient')],
  ['topography canvas', ...hide('canvas.topo')],
  ['transport water', ...hide('canvas.tp-water')],
  ['dock water', ...hide('canvas.dock-water')],
  ['q-metal dial', ...hide('canvas.q-metal')],
  ['message fx canvas', ...hide('canvas.imsg-fx')],
  ['edge light', ...hide('.edge-bloom,.edge-words')],
  ['backdrop-filter', `(window.__x=document.createElement('style')).textContent='*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';document.head.append(window.__x)`, `window.__x.remove()`],
  ['css animations', `document.getAnimations().forEach(a=>a.pause())`, `document.getAnimations().forEach(a=>a.play())`],
  ['transport', ...hide('.transport')],
  ['bend only', ...css('*{--bend:initial!important}')],
  ['glass: transport', ...css('.transport,.transport *{backdrop-filter:none!important}')],
  ['glass: top nav', ...css('.dock-nav,.dock-nav *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}')],
  ['glass: message compose', ...css('.imsg-compose{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}')],
  ['lyrics', ...hide('.imsg-col, .stage')],
].filter(([l]) => !only.length || only.some((o) => l.startsWith(o)))
const ROUNDS = Number(opt('rounds', '2'))
for (let r = 0; r < ROUNDS; r++) for (const [label, off, on] of steps) { await measure('  (on)'); await w.evaluate(off); await measure('- ' + label); await w.evaluate(on) }
await app.close(); process.exit(0)
