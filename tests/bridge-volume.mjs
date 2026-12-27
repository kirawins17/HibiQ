// Volume, mute and hush through the native reader, against nothing but a copy of the test browser renamed
// hibiqvoltest.exe, playing digital silence. Before any command, the script checks that the Windows media
// session it follows is that copy and no other: if the id is not unique it stops without sending anything.
//   node tests/bridge-volume.mjs <copy of chrome-win64 with chrome.exe renamed voltestplayer3170.exe> [exe]
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [dir, exe = 'src-tauri/target/release/hibiq.exe'] = process.argv.slice(2)
const NAME = 'voltestplayer3170'   // not "hibiq...": the reader ignores anything with HibiQ's name (is_own)
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

// 10 s of digital silence, looped: a real audio session that makes no sound
const wav = (() => {
  const rate = 8000, n = rate * 10, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  return 'data:audio/wav;base64,' + b.toString('base64')
})()
const browser = await chromium.launch({ executablePath: join(dir, `${NAME}.exe`), headless: false, args: ['--autoplay-policy=no-user-gesture-required', '--window-position=-2400,-2400'] })
const page = await browser.newPage()
await page.setContent('<audio id=a loop></audio>')
await page.evaluate(async (src) => {
  const a = document.getElementById('a'); a.src = src; await a.play()
  navigator.mediaSession.metadata = new MediaMetadata({ title: 'Bridge volume tone', artist: 'HibiQ test', album: 'Silence' })
  navigator.mediaSession.playbackState = 'playing'
  navigator.mediaSession.setActionHandler('pause', () => { a.pause(); navigator.mediaSession.playbackState = 'paused'; window.__paused = true })
  navigator.mediaSession.setActionHandler('play', () => { a.play(); navigator.mediaSession.playbackState = 'playing' })
}, wav)
await sleep(2500)

// the session ids on this PC (ids only), and the one that is the renamed copy
const ids = execFileSync('powershell', ['-NoProfile', '-Command', `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$m = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$t = $m.MakeGenericMethod([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]).Invoke($null, @([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync())); $t.Wait()
$t.Result.GetSessions() | % { $_.SourceAppUserModelId }`], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean)
const mine = ids.filter((x) => x.toLowerCase().includes(NAME))
console.log('sessions on this PC:', ids.length, '| ids of the renamed copy:', mine)
if (mine.length !== 1) { console.log(`STOP the renamed copy is not one unique session (${mine.length}); nothing sent`); await browser.close(); process.exit(2) }

const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-vol-')), env: { HIBIQ_BRIDGE_APP: NAME } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
const last = () => w.evaluate(async () => {
  const lines = []
  const off = window.hibiq.onNowPlaying((l) => lines.push(l))
  await new Promise((r) => setTimeout(r, 2600)); off()
  return lines.map((l) => JSON.parse(l)).filter((x) => x.app).pop() ?? null
})
let first = null
for (let i = 0; i < 8 && !(first && first.title); i++) first = await last()
if (!first || first.title !== 'Bridge volume tone' || !String(first.appId).toLowerCase().includes(NAME)) {
  console.log(`STOP the reader follows ${first?.appId} / ${first?.title}, not the renamed copy; nothing sent`); await app.close(); await browser.close(); process.exit(2)
}
ok(typeof first.volume === 'number', `the copy's volume is read (${first.volume}, muted ${first.muted})`)
const start = first.volume
const send = (c) => w.evaluate((c) => window.hibiq.command(c), c)

ok(await send({ cmd: 'volume', value: 0.37 }), 'volume 0.37 accepted')
let now = await last(); ok(Math.abs(now.volume - 0.37) < 0.01, `and the copy's session is at ${now.volume}`)
ok(await send({ cmd: 'mute', on: true }), 'mute accepted')
now = await last(); ok(now.muted === true, 'and the copy is muted')
ok(await send({ cmd: 'mute', on: false }), 'unmute accepted')
now = await last(); ok(now.muted === false, 'and it is not')
await send({ cmd: 'volume', value: start })
now = await last(); ok(Math.abs(now.volume - start) < 0.01, `volume back to ${start}`)

// hush: fade the other player down, pause it, give its volume back
const t0 = Date.now()
ok(await send({ cmd: 'hush' }), 'hush accepted')
// the ack comes at once; the fade (12 steps, 70 ms apart) and the pause follow on the reader's thread
let took = 0
for (let i = 0; i < 40 && !took; i++) { await sleep(100); if (await page.evaluate(() => window.__paused === true)) took = Date.now() - t0 }
ok(took > 600, `the copy was faded, then paused ${took} ms after the hush`)
now = await last(); ok(Math.abs(now.volume - start) < 0.01 && now.playing === false, `and its volume is given back (${now.volume}), paused`)

await app.close(); await browser.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
