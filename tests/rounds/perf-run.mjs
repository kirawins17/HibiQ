// Electron (repo build) against Tauri (worktree release exe), same script, same conditions, median of
// N runs. Throwaway profiles, muted, detached from
// the real player, global hotkeys off (shell.json), tray note pre-read so no balloon appears. Never
// touches the installed HibiQ: processes are measured and stopped by the pid tree we started, or (for
// Electron's relaunch into the tray) by the unique temp profile path on the command line.
//
// Measures: cold start (first contentful paint, largest contentful paint, start button seen), RAM idle,
// RAM playing, RAM in the tray with the window closed, CPU idle and per heavy style, fps and frame time
// per style (requestAnimationFrame inside the page), style switch time, keyless search time (shell call
// and in the sheet), installer and installed size.
//
//   Tauri cold start is reported in three parts, each the median of 3 (--cold-runs): WARM profile and
//   warm exe (the headline: what an owner sees every day), FRESH profile (first run of a profile, same
//   exe), and NEW exe (a freshly copied exe plus a fresh profile: Defender scans it). Skip with --no-cold.
//
//   node tests/rounds/perf-run.mjs [--runs 3] [--apps electron,tauri] [--out reference/3.9-rounds/round-1/perf] [--styles a,b]
import { demo } from '../_demo.mjs'
import { _electron as electron } from 'playwright'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { treeStats, statsByCmdline, killTree } from './tauri-win32.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const RUNS = Number(arg('runs', 3))
const APPS = arg('apps', 'electron,tauri').split(',')
const OUT = arg('out', 'reference/3.9-rounds/round-1/perf')
const EXE = arg('exe', 'src-tauri/target/release/hibiq.exe')
const COLD_RUNS = Number(arg('cold-runs', 3))
const ALL = ['reel', 'notify', 'lock', 'drive', 'pass', 'ladder', 'karaoke', 'editorial', 'kinetic', 'neon', 'aurora', 'constellation', 'branches', 'typegarden', 'code', 'paint', 'particles', 'depth', 'vinyl', 'koi', 'caredit', 'ipod', 'classic-reel', 'classic-kinetic', 'classic-depth', 'punch']
const HEAVY = ['vinyl', 'depth', 'classic-depth', 'koi', 'drive', 'aurora', 'particles']
const STYLES = arg('styles', null)?.split(',') ?? ALL
mkdirSync(OUT, { recursive: true })
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const median = (xs) => { const a = xs.filter((x) => typeof x === 'number' && isFinite(x)).sort((p, q) => p - q); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10)

// requestAnimationFrame sampling inside the page
const sampleFrames = (ms) => new Promise((res) => {
  const d = []
  let last = performance.now()
  const end = last + ms
  const tick = (t) => { d.push(t - last); last = t; if (t < end) requestAnimationFrame(tick); else { const s = [...d].sort((a, b) => a - b); const sum = d.reduce((a, b) => a + b, 0); res({ frames: d.length, fps: (d.length * 1000) / sum, p50: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1], long: d.filter((x) => x > 50).length }) } }
  requestAnimationFrame((t) => { last = t; requestAnimationFrame(tick) })
})

async function start(kind) {
  const errors = []
  const quiet = JSON.stringify({ hotkeys: false, trayNote: true, closeToTray: true })
  const t0 = Date.now()
  let w, pid, close, profile, tray
  if (kind === 'electron') {
    profile = mkdtempSync(join(tmpdir(), 'hibiq-perf-e-'))
    writeFileSync(join(profile, 'shell.json'), quiet)
    const e = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + profile], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
    w = await e.firstWindow()
    pid = e.process().pid
    close = async () => { await Promise.race([e.close().catch(() => {}), sleep(5000)]); killTree(pid) }
    tray = async () => {
      void e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((b) => b.close())).catch(() => {})
      await sleep(15000) // closed, then it starts again straight into the tray (300 ms later)
      const s = statsByCmdline(profile)
      for (const p of s.pids) killTree(p)
      return s
    }
  } else {
    profile = mkdtempSync(join(tmpdir(), 'hibiq-perf-t-'))
    writeFileSync(join(profile, 'shell.json'), quiet)
    const a = await launch(EXE, { dataDir: profile, env: {} })
    w = await a.page(isMain)
    pid = a.child.pid
    close = async () => { await a.close().catch(() => {}); killTree(pid) }
    tray = async () => {
      void w.evaluate(() => window.__TAURI__.core.invoke('win_ctl', { action: 'close' })).catch(() => {})
      await sleep(15000)
      const s = treeStats(pid)
      return { ...s, alive: a.child.exitCode === null }
    }
  }
  w.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 200)} ${m.location()?.url?.slice(0, 80) ?? ''}`) })
  w.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`))
  return { w, pid, close, tray, t0, errors }
}

