// Where the time and memory go in the real exe: per process (shell, browser, GPU, renderer, utility),
// the JavaScript functions with the most self time, animation loops and timers per second, and how
// much of the page is painting. Start page first, then the demo playing. Throwaway data, muted.
//   node tests/profile-exe.mjs [exe] [--style reel] [--secs 8]
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d }
const exe = argv[0]?.endsWith('.exe') ? argv[0] : 'src-tauri/target/release/hibiq.exe'
const SECS = Number(opt('secs', '8')), STYLE = opt('style', null)
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)

/** every process under the pid: kind (from the command line), private MB, CPU seconds */
function procs(pid) {
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
foreach ($id in $ids) { $c = $all | Where-Object ProcessId -eq $id; $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) {
  $t = if ($c.CommandLine -match '--type=([a-z-]+)') { $matches[1] } else { $c.Name }
  $u = if ($c.CommandLine -match '--utility-sub-type=([\\w.]+)') { ':' + $matches[1].Split('.')[-1] } else { '' }
  '{0}|{1}{2}|{3}|{4}' -f $id, $t, $u, $p.PrivateMemorySize64, $p.TotalProcessorTime.TotalSeconds } }`], { encoding: 'utf8' })
  return out.trim().split(/\r?\n/).map((l) => { const [id, kind, b, c] = l.split('|'); return { id: Number(id), kind, mb: Number(b) / 1048576, cpu: Number(c) } })
}
async function window_(label, w, cdp) {
  const a = procs(app.child.pid)
  await cdp.send('Profiler.start')
  const loops = await w.evaluate(async (ms) => {
    const n = { raf: 0, timeout: 0, interval: 0, frames: 0 }
    const raf = window.requestAnimationFrame, st = window.setTimeout, si = window.setInterval
    window.requestAnimationFrame = (f) => (n.raf++, raf(f))
    window.setTimeout = (f, t, ...r) => (n.timeout++, st(f, t, ...r))
    window.setInterval = (f, t, ...r) => (n.interval++, si(f, t, ...r))
    let on = true; const tick = () => { if (!on) return; n.frames++; raf(tick) }; raf(tick)
    await new Promise((ok) => st(ok, ms))
    on = false
    window.requestAnimationFrame = raf; window.setTimeout = st; window.setInterval = si
    return { rafPerSec: +(n.raf / (ms / 1000)).toFixed(1), timeoutsPerSec: +(n.timeout / (ms / 1000)).toFixed(1), fps: +(n.frames / (ms / 1000)).toFixed(1), canvases: document.querySelectorAll('canvas').length, videos: document.querySelectorAll('video').length, iframes: document.querySelectorAll('iframe').length, animations: document.getAnimations().length, nodes: document.querySelectorAll('*').length }
  }, SECS * 1000)
  const { profile } = await cdp.send('Profiler.stop')
  const b = procs(app.child.pid)
  // self time per function from the samples
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map()
  const dt = profile.timeDeltas, s = profile.samples
  for (let i = 0; i < s.length; i++) { const n = byId.get(s[i]); const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${(f.url.split('/').pop() || f.url).slice(0, 40)}:${f.lineNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0)) }
  const total = [...self.values()].reduce((x, y) => x + y, 0)
  const top = [...self.entries()].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 14)
  console.log(`\n=== ${label} (${SECS}s) ===`)
  const kinds = {}
  for (const p of b) { const was = a.find((x) => x.id === p.id); const k = (kinds[p.kind] ??= { mb: 0, cpu: 0, n: 0 }); k.mb += p.mb; k.cpu += was ? p.cpu - was.cpu : 0; k.n++ }
  let mb = 0, cpu = 0
  for (const [k, v] of Object.entries(kinds).sort((x, y) => y[1].mb - x[1].mb)) { mb += v.mb; cpu += v.cpu; console.log(`  ${k.padEnd(28)} x${v.n}  ${v.mb.toFixed(0).padStart(5)} MB  ${((v.cpu / SECS) * 100).toFixed(1).padStart(6)} % core`) }
  console.log(`  ${'TOTAL'.padEnd(31)} ${mb.toFixed(0).padStart(5)} MB  ${((cpu / SECS) * 100).toFixed(1).padStart(6)} % core`)
  console.log('  page:', JSON.stringify(loops))
  const idle = [...self.entries()].filter(([k]) => /^\(idle\)/.test(k)).reduce((x, y) => x + y[1], 0)
  console.log(`  JS main thread busy ${(((total - idle) / total) * 100).toFixed(1)} %; top self time:`)
  for (const [k, v] of top) console.log(`    ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`)
}

const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-prof-')) })
const w = await app.page(isMain)
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await sleep(6000)
const cdp = await w.context().newCDPSession(w)
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
await window_('start page', w, cdp)
await demo(w).click(); await sleep(6000)
if (STYLE) { await w.evaluate((id) => window.__hibiqSetStyle(id), STYLE); await sleep(4000) }
await window_(`demo playing${STYLE ? ' in ' + STYLE : ''}`, w, cdp)
await app.close()
process.exit(0)
