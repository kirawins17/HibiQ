// Stretch in the real exe at full screen size, then the game opened over it: frames are taken with PrintWindow
// (what Windows actually shows, stale or blocky tiles included) from our own test window only.
// Throwaway data, muted, bridge to other players off.   node tests/stretch-exe.mjs [exe] [outdir]
import { demo } from './_demo.mjs'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { winSetRect } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const out = resolve(process.argv[3] ?? 'reference/3.17/stretch-exe')
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-str-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
const errs = []; w.on('pageerror', (e) => errs.push(String(e)))
await w.evaluate(() => { const k = 'hibiq.settings'; const s = JSON.parse(localStorage.getItem(k) || '{"state":{},"version":6}'); s.state.style = 'stretch'; localStorage.setItem(k, JSON.stringify(s)) })
await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
winSetRect(app.child.pid, 'HibiQ', 0, 0, 1920, 1080)
await demo(w).click()
await sleep(3000)
ok(await w.locator('.stretch').count() === 1, 'Stretch is the style on screen')
ok(await w.locator('.str-frame').count() === 0, 'no red running-type frame of its own')

const shotPs = join(out, 'shot.ps1')
writeFileSync(shotPs, `param($pid0, $file)
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class PW2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(uint pid, string title) { IntPtr found = IntPtr.Zero; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() == title) { found = h; return false; } } return true; }, IntPtr.Zero); return found; }
}
"@
$h = [PW2]::Find([uint32]$pid0, 'HibiQ'); $r = New-Object PW2+RECT; [void][PW2]::GetClientRect($h, [ref]$r)
$b = New-Object Drawing.Bitmap ([Math]::Max(1, $r.R)), ([Math]::Max(1, $r.B)); $g = [Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
[void][PW2]::PrintWindow($h, $dc, 3); $g.ReleaseHdc($dc); $g.Dispose(); $b.Save($file, [Drawing.Imaging.ImageFormat]::Png); $b.Dispose()
`)
const grab = (name) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', shotPs, String(app.child.pid), join(out, name)])
// the demo plays on: a frame every 4 s catches a run of lines and their cuts
for (let i = 0; i < 6; i++) { await sleep(4000); grab(`line-${i}.png`) }
const off = await w.evaluate(() => [...document.querySelectorAll('.str-w')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 }).length)
ok(off === 0, 'no word of the line leaves the window')
// the game over Stretch
await w.mouse.move(960, 400)
await w.keyboard.press('g')
await sleep(2500)
ok(await w.locator('.game-frame').count() === 1, 'the game opens over Stretch')
// it flies by itself until the mouse moves: a frame every 1.5 s
await w.keyboard.down('ArrowRight')
for (let i = 1; i <= 8; i++) { await sleep(1500); grab(`game-${i}.png`) }
await w.keyboard.up('ArrowRight')
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