async function cpuOver(pid, fn) {
  const a = treeStats(pid), ta = Date.now()
  const out = await fn()
  const b = treeStats(pid), tb = Date.now()
  return { out, cpuPct: ((b.cpuSec - a.cpuSec) / ((tb - ta) / 1000)) * 100, mb: b.mb, processes: b.processes }
}

async function oneRun(kind, run) {
  console.log(`--- ${kind} run ${run}`)
  const s = await start(kind)
  const { w, pid } = s
  const m = { kind, run }
  // cold start
  await demo(w).waitFor({ state: 'visible', timeout: 60000 })
  m.buttonSeenMs = Date.now() - s.t0
  const pt = await w.evaluate(() => new Promise((res) => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null
    let lcp = null
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.renderTime || e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true }) } catch { /* none */ }
    const nav = performance.getEntriesByType('navigation')[0]
    setTimeout(() => res({ origin: performance.timeOrigin, fcp, lcp, dom: nav?.domContentLoadedEventEnd ?? null, load: nav?.loadEventEnd ?? null }), 300)
  }))
  m.fcpMs = pt.fcp == null ? null : pt.origin + pt.fcp - s.t0
  m.lcpMs = pt.lcp == null ? null : pt.origin + pt.lcp - s.t0
  m.navStartMs = pt.origin - s.t0
  m.domReadyMs = pt.dom == null ? null : pt.origin + pt.dom - s.t0
  m.loadEndMs = pt.load == null ? null : pt.origin + pt.load - s.t0
  // idle on the start page
  await sleep(20000)
  const idle = await cpuOver(pid, () => sleep(10000))
  m.idleCpuPct = idle.cpuPct; m.idleMb = idle.mb; m.idleProcesses = idle.processes
  // playing: the silent demo in the default style
  await demo(w).click()
  await sleep(20000)
  const play = await cpuOver(pid, () => sleep(10000))
  m.playCpuPct = play.cpuPct; m.playMb = play.mb; m.playProcesses = play.processes
  // every style: frame time; heavy ones also CPU
  m.styles = {}
  for (const id of STYLES) {
    await w.evaluate((id) => window.__hibiqSetStyle(id), id)
    await sleep(2500)
    if (HEAVY.includes(id)) {
      const r = await cpuOver(pid, () => w.evaluate(sampleFrames, 5000))
      m.styles[id] = { ...r.out, cpuPct: r.cpuPct, mb: r.mb }
    } else m.styles[id] = await w.evaluate(sampleFrames, 4000)
  }
  m.afterStylesMb = treeStats(pid).mb
  // style switch: to a style already loaded once, until it has rendered and painted
  const sw = []
  for (const id of ['karaoke', 'neon', 'lock', 'reel', 'editorial', 'notify', 'code', 'ladder']) {
    sw.push(await w.evaluate((id) => new Promise((res) => {
      const t = performance.now()
      window.__hibiqSetStyle(id)
      const step = () => {
        const a = document.querySelector('.app')
        if (a?.dataset.style === id && !a.dataset.pending) requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t)))
        else if (performance.now() - t > 5000) res(null)
        else requestAnimationFrame(step)
      }
      step()
    }), id))
    await sleep(700)
  }
  m.switchMs = median(sw)
  m.switchAll = sw.map(r1)
  // keyless search: the shell call, then in the sheet
  const sq = []
  for (const q of ['blinding lights the weeknd', 'umbrella rihanna', 'bohemian rhapsody queen']) {
    sq.push(await w.evaluate(async (q) => { const t = performance.now(); const r = await window.hibiq.ytmSearch(q); return r ? performance.now() - t : null }, q))
    await sleep(400)
  }
  m.searchCallMs = median(sq)
  await w.mouse.move(700, 300)
  await w.keyboard.press('/')
  await w.locator('.sp-sheet input[role=combobox]').waitFor({ timeout: 5000 })
  const t1 = Date.now()
  await w.getByRole('combobox', { name: 'Search any song' }).fill('levitating dua lipa')
  m.searchSheetMs = await w.getByRole('option', { name: /Levitating/i }).first().waitFor({ timeout: 15000 }).then(() => Date.now() - t1, () => null)
  await w.keyboard.press('Escape')
  await sleep(800)
  // in the tray with the window closed
  const t = await s.tray()
  m.trayMb = t.mb; m.trayProcesses = t.processes
  m.errors = s.errors
  await s.close()
  console.log(JSON.stringify({ ...m, styles: undefined }))
  return m
}

