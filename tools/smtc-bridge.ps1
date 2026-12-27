# HibiQ desktop bridge (Windows). Since 3.16 the app reads this natively (src-tauri/src/smtc.rs); this
# script is kept as the reference the native reader is tested against (tests/bridge-native.mjs).
# Reads Windows media controls (SMTC): whichever player is playing (Spotify, YouTube Music in a
# browser, Apple Music, Media Player...), and writes one JSON line to stdout on change plus a
# 2 s heartbeat. Reads newline-delimited JSON commands from stdin. Only the fixed verbs below
# are accepted; nothing from stdin is ever evaluated. No network access.
param([int]$IntervalMs = 200, [switch]$Once, [string]$App = '')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
namespace GlowAudio {
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator { int EnumAudioEndpoints(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 { int GetAudioSessionControl(); int GetSimpleAudioVolume(); [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e); }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, out IAudioSessionControl2 s); }
  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int a0(); int a1(); int a2(); int a3(); int a4(); int a5(); int a6(); int a7(); int a8();
    int b0(); int b1(); [PreserveSig] int GetProcessId(out uint pid);
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float v, ref Guid ctx); [PreserveSig] int GetMasterVolume(out float v);
    [PreserveSig] int SetMute(bool m, ref Guid ctx); [PreserveSig] int GetMute(out bool m);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}

  public static class Vol {
    static List<ISimpleAudioVolume> Find(string token) {
      var list = new List<ISimpleAudioVolume>();
      if (string.IsNullOrEmpty(token)) return list;
      var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      IMMDevice dev; if (en.GetDefaultAudioEndpoint(0, 1, out dev) != 0) return list;
      var iid = typeof(IAudioSessionManager2).GUID; object o;
      if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return list;
      IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se);
      int n; se.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 s; se.GetSession(i, out s); uint pid; s.GetProcessId(out pid);
        if (pid == 0) continue;
        string name; try { name = Process.GetProcessById((int)pid).ProcessName; } catch { continue; }
        // HibiQ itself plays through msedgewebview2: turning Edge down must not turn HibiQ down
        if (name.StartsWith("msedgewebview2", StringComparison.OrdinalIgnoreCase)) continue;
        if (name.IndexOf(token, StringComparison.OrdinalIgnoreCase) >= 0) list.Add((ISimpleAudioVolume)s);
      }
      return list;
    }
    // returns [volume 0..1, muted 0/1] or null when the player has no audio session yet
    public static float[] Get(string token) {
      foreach (var v in Find(token)) { float f; bool m; v.GetMasterVolume(out f); v.GetMute(out m); return new float[] { f, m ? 1f : 0f }; }
      return null;
    }
    public static int Set(string token, float vol) { var g = Guid.Empty; int c = 0; foreach (var v in Find(token)) { v.SetMasterVolume(Math.Max(0f, Math.Min(1f, vol)), ref g); c++; } return c; }
    public static int Mute(string token, bool m) { var g = Guid.Empty; int c = 0; foreach (var v in Find(token)) { v.SetMute(m, ref g); c++; } return c; }
  }
}
'@

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Await($op, [Type]$type) {
  $t = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $t.Wait(-1) | Out-Null
  $t.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime]
$mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$propsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$mgr = Await ($mgrType::RequestAsync()) $mgrType
$epoch = [DateTimeOffset]::FromUnixTimeMilliseconds(0)

# Friendly names and the process-name token used to find the player's audio session.
function Get-AppInfo([string]$id) {
  $map = @(
    @('Spotify', 'Spotify', 'spotify'), @('ZuneMusic', 'Media Player', 'Microsoft.Media.Player'),
    @('AppleMusic', 'Apple Music', 'AppleMusic'), @('msedge', 'Edge', 'msedge'), @('MSEdge', 'Edge', 'msedge'),
    @('Chrome', 'Chrome', 'chrome'), @('firefox', 'Firefox', 'firefox'), @('Brave', 'Brave', 'brave'),
    @('Opera', 'Opera', 'opera'), @('vlc', 'VLC', 'vlc'), @('foobar', 'foobar2000', 'foobar2000'),
    @('Tidal', 'TIDAL', 'tidal'), @('Deezer', 'Deezer', 'deezer'), @('Amazon', 'Amazon Music', 'amazon')
  )
  foreach ($m in $map) { if ($id -match $m[0]) { return @{ name = $m[1]; proc = $m[2] } } }
  $tok = ($id -replace '\.exe$', '' -split '[_!\\]')[0]
  return @{ name = $tok; proc = $tok }
}

