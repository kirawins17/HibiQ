// Win32 helpers for the Tauri round tests: find a window of OUR test process by pid and title, move
// or size it, and read its state (rect, client size, topmost, minimized). Only ever touches windows
// owned by the pid passed in, so the owner's installed HibiQ is never affected.
import { execFileSync } from 'node:child_process'

const TYPE = `
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class HW {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(uint pid, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() == title) { found = h; return false; } } return true; }, IntPtr.Zero);
    return found;
  }
  public static string Info(IntPtr h) {
    RECT r, c; GetWindowRect(h, out r); GetClientRect(h, out c);
    int ex = GetWindowLong(h, -20);
    return "{\\"found\\":true,\\"x\\":" + r.L + ",\\"y\\":" + r.T + ",\\"w\\":" + (r.R - r.L) + ",\\"h\\":" + (r.B - r.T) + ",\\"cw\\":" + c.R + ",\\"ch\\":" + c.B + ",\\"topmost\\":" + ((ex & 8) != 0 ? "true" : "false") + ",\\"visible\\":" + (IsWindowVisible(h) ? "true" : "false") + ",\\"iconic\\":" + (IsIconic(h) ? "true" : "false") + ",\\"zoomed\\":" + (IsZoomed(h) ? "true" : "false") + "}";
  }
}
"@
`

function run(body) {
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', TYPE + body], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const line = out.trim().split(/\r?\n/).pop()
  try { return JSON.parse(line) } catch { return { found: false, raw: out.trim() } }
}

/** state of the window titled `title` owned by `pid` */
export function winInfo(pid, title) {
  return run(`$h = [HW]::Find(${Number(pid)}, '${title.replace(/'/g, "''")}'); if ($h -eq [IntPtr]::Zero) { '{"found":false}' } else { [HW]::Info($h) }`)
}

/** move and size (physical pixels; outer frame) the window titled `title` owned by `pid` */
export function winSetRect(pid, title, x, y, w, h) {
  return run(`$h = [HW]::Find(${Number(pid)}, '${title.replace(/'/g, "''")}'); if ($h -eq [IntPtr]::Zero) { '{"found":false}' } else { if ([HW]::IsZoomed($h) -or [HW]::IsIconic($h)) { [void][HW]::ShowWindow($h, 9) }; [void][HW]::SetWindowPos($h, [IntPtr]::Zero, ${x | 0}, ${y | 0}, ${w | 0}, ${h | 0}, 0x14); Start-Sleep -Milliseconds 150; [HW]::Info($h) }`)
}

/** move only (keeps size, z-order) */
export function winMove(pid, title, x, y) {
  return run(`$h = [HW]::Find(${Number(pid)}, '${title.replace(/'/g, "''")}'); if ($h -eq [IntPtr]::Zero) { '{"found":false}' } else { [void][HW]::SetWindowPos($h, [IntPtr]::Zero, ${x | 0}, ${y | 0}, 0, 0, 0x15); Start-Sleep -Milliseconds 150; [HW]::Info($h) }`)
}

/** process tree of `pid`: count, private MB, total CPU seconds */
export function treeStats(pid) {
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
$all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
$ids = @(${Number(pid)}); $i = 0
while ($i -lt $ids.Count) { $ids += @($all | Where-Object ParentProcessId -eq $ids[$i] | ForEach-Object ProcessId); $i++ }
$p = Get-Process -Id $ids -ErrorAction SilentlyContinue
$cpu = 0; foreach ($x in $p) { try { $cpu += $x.TotalProcessorTime.TotalSeconds } catch {} }
'{0} {1} {2}' -f $p.Count, (($p | Measure-Object PrivateMemorySize64 -Sum).Sum), $cpu`], { encoding: 'utf8' }).trim()
  const [n, bytes, cpu] = out.split(/\s+/).map(Number)
  return { processes: n, mb: Math.round(bytes / 1048576), cpuSec: cpu }
}

/** processes whose command line contains `needle` (for Electron's relaunch into the tray) */
export function statsByCmdline(needle) {
  const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
$n = '${needle.replace(/'/g, "''")}'
$ids = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($n) } | ForEach-Object ProcessId)
$p = if ($ids.Count) { Get-Process -Id $ids -ErrorAction SilentlyContinue } else { @() }
'{0} {1} {2}' -f @($p).Count, ((@($p) | Measure-Object PrivateMemorySize64 -Sum).Sum + 0), ($ids -join ',')`], { encoding: 'utf8' }).trim()
  const [n, bytes, ids] = out.split(/\s+/)
  return { processes: Number(n), mb: Math.round(Number(bytes) / 1048576), pids: (ids ?? '').split(',').filter(Boolean).map(Number) }
}

/** kill a process tree we started (never by name) */
export function killTree(pid) {
  try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }) } catch { /* already gone */ }
}
