// Memory of the Tauri build, measured like the Electron baseline: the sum of PrivateMemorySize64
// over the app's process and all its descendants (the msedgewebview2 processes), after 60 s idle
// on the start page and again after 60 s of a YouTube song playing (muted).
//   node tests/tauri-mem.mjs [path\to\hibiq.exe]
import { execFileSync } from 'node:child_process'
import { launch, sleep } from './tauri-launch.mjs'

const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const ps = (pid) => `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, CommandLine
$ids = @(${pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$p = Get-Process -Id $ids -ErrorAction SilentlyContinue
if ($env:MEM_DETAIL) { foreach ($x in $p) { $cl = ($all | Where-Object ProcessId -eq $x.Id).CommandLine; $ty = if ($cl -match '--type=([\\w-]+)') { $matches[1] } else { $x.ProcessName }; $ex = if ($cl -match '--utility-sub-type=([\\w.]+)') { $matches[1] } else { '' }; [Console]::Error.WriteLine(('{0,6} MB {1} {2}' -f [math]::Round($x.PrivateMemorySize64/1MB), $ty, $ex)) } }
'{0} {1}' -f $p.Count, (($p | Measure-Object PrivateMemorySize64 -Sum).Sum)`
const measure = (pid) => {
  const [n, bytes] = execFileSync('powershell', ['-NoProfile', '-Command', ps(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim().split(' ').map(Number)
  return { processes: n, mb: Math.round(bytes / 1048576) }
}

// MEM_ELECTRON=1: the same run on the repo's Electron build (fresh temp profile), for a like-for-like baseline
let app, w, pid
if (process.env.MEM_ELECTRON) {
  const { _electron } = await import('playwright')
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const e = await _electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-emem-'))], env: { ...process.env, HIBIQ_BRIDGE_APP: 'no-such-player' } })
  w = await e.firstWindow()
  pid = e.process().pid
  app = { close: () => e.close() }
} else {
  app = await launch(exe)
  w = await app.page((u) => u.startsWith('http://tauri.localhost/'))
  pid = app.child.pid
}
await w.waitForLoadState('load')
await sleep(60_000)
const idle = measure(pid)
console.log('idle (60 s on the start page):', idle)
await w.mouse.move(700, 300)
await w.keyboard.press('/')
await w.locator('.sp-sheet input[role=combobox]').waitFor()
await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 })
await sleep(1500)
await w.getByRole('option').first().click()
await sleep(60_000)
let t = 0
for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) t = await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0)
const playing = measure(pid)
console.log(`playing (60 s, video at ${t.toFixed(0)} s):`, playing)
await app.close()
