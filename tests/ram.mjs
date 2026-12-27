// How much memory HibiQ really holds, the way Task Manager counts it (private working set of the app and its pages),
// style by style in the real app: one style at a time, and back to the first to see what stays behind.
//   node tests/ram.mjs <exe> [styles] [packs folder]      throwaway data, muted, never the installed app
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, styles = 'aurora,ascii,koi,karaoke', packs = 'release/packs'] = process.argv.slice(2)
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-ram-'))
cpSync(packs, join(dataDir, 'packs'), { recursive: true })
const ps = (pid) => `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$ws = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess, WorkingSetPrivate | ForEach-Object { $ws[[int]$_.IDProcess] = $_.WorkingSetPrivate }
foreach ($x in $ids) { $cl = ($all | Where-Object ProcessId -eq $x).CommandLine; $ty = if ($cl -match '--type=([\\w-]+)') { $matches[1] } elseif ($x -eq ${pid}) { 'app' } else { 'browser' }; '{0}={1}' -f $ty, $ws[[int]$x] }`
// a covered window is paused by Windows' own occlusion check, which would make it look small
const port = (Number(process.env.HIBIQ_TEST_PORT_BASE) || 9300) + Math.floor(Math.random() * 90)
const env = { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio --autoplay-policy=no-user-gesture-required --disable-features=CalculateNativeWinOcclusion ${process.env.RAM_ARGS ?? ''}` }
const app = await launch(exe, { dataDir, port, env }), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const take = (name) => {
  const by = {}
  for (const l of execFileSync('powershell', ['-NoProfile', '-Command', ps(app.child.pid)], { encoding: 'utf8' }).trim().split(/\r?\n/)) { const [k, v] = l.split('='); by[k] = (by[k] ?? 0) + Number(v) / 1048576 }
  const sum = Object.values(by).reduce((a, b) => a + b, 0)
  console.log(name.padEnd(16), `${sum.toFixed(0).padStart(5)} MB  `, Object.entries(by).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  '))
  return sum
}
let top = 0
try {
  const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await w.evaluate(() => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) })
  await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 30000 }); await sleep(5000)
  if (!process.env.RAM_SMALL) { await w.locator('#hibiq-caption [title=Maximize]').click({ force: true }).catch(() => {}); await sleep(1500) }
  console.log('size', JSON.stringify(await w.evaluate(() => [innerWidth, innerHeight])))
  take('start page')
  if (process.env.RAM_PROBE) for (const sel of process.env.RAM_PROBE.split('|')) {
    if (sel === 'blank') { await w.goto('about:blank'); await sleep(6000); take('an empty page'); await app.close(); process.exit(0) }
    await w.evaluate((s) => document.querySelectorAll(s).forEach((e) => { e.style.setProperty('display', 'none', 'important') }), sel); await sleep(4000); take('without ' + sel)
  }
  await demo(w).click(); await sleep(6000)
  top = take('karaoke first')
  for (const id of styles.split(',')) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), id)
    await sleep(600); await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 20000 }).catch(() => console.log('  the loader stayed up')); await sleep(Number(process.env.RAM_WAIT) || 12000) // the clean-up comes 5 s after it stands and takes 3
    if (process.env.RAM_TIDY) { // what one more clean-up gives, and how much of it comes back
      take(id + ' before'); await w.evaluate(() => window.hibiq.tidy()); await sleep(4000); take(id + ' +4 s'); await sleep(12000)
    }
    top = Math.max(top, take(id))
  }
  if (process.env.RAM_GAMES) { // the two games, open and after leaving
    await w.evaluate(() => { localStorage.setItem('vespera.gfx', 'medium'); window.__hibiqSetStyle('ipod') }); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(4000); await w.locator('.ipod-menu').click()
    await w.waitForFunction(() => { const x = document.querySelector('.world iframe')?.contentWindow; return x?.vespera?.on && x.document.querySelector('#start').classList.contains('off') }, null, { timeout: 60000 }); await sleep(4000); take('Vespera +4 s'); await sleep(16000); top = Math.max(top, take('Vespera +20 s'))
    await w.keyboard.press('Escape'); await sleep(400); await w.keyboard.press('Escape'); await w.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 10000 }); await sleep(8000); take('Vespera left')
    await w.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(9000); await w.keyboard.press('g'); await w.waitForFunction(() => document.querySelector('.game-frame')?.contentWindow?.dusk?.ready, null, { timeout: 60000 }); await sleep(10000); top = Math.max(top, take('F-67 Sim')); await w.keyboard.press('Escape'); await sleep(9000); take('F-67 Sim left')
    await w.keyboard.press('g'); await sleep(400); console.log('the flight again: longest frame', await w.evaluate(() => new Promise((r) => { const v = document.querySelector('.game-frame').contentWindow; let l = performance.now(), m = 0; const t0 = l, f = () => { const n = performance.now(); m = Math.max(m, n - l); l = n; n - t0 < 4000 ? v.requestAnimationFrame(f) : r(Math.round(m)) }; v.requestAnimationFrame(f) })), 'ms'); await w.keyboard.press('Escape'); await sleep(2500)
  }
  if (process.env.RAM_SONG) { // a real song in the in-app YouTube player (muted), and whether it creeps up
    await w.mouse.move(700, 300); await w.keyboard.press('/'); await w.locator('.sp-sheet input[role=combobox]').waitFor()
    await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially(process.env.RAM_SONG, { delay: 40 }); await sleep(2500)
    await w.getByRole('option').first().click()
    const t0 = Date.now()
    for (const s of process.env.RAM_TIDY ? [15] : process.env.RAM_LONG ? [15, 40, 55, 85, 100, 130, 175] : [15, 45, 90]) {
      await sleep(Math.max(0, t0 + s * 1000 - Date.now()))
      let at = 0
      for (const f of w.frames()) if (/youtube/.test(f.url())) at = Math.max(at, await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0))
      top = Math.max(top, take(`song at ${at.toFixed(0)} s`))
    }
    if (process.env.RAM_TIDY) { // does a clean-up in the middle of a song hold the music up?
      const yt = w.frames().find((f) => /youtube\.com\/embed|youtube-nocookie/.test(f.url()))
      const run = yt.evaluate(() => new Promise((res) => { const v = document.querySelector('video'), t0 = performance.now(), at = v.currentTime; let stalls = 0, off = 0; v.addEventListener('waiting', () => stalls++); const i = setInterval(() => { off = Math.max(off, (performance.now() - t0) / 1000 - (v.currentTime - at)); if (performance.now() - t0 > 12000) { clearInterval(i); res({ stalls, 'most behind, ms': Math.round(off * 1000), paused: v.paused }) } }, 50) }))
      await sleep(3000); await w.evaluate(() => window.hibiq.tidy()); console.log('music during a clean-up', JSON.stringify(await run)); take('song, tidied')
      await sleep(20000); take('20 s later')
    }
  }
} finally { await app.close() }
console.log(`most: ${top.toFixed(0)} MB`)
process.exit(top < 500 ? 0 : 1)
