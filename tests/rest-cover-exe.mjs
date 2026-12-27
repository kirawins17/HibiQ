// The resting cover in the real exe: minimized, the page shows still liquid silver with the Q; restored, the first
// frames on screen are that silver window (never a flash of the app), then the venom drains and the app is
// back. Frames are taken with PrintWindow from our own test window only, so nothing else on screen is read.
//   node tests/rest-cover-exe.mjs [exe] [outdir]
import { demo } from './_demo.mjs'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { winInfo, winSetRect } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const out = resolve(process.argv[3] ?? mkdtempSync(join(tmpdir(), 'hibiq-rest-frames-'))) // a fresh folder: old frames were counted with the new ones
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-rest-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
winSetRect(app.child.pid, 'HibiQ', 80, 60, 1296, 839)
await demo(w).click()
await sleep(5000)

// a watcher that waits for the window to come back from minimized, then takes frames for 2.4 s
const ps = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class PW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(uint pid, string title) { IntPtr found = IntPtr.Zero; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() == title) { found = h; return false; } } return true; }, IntPtr.Zero); return found; }
}
"@
$h = [PW]::Find(${app.child.pid}, 'HibiQ')
$t = [Diagnostics.Stopwatch]::StartNew(); while (-not [PW]::IsIconic($h) -and $t.ElapsedMilliseconds -lt 20000) { Start-Sleep -Milliseconds 20 }
while ([PW]::IsIconic($h) -and $t.ElapsedMilliseconds -lt 60000) { Start-Sleep -Milliseconds 5 }
$s = [Diagnostics.Stopwatch]::StartNew(); $i = 0
while ($s.ElapsedMilliseconds -lt 2400) {
  $r = New-Object PW+RECT; [void][PW]::GetClientRect($h, [ref]$r)
  $b = New-Object Drawing.Bitmap ([Math]::Max(1, $r.R)), ([Math]::Max(1, $r.B)); $g = [Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
  [void][PW]::PrintWindow($h, $dc, 3); $g.ReleaseHdc($dc); $g.Dispose()
  $b.Save(('${out.replace(/\\/g, '/')}/f{0:d3}-{1:d4}.png' -f $i, $s.ElapsedMilliseconds), [Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); $i++
}
"frames $i"`], { stdio: ['ignore', 'pipe', 'inherit'] })
let said = ''; ps.stdout.on('data', (d) => (said += d))
const done = new Promise((r) => ps.on('exit', r))
await sleep(1500)

await w.evaluate(() => window.__TAURI__.core.invoke('win_ctl', { action: 'minimize' }))
await sleep(2500)
ok(winInfo(app.child.pid, 'HibiQ').iconic === true, 'minimized')
const resting = await Promise.race([w.evaluate(() => document.querySelector('.rest-cover')?.getAttribute('data-phase') ?? 'none'), sleep(3000).then(() => 'no answer (page resting)')])
console.log('     while minimized the cover reads:', resting)
ok(resting === 'rest' || resting.startsWith('no answer'), 'resting: the silver cover is up, or the page is not drawing at all')

winSetRect(app.child.pid, 'HibiQ', 80, 60, 1296, 839)
await done
console.log('    ', said.trim())
await sleep(500)
ok(await w.evaluate(() => !document.querySelector('.rest-cover')), 'the cover has played away and is gone')
ok(await w.evaluate(() => !document.documentElement.hasAttribute('data-rest')), 'and the YouTube tile is back at its own layer')
// the app must not show between the still cover and the drain: the picture's top left corner stays silver for the first frames
const px = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -AssemblyName System.Drawing; Get-ChildItem '${out.replace(/\\/g, '/')}' | Where-Object Name -match '^f00[0-3]-' | Sort-Object Name | ForEach-Object { $b = [Drawing.Bitmap]::new($_.FullName); $c = $b.GetPixel(60, 60); $b.Dispose(); [int](($c.R + $c.G + $c.B) / 3) }`]).toString().trim().split(/\s+/).map(Number)
ok(px.length === 4 && px.every((v) => v > 120), `no flash of the app as the drain starts (brightness ${px.join(', ')})`)
console.log('frames in', out, readdirSync(out).length)
await app.close()
console.log(bad ? `${bad} FAILED` : 'checks done; now look at the frames'); process.exit(bad ? 1 : 0)