# HibiQ's own sound (the YouTube player, Drive's video) also shows up in Windows as a player. In the
# Tauri build Windows names it after WebView2's process.
$OwnApp = 'hibiq|^msedgewebview2'
function Pick-Session {
  $script:playingApps = 0
  # never follow HibiQ itself: Drive's video and engine sound show up in Windows as a player, and
  # reading that as the song restarted the drive in another city
  $all = @($mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -notmatch $OwnApp })
  if ($App) { $all = @($all | Where-Object { $_.SourceAppUserModelId -match $App }) }
  if (-not $all.Count) { return $null }
  $playing = @($all | Where-Object { $_.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing' })
  $script:playingApps = @($playing | ForEach-Object { $_.SourceAppUserModelId } | Select-Object -Unique).Count
  # chosen with "repick": held while that app plays (Changing is a song change), then dropped
  if ($script:pin) {
    $pinned = $all | Where-Object { $_.SourceAppUserModelId -eq $script:pin -and $_.GetPlaybackInfo().PlaybackStatus.ToString() -match '^(Playing|Changing)$' } | Select-Object -First 1
    if ($pinned) { return $pinned }
    $script:pin = $null
  }
  if ($playing.Count) {
    $cur = $mgr.GetCurrentSession()
    $pref = $playing | Where-Object { $cur -and $_.SourceAppUserModelId -eq $cur.SourceAppUserModelId } | Select-Object -First 1
    if ($pref) { return $pref }
    return $playing[0]
  }
  # nothing playing: stick with the last one we followed, so pausing doesn't jump to another app
  if ($script:lastId) {
    $same = $all | Where-Object { $_.SourceAppUserModelId -eq $script:lastId } | Select-Object -First 1
    if ($same) { return $same }
  }
  $cur = $mgr.GetCurrentSession()
  if ($cur -and ($all | Where-Object { $_.SourceAppUserModelId -eq $cur.SourceAppUserModelId })) { return $cur }
  return $all[0]
}

function Get-Art($props) {
  try {
    if (-not $props.Thumbnail) { return $null }
    $stream = Await ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    $ms = New-Object System.IO.MemoryStream
    $net.CopyTo($ms)
    $type = if ($stream.ContentType) { $stream.ContentType } else { 'image/jpeg' }
    return "data:$type;base64," + [Convert]::ToBase64String($ms.ToArray())
  } catch { return $null }
}

# HibiQ is about to play a song itself: fade out and pause every other player, then put each one's
# volume back so it is not silent when the owner presses play there again.
function Invoke-Hush {
  $others = @($mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -notmatch $OwnApp -and $_.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing' })
  if ($App) { $others = @($others | Where-Object { $_.SourceAppUserModelId -match $App }) }
  if (-not $others.Count) { return 'ok' }
  $fades = @($others | ForEach-Object {
    $p = (Get-AppInfo $_.SourceAppUserModelId).proc
    $v = [GlowAudio.Vol]::Get($p)
    @{ session = $_; proc = $p; vol = $(if ($v) { $v[0] } else { $null }) }
  })
  try {
    foreach ($step in 11..0) {
      foreach ($f in $fades) { if ($null -ne $f.vol) { $null = [GlowAudio.Vol]::Set($f.proc, [float]($f.vol * [math]::Pow($step / 12, 1.4))) } }
      Start-Sleep -Milliseconds 70
    }
    foreach ($f in $fades) { try { $null = Await ($f.session.TryPauseAsync()) ([bool]) } catch { } }
    Start-Sleep -Milliseconds 350
  } finally {
    foreach ($f in $fades) { if ($null -ne $f.vol) { $null = [GlowAudio.Vol]::Set($f.proc, [float]$f.vol) } }
  }
  return 'ok'
}

# Follow the next app that is playing, in Windows' order. Nothing in any app changes.
function Invoke-Repick {
  $ids = @($mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -notmatch $OwnApp -and $_.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing' } | ForEach-Object { $_.SourceAppUserModelId })
  if ($App) { $ids = @($ids | Where-Object { $_ -match $App }) }
  $ids = @($ids | Select-Object -Unique)
  if ($ids.Count -lt 2) { return 'refused' }
  $i = [array]::IndexOf($ids, $script:lastId)
  $script:pin = $ids[($i + 1) % $ids.Count]
  return 'ok'
}

function Invoke-Command([string]$line, $session, $info) {
  if (-not $line.Trim()) { return $null }
  try { $c = $line | ConvertFrom-Json } catch { return 'bad-json' }
  if ([string]$c.cmd -eq 'hush') { return Invoke-Hush }
  if ([string]$c.cmd -eq 'repick') { return Invoke-Repick }
  if (-not $session) { return 'no-session' }
  $ok = $true
  switch ([string]$c.cmd) {
    'play'    { $ok = Await ($session.TryPlayAsync()) ([bool]) }
    'pause'   { $ok = Await ($session.TryPauseAsync()) ([bool]) }
    'toggle'  { $ok = Await ($session.TryTogglePlayPauseAsync()) ([bool]) }
    'next'    { $ok = Await ($session.TrySkipNextAsync()) ([bool]) }
    'prev'    { $ok = Await ($session.TrySkipPreviousAsync()) ([bool]) }
    'seek'    { $ms = [long][double]$c.ms; if ($ms -lt 0) { $ms = 0 }; $ok = Await ($session.TryChangePlaybackPositionAsync($ms * 10000)) ([bool]) }
    'shuffle' { $ok = Await ($session.TryChangeShuffleActiveAsync([bool]$c.on)) ([bool]) }
    'repeat'  {
      $mode = switch ([string]$c.mode) { 'track' { 'Track' } 'list' { 'List' } default { 'None' } }
      $ok = Await ($session.TryChangeAutoRepeatModeAsync([Windows.Media.MediaPlaybackAutoRepeatMode]::$mode)) ([bool])
    }
    'volume'  { $ok = [GlowAudio.Vol]::Set($info.proc, [float][double]$c.value) -gt 0 }
    'mute'    { $ok = [GlowAudio.Vol]::Mute($info.proc, [bool]$c.on) -gt 0 }
    default   { return 'unknown-command' }
  }
  if ($ok) { return 'ok' } else { return 'refused' }
}

$stdin = [System.IO.StreamReader]::new([Console]::OpenStandardInput())
$pending = $stdin.ReadLineAsync()
$lastKey = ''; $lastTrack = ''; $art = $null; $artAt = [DateTime]::MinValue; $lastBeat = [DateTime]::MinValue
$script:lastId = $null
$script:pin = $null
$volAt = [DateTime]::MinValue; $vol = $null

while ($true) {
  $out = $null; $session = $null; $info = $null
  try {
    $session = Pick-Session
    if (-not $session) {
      $out = [ordered]@{ ok = $true; app = $false }
    } else {
      $id = $session.SourceAppUserModelId
      $script:lastId = $id
      $info = Get-AppInfo $id
      $props = Await ($session.TryGetMediaPropertiesAsync()) $propsType
      $tl = $session.GetTimelineProperties()
      $pb = $session.GetPlaybackInfo()
      $ctl = $pb.Controls
      $trackKey = "$id|$($props.Title)|$($props.Artist)|$($props.AlbumTitle)"
      if ($trackKey -ne $lastTrack) { $lastTrack = $trackKey; $art = Get-Art $props; $artAt = [DateTime]::UtcNow }
      elseif (-not $art -and ([DateTime]::UtcNow - $artAt).TotalMilliseconds -gt 2000) { $art = Get-Art $props; $artAt = [DateTime]::UtcNow } # some players (Edge, YouTube Music) publish the cover after the title
      if (([DateTime]::UtcNow - $volAt).TotalMilliseconds -gt 400) { $vol = [GlowAudio.Vol]::Get($info.proc); $volAt = [DateTime]::UtcNow }
      $out = [ordered]@{
        ok = $true; app = $true; appId = $id; appName = $info.name
        title = $props.Title; artist = $props.Artist; album = $props.AlbumTitle; albumArtist = $props.AlbumArtist
        playing = ($pb.PlaybackStatus.ToString() -eq 'Playing'); status = $pb.PlaybackStatus.ToString(); playingApps = $script:playingApps
        rate = $(if ($pb.PlaybackRate) { [double]$pb.PlaybackRate } else { 1 })
        shuffle = $(if ($null -ne $pb.IsShuffleActive) { [bool]$pb.IsShuffleActive } else { $null })
        repeat = $(if ($null -ne $pb.AutoRepeatMode) { $pb.AutoRepeatMode.ToString().ToLower() } else { $null })
        positionMs = [math]::Round($tl.Position.TotalMilliseconds)
        durationMs = [math]::Round(($tl.EndTime - $tl.StartTime).TotalMilliseconds)
        updatedAt = [math]::Round(($tl.LastUpdatedTime - $epoch).TotalMilliseconds)
        controls = [ordered]@{ play = $ctl.IsPlayEnabled; pause = $ctl.IsPauseEnabled; next = $ctl.IsNextEnabled; prev = $ctl.IsPreviousEnabled
          seek = $ctl.IsPlaybackPositionEnabled; shuffle = $ctl.IsShuffleEnabled; repeat = $ctl.IsRepeatEnabled }
        volume = $(if ($vol) { [math]::Round($vol[0], 3) } else { $null })
        muted = $(if ($vol) { $vol[1] -gt 0 } else { $null })
        art = $art
      }
    }
  } catch {
    $out = [ordered]@{ ok = $false; error = $_.Exception.Message }
  }

  if ($pending.IsCompleted) {
    $line = $pending.Result
    if ($null -eq $line) { break } # parent closed stdin: exit
    $res = Invoke-Command $line $session $info
    if ($res) { [Console]::Out.WriteLine((@{ ack = $res } | ConvertTo-Json -Compress)) }
    $pending = $stdin.ReadLineAsync()
    $volAt = [DateTime]::MinValue # re-read volume right after a change
    $lastKey = '' # force a fresh state line
  }

  $key = ($out.GetEnumerator() | Where-Object { $_.Key -ne 'art' -and $_.Key -ne 'controls' } | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join ';'
  $now = [DateTime]::UtcNow
  if ($key -ne $lastKey -or ($now - $lastBeat).TotalMilliseconds -gt 2000) {
    $out['now'] = [math]::Round(([DateTimeOffset]::UtcNow - $epoch).TotalMilliseconds)
    [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
    [Console]::Out.Flush()
    $lastKey = $key; $lastBeat = $now
  }
  if ($Once) { break }
  Start-Sleep -Milliseconds $IntervalMs
}
