// The native now-playing reader (src-tauri/src/smtc.rs) against the PowerShell one it replaced, on the
// same Windows media session: a muted browser playing silence with a made-up title. Nothing real is
// read or controlled: both are filtered to that browser's session id, which is printed first.
//   node tests/bridge-native.mjs [exe]
import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { treeStats } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

// 10 s of silence, looped, with media session details Windows picks up
const wav = (() => {
  const rate = 8000, n = rate * 10, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  return 'data:audio/wav;base64,' + b.toString('base64')
})()
const browser = await chromium.launch({ headless: false, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--window-position=-2400,-2400'] })
const page = await browser.newPage()
await page.setContent('<audio id=a loop></audio>')
await page.evaluate(async ([src, withCover]) => {
  const a = document.getElementById('a'); a.src = src; await a.play()
  // BRIDGE_COVER=1: the page also sets a cover (a plain red square), as music sites do
  const artwork = []
  if (withCover) { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#c0182b'; g.fillRect(0, 0, 300, 300); artwork.push({ src: c.toDataURL('image/png'), sizes: '300x300', type: 'image/png' }) }
  navigator.mediaSession.metadata = new MediaMetadata({ title: 'Bridge test tone', artist: 'HibiQ test', album: 'Silence', artwork })
  navigator.mediaSession.playbackState = 'playing'
  navigator.mediaSession.setActionHandler('pause', () => { a.pause(); navigator.mediaSession.playbackState = 'paused'; window.__paused = true })
  navigator.mediaSession.setActionHandler('play', () => { a.play(); navigator.mediaSession.playbackState = 'playing' })
}, [wav, !!process.env.BRIDGE_COVER])
await sleep(2500)

// which session id that browser has: ids only, nothing about other players
const ids = execFileSync('powershell', ['-NoProfile', '-Command', `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$t = $m.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]).Invoke($null, @([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync())); $t.Wait()
$t.Result.GetSessions() | % { $_.SourceAppUserModelId }`], { encoding: 'utf8' }).trim().split(/\r?\n/)
const mine = ids.find((x) => /chrom/i.test(x) && !/^chrome$/i.test(x)) ?? ids.find((x) => /chrom/i.test(x))
console.log('sessions on this PC:', ids.length, '| the test browser:', mine)
ok(!!mine, 'the test browser shows up as a Windows media session')
if (!mine) { await browser.close(); process.exit(1) }
const only = mine.replace(/[\\^$.*+?()[\]{}|]/g, '.')

// the old reader, once
// (its stdin stays open: closed, it would stop before its first line)
const old = await new Promise((done, fail) => {
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/smtc-bridge.ps1', '-App', only], { stdio: ['pipe', 'pipe', 'inherit'] })
  let buf = ''
  const t0 = Date.now()
  ps.stdout.on('data', (d) => {
    buf += d
    // its cover comes a little after the title: wait for a line with one, or 8 s
    const lines = buf.split(/\r?\n/).filter((l) => l.includes('"app":true'))
    const withArt = lines.find((l) => l.includes('"art":"data:'))
    if (withArt || (lines.length && Date.now() - t0 > 8000)) { ps.kill(); done(JSON.parse(withArt ?? lines.at(-1))) }
  })
  setTimeout(() => { ps.kill(); fail(new Error('no line from PowerShell: ' + buf.slice(0, 200))) }, 20000)
})

// the new one, inside the exe
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-br-')), env: { HIBIQ_BRIDGE_APP: mine } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
const got = await w.evaluate(async () => {
  const lines = []
  const off = window.hibiq.onNowPlaying((l) => lines.push(l))
  for (let i = 0; i < 40 && !lines.some((l) => l.includes('"app":true')); i++) await new Promise((r) => setTimeout(r, 250))
  off()
  return lines
})
const now = JSON.parse(got.filter((l) => l.includes('"app":true')).pop() ?? '{}')
for (const k of ['ok', 'app', 'appId', 'appName', 'title', 'artist', 'album', 'albumArtist', 'playing', 'status', 'rate', 'shuffle', 'repeat']) ok(JSON.stringify(now[k]) === JSON.stringify(old[k]), `${k}: native ${JSON.stringify(now[k])}, PowerShell ${JSON.stringify(old[k])}`)
const sorted = (o) => JSON.stringify(Object.fromEntries(Object.entries(o ?? {}).sort()))
ok(sorted(now.controls) === sorted(old.controls), `controls the same: ${JSON.stringify(now.controls)}`)
ok(typeof now.positionMs === 'number' && typeof now.durationMs === 'number' && Math.abs(now.updatedAt - old.updatedAt) < 15000, `timeline: ${now.positionMs} of ${now.durationMs} ms`)
if (now.art) writeFileSync(process.env.ART_OUT ?? 'reference/3.16/bridge-art.png', Buffer.from(now.art.split(',')[1], 'base64'))
// the old reader never got a cover out of a browser; the native one passes the page's cover on and
// drops the browser's own logo when the page has none
if (process.env.BRIDGE_COVER) ok(/^data:image\//.test(now.art ?? ''), `the page's cover comes through (${(now.art ?? '').length} characters; PowerShell gave ${(old.art ?? '').length})`)
else ok(now.art === null, `no cover on the page: no cover sent, not the browser's logo (${(now.art ?? 'none').slice(0, 24)})`)

// a command reaches the browser, a bad one never does: only ever sent to the test tone's own session
if (now.title !== 'Bridge test tone') { console.log('FAIL not following the test tone; no commands sent'); await app.close(); await browser.close(); process.exit(1) }
const acks = await w.evaluate(async () => [await window.hibiq.command({ cmd: 'pause' }), await window.hibiq.command({ cmd: 'rm -rf' })])
await sleep(1500)
ok(acks[0] === true && acks[1] === false, 'pause accepted, a made-up command refused')
ok(await page.evaluate(() => window.__paused === true), 'the pause reached the browser through Windows')
const after = await w.evaluate(async () => {
  const lines = []
  const off = window.hibiq.onNowPlaying((l) => lines.push(l))
  await new Promise((r) => setTimeout(r, 1500)); off(); return lines.map((l) => JSON.parse(l)).filter((x) => x.app).pop()
})
ok(after && after.playing === false && after.status === 'Paused', `and the next line says Paused (${after?.status})`)

// the whole HibiQ process tree, with the reader running
const s = treeStats(app.child.pid)
const ps = execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "ParentProcessId=${app.child.pid}" | ? Name -eq 'powershell.exe').Count`], { encoding: 'utf8' }).trim()
ok(ps === '0', `no PowerShell child under HibiQ (${ps})`)
console.log(`     HibiQ tree: ${s.processes} processes, ${s.mb} MB`)
await app.close(); await browser.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