// one Tauri start to "start button visible": ms from spawn to navigation start, DOM ready, load end, button
async function coldOnce(exe, dataDir) {
  const t0 = Date.now()
  const a = await launch(exe, { dataDir })
  let pid = null
  try {
    pid = a.child.pid
    const w = await a.page(isMain)
    await demo(w).waitFor({ state: 'visible', timeout: 60000 })
    const buttonMs = Date.now() - t0
    await sleep(300)
    const pt = await w.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return { origin: performance.timeOrigin, dom: n?.domContentLoadedEventEnd ?? null, load: n?.loadEventEnd ?? null } })
    return { navStartMs: pt.origin - t0, domReadyMs: pt.dom == null ? null : pt.origin + pt.dom - t0, loadEndMs: pt.load == null ? null : pt.origin + pt.load - t0, buttonMs }
  } finally {
    await a.close().catch(() => {})
    if (pid) killTree(pid)
  }
}
const coldMedian = (runs) => Object.fromEntries(['navStartMs', 'domReadyMs', 'loadEndMs', 'buttonMs'].map((k) => [k, r1(median(runs.map((r) => r[k])))]))

async function coldStart() {
  const out = {}
  console.log('--- cold start: warm profile, warm exe')
  const warmDir = mkdtempSync(join(tmpdir(), 'hibiq-perf-warm-'))
  writeFileSync(join(warmDir, 'shell.json'), JSON.stringify({ hotkeys: false, trayNote: true, closeToTray: true }))
  await coldOnce(EXE, warmDir) // throwaway: creates the profile and lets Defender see the exe
  const warm = []
  for (let i = 0; i < COLD_RUNS; i++) warm.push(await coldOnce(EXE, warmDir))
  out.warm = { runs: warm, median: coldMedian(warm) }
  console.log('--- cold start: fresh profile, same exe')
  const fresh = []
  for (let i = 0; i < COLD_RUNS; i++) fresh.push(await coldOnce(EXE, mkdtempSync(join(tmpdir(), 'hibiq-perf-fresh-'))))
  out.fresh = { runs: fresh, median: coldMedian(fresh) }
  console.log('--- cold start: new exe (copied each run) and fresh profile')
  const fresher = []
  for (let i = 0; i < COLD_RUNS; i++) {
    const dir = mkdtempSync(join(tmpdir(), 'hibiq-perf-newexe-'))
    const copy = join(dir, 'hibiq.exe')
    copyFileSync(EXE, copy)
    fresher.push(await coldOnce(copy, join(dir, 'data')))
  }
  out.newExe = { runs: fresher, median: coldMedian(fresher) }
  return out
}

const all = []
let cold = null
if (APPS.includes('tauri') && !process.argv.includes('--no-cold')) {
  try { cold = await coldStart(); writeFileSync(join(OUT, 'cold-start.json'), JSON.stringify(cold, null, 1)) } catch (e) { console.log(`cold start failed: ${e.stack}`) }
}
for (let run = 1; run <= RUNS; run++) {
  const order = run % 2 ? APPS : [...APPS].reverse() // alternate who goes first
  for (const kind of order) {
    try { all.push(await oneRun(kind, run)) } catch (e) { console.log(`run ${run} ${kind} failed: ${e.stack}`); all.push({ kind, run, failed: String(e) }) }
    writeFileSync(join(OUT, 'perf-raw.json'), JSON.stringify(all, null, 1))
    await sleep(3000)
  }
}

// sizes (files on disk)
const dirSize = (d) => readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirSize(join(d, e.name)) : statSync(join(d, e.name)).size), 0)
const mb = (b) => r1(b / 1048576)
const sizes = {}
const tInst = 'src-tauri/target/release/bundle/nsis/HibiQ_3.9.0_x64-setup.exe'
if (existsSync(tInst)) sizes.tauriInstallerMb = mb(statSync(tInst).size)
{ const inst = join(process.env.LOCALAPPDATA ?? '', 'HibiQ'); if (existsSync(inst)) sizes.tauriInstalledMb = mb(dirSize(inst)) } // read only
const eRel = join('..', '..', '..', 'release')
if (existsSync(join(eRel, 'HibiQ-Setup-3.6.1.exe'))) sizes.electronInstallerMb = mb(statSync(join(eRel, 'HibiQ-Setup-3.6.1.exe')).size)
if (existsSync(join(eRel, 'win-unpacked'))) sizes.electronInstalledMb = mb(dirSize(join(eRel, 'win-unpacked')))

