// Memory waiting in the tray after the main window is closed (Electron relaunched itself to drop
// the page's memory; here closing the window should release WebView2 entirely).
import { execFileSync } from 'node:child_process'
import { launch, sleep } from './tauri-launch.mjs'
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => u.startsWith('http://tauri.localhost/'))
await w.waitForLoadState('load')
await sleep(5000)
void w.evaluate(() => window.__TAURI__.core.invoke('win_ctl', { action: 'close' })).catch(() => {})
await sleep(15000)
const out = execFileSync('powershell', ['-NoProfile', '-Command', `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = @(${app.child.pid}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$p = Get-Process -Id $ids -ErrorAction SilentlyContinue
'{0} processes, {1} MB' -f $p.Count, [math]::Round((($p | Measure-Object PrivateMemorySize64 -Sum).Sum) / 1MB)`], { encoding: 'utf8' })
console.log('in the tray after closing the window:', out.trim(), app.child.exitCode === null ? '(still running)' : '(exited)')
await app.close()
