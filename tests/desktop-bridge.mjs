// Desktop route end to end with a REAL Windows media session (no mocks): a media app plays the
// fixture WAV, the PowerShell bridge reads Windows media controls, the browser app follows.
// Run the dev server with HIBIQ_BRIDGE_APP=ZuneMusic (Windows Media Player) for this test;
// in normal use the bridge watches Spotify.
// Usage: node tests/desktop-bridge.mjs
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:5173'
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}

// control the player through the same Windows API (test only; the app itself is read-only)
const control = (action, arg = 0) =>
  execFileSync('powershell.exe', ['-NoProfile', '-Command', `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$m=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'})[0]
function A($o,$t){$x=$m.MakeGenericMethod($t).Invoke($null,@($o));$x.Wait();$x.Result}
$null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$T=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$s=(A ($T::RequestAsync()) $T).GetSessions()|?{$_.SourceAppUserModelId -match 'ZuneMusic'}|select -first 1
switch('${action}'){ 'pause'{$null=A ($s.TryPauseAsync()) ([bool])} 'play'{$null=A ($s.TryPlayAsync()) ([bool])} 'seek'{$null=A ($s.TryChangePlaybackPositionAsync([long](${arg}*10000))) ([bool])} 'pos'{ $tl=$s.GetTimelineProperties(); $p=$s.GetPlaybackInfo().PlaybackStatus.ToString(); $e=[DateTimeOffset]::FromUnixTimeMilliseconds(0); '{0},{1},{2},{3}' -f [math]::Round($tl.Position.TotalMilliseconds),[math]::Round(($tl.LastUpdatedTime-$e).TotalMilliseconds),$p,[math]::Round(([DateTimeOffset]::UtcNow-$e).TotalMilliseconds) } }
`], { encoding: 'utf8' }).trim()

/** Player position at the epoch instant PowerShell read it: [positionMs, epochMs]. */
const truth = () => {
  const [pos, upd, st, at] = control('pos').split(',').map((x, i) => (i === 2 ? x : Number(x)))
  return [st === 'Playing' ? pos + (at - upd) : pos, at]
}

const b = await chromium.launch({ args: ['--use-gl=angle'] })
const p = await b.newPage({ viewport: { width: 1280, height: 760 } })
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

control('seek', 1000)
control('play')
await p.goto(BASE)
await p.evaluate(() => localStorage.removeItem('hibiq.lastSource'))
await p.reload()
await p.getByRole('button', { name: 'Follow this PC' }).click()
await p.waitForFunction(() => /Local Tone/.test(document.querySelector('.status-title, .chip-title')?.textContent ?? ''), null, { timeout: 15000 })
ok('bridge starts on demand and the app picks up the playing track', true)
await p.screenshot({ path: 'reference/screens/desktop-bridge.png' })

const drift = async (n) => {
  const ds = []
  for (let i = 0; i < n; i++) {
    const [real, at] = truth()
    // ask the app where it thought playback was at that same wall-clock instant
    const app = await p.evaluate(async (at) => {
      const { clock } = await import('/src/core/clock.ts')
      return clock.position(performance.now() - (Date.now() - at))
    }, at)
    ds.push(Math.abs(app - real))
    await new Promise((r) => setTimeout(r, 300))
  }
  ds.sort((a, c) => a - c)
  return { p50: Math.round(ds[Math.floor(ds.length / 2)]), max: Math.round(ds.at(-1)) }
}
const d1 = await drift(8)
ok('follows the real player within 150 ms', d1.max < 150, JSON.stringify(d1))

control('pause')
await p.waitForTimeout(1200)
const paused = await p.evaluate(async () => {
  const { clock } = await import('/src/core/clock.ts')
  const a = clock.position()
  await new Promise((r) => setTimeout(r, 700))
  return Math.abs(clock.position() - a) < 1
})
ok('pause in the player freezes lyrics', paused)

control('seek', 20000)
control('play')
await p.waitForTimeout(1500)
const d2 = await drift(5)
ok('seek + resume in the player re-syncs within 150 ms', d2.max < 150, JSON.stringify(d2))

await p.reload()
await p.waitForFunction(() => /Local Tone/.test(document.querySelector('.status-title, .chip-title')?.textContent ?? ''), null, { timeout: 15000 })
ok('reload reconnects to the desktop source automatically', true)

ok('no console errors', errors.length === 0, errors.slice(0, 2).join(' | '))
writeFileSync('reference/desktop-bridge-results.json', JSON.stringify(results, null, 2))
await b.close()
process.exit(results.every((r) => r.pass) ? 0 : 1)