// medians and the table
const pick = (kind, f) => median(all.filter((x) => x.kind === kind && !x.failed).map(f))
const rows = [
  ['Cold start: launch to page navigation (ms)', (x) => x.navStartMs, 'lower'],
  ['Cold start: launch to DOM ready (ms)', (x) => x.domReadyMs, 'lower'],
  ['Cold start: launch to page load end (ms)', (x) => x.loadEndMs, 'lower'],
  ['Cold start: first paint (ms; Electron hides it, window starts hidden)', (x) => x.fcpMs, 'lower'],
  ['Cold start: start button seen by the test (ms; Tauri side polls every 300 ms)', (x) => x.buttonSeenMs, 'lower'],
  ['RAM idle, start page (MB)', (x) => x.idleMb, 'lower'],
  ['RAM playing the demo (MB)', (x) => x.playMb, 'lower'],
  ['RAM after all 27 styles (MB)', (x) => x.afterStylesMb, 'lower'],
  ['RAM in the tray, window closed (MB)', (x) => x.trayMb, 'lower'],
  ['Processes playing', (x) => x.playProcesses, 'lower'],
  ['CPU idle, start page (% of one core)', (x) => x.idleCpuPct, 'lower'],
  ['CPU playing the demo, karaoke (% of one core)', (x) => x.playCpuPct, 'lower'],
  ...HEAVY.filter((h) => STYLES.includes(h)).map((h) => [`CPU ${h} (% of one core)`, (x) => x.styles?.[h]?.cpuPct, 'lower']),
  ...STYLES.map((id) => [`fps ${id}`, (x) => x.styles?.[id]?.fps, 'higher']),
  ...STYLES.map((id) => [`frame p95 ${id} (ms)`, (x) => x.styles?.[id]?.p95, 'lower']),
  ['Style switch, median of 8 (ms)', (x) => x.switchMs, 'lower'],
  ['Keyless search, shell call (ms)', (x) => x.searchCallMs, 'lower'],
  ['Keyless search, typed to the matching result row (ms)', (x) => x.searchSheetMs, 'lower'],
]
const coldRows = cold ? [['warm profile, warm exe (headline)', cold.warm], ['fresh profile', cold.fresh], ['new exe and fresh profile', cold.newExe]].map(([n, c]) => `| ${n} | ${c.median.navStartMs} | ${c.median.domReadyMs} | ${c.median.loadEndMs} | ${c.median.buttonMs} |`) : []
const coldMd = cold ? `\n## Tauri cold start, ms from launch (median of ${COLD_RUNS} each)\n\n| case | navigation start | DOM ready | load end | start button seen |\n|---|---|---|---|---|\n${coldRows.join('\n')}\n` : ''
const table = rows.map(([name, f, better]) => {
  const e = pick('electron', f), t = pick('tauri', f)
  const ratio = e != null && t != null && e > 0 && t > 0 ? (better === 'lower' ? e / t : t / e) : null
  return { name, electron: r1(e), tauri: r1(t), ratio: ratio == null ? null : Math.round(ratio * 100) / 100, better }
})
if (sizes.electronInstallerMb && sizes.tauriInstallerMb) table.push({ name: 'Installer (MB)', electron: sizes.electronInstallerMb, tauri: sizes.tauriInstallerMb, ratio: Math.round((sizes.electronInstallerMb / sizes.tauriInstallerMb) * 100) / 100, better: 'lower' })
if (sizes.electronInstalledMb && sizes.tauriInstalledMb) table.push({ name: 'Installed files (MB)', electron: sizes.electronInstalledMb, tauri: sizes.tauriInstalledMb, ratio: Math.round((sizes.electronInstalledMb / sizes.tauriInstalledMb) * 100) / 100, better: 'lower' })
const md = `# Performance, Electron vs Tauri (tests/rounds/perf-run.mjs, median of ${RUNS} runs, ${cpus().length} logical cores)\n\nRatio: how many times better Tauri is (above 1 means Tauri wins).\n\n| metric | Electron | Tauri | ratio |\n|---|---|---|---|\n${table.map((r) => `| ${r.name} | ${r.electron ?? 'n/a'} | ${r.tauri ?? 'n/a'} | ${r.ratio ?? 'n/a'} |`).join('\n')}\n${coldMd}`
// note: the Cold start rows above are fresh-profile starts (each run makes a new profile); the headline is the warm row below
writeFileSync(join(OUT, 'perf.json'), JSON.stringify({ runs: RUNS, cores: cpus().length, sizes, table, cold, raw: all }, null, 1))
writeFileSync(join(OUT, 'perf.md'), md)
console.log(md)
process.exit(0)
