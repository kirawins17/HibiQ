# Samples the screen where a visible test HibiQ window (not the owner's pid 7696) shows up. Output: one line per frame.
param([string]$Out, [int]$Seconds = 14)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class W { [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Rr, B; }
 [DllImport("user32.dll")] public static extern bool EnumWindows(EP p, IntPtr l); public delegate bool EP(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid); }
"@
New-Item -ItemType Directory -Force $Out | Out-Null
$sw = [Diagnostics.Stopwatch]::StartNew(); $n = 0; $first = $null
while ($sw.Elapsed.TotalSeconds -lt $Seconds) {
  $found = $null
  [W]::EnumWindows({ param($h, $l) $p = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$p); if ($p -ne 7696 -and [W]::IsWindowVisible($h)) { $pr = Get-Process -Id $p -EA SilentlyContinue; if ($pr -and $pr.ProcessName -eq 'hibiq') { $r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r); if (($r.Rr - $r.L) -gt 200) { $script:found = $r } } }; $true }, [IntPtr]::Zero) | Out-Null
  if ($found) {
    $w = $found.Rr - $found.L; $h = $found.B - $found.T
    $bmp = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($found.L, $found.T, 0, 0, $bmp.Size)
    $white = 0; $tot = 0; $sum = 0
    for ($y = 40; $y -lt $h - 8; $y += 24) { for ($x = 8; $x -lt $w - 8; $x += 24) { $c = $bmp.GetPixel($x, $y); $tot++; $sum += ($c.R + $c.G + $c.B) / 3; if ($c.R -gt 235 -and $c.G -gt 235 -and $c.B -gt 235) { $white++ } } }
    if ($null -eq $first) { $first = $sw.ElapsedMilliseconds }
    "{0}ms rect {1}x{2} meanLum {3:N1} whiteFrac {4:N3}" -f $sw.ElapsedMilliseconds, $w, $h, ($sum / $tot), ($white / $tot)
    if ($n -lt 25) { $bmp.Save("$Out\f{0:D2}.png" -f $n, [Drawing.Imaging.ImageFormat]::Png) }
    $n++; $g.Dispose(); $bmp.Dispose()
  }
  Start-Sleep -Milliseconds 30
}
"first-visible-at-ms $first frames $n"
