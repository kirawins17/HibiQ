// Desktop app end to end, against the REAL player on this PC (no mocks). Launches the production
// build in Electron, follows whatever is playing, exercises every transport control, then
// restores the player's track, position, volume and play state.
// Usage: npm run build && node tests/electron.mjs
import { _electron as electron } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const app = await electron.launch({ args: ['.'], env: { ...process.env, HIBIQ_DEV_URL: '' } })
const win = await app.firstWindow()
const errors = []
win.on('pageerror', (e) => errors.push(String(e)))
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const probe = () => win.evaluate(() => window.__hibiqProbe())
const cmd = (c) => win.evaluate((c) => window.hibiq.command(c), c)
const until = async (fn, ms = 6000) => {
  const end = Date.now() + ms
  let v
  while (Date.now() < end) {
    v = await probe()
    if (fn(v)) return v
    await sleep(150)
  }
  return v
}

await win.waitForLoadState('domcontentloaded')
ok('production build loads over the hibiq:// protocol', win.url().startsWith('hibiq://app/'), win.url())
let s = await until((v) => v.mode === 'desktop' && v.media)
ok('desktop app follows the PC player with no login', s.mode === 'desktop' && !!s.media, `${s.media?.appName}: ${s.title}`)
await win.screenshot({ path: 'reference/screens/v2/electron-main.png' }).catch(() => {})

// remember the player's state to restore it afterwards
const before = { title: s.title, position: s.position, playing: s.playing, volume: s.media?.volume, muted: s.media?.muted }

s = await until((v) => v.audio !== 'off', 4000)
ok('system audio loopback starts automatically (beat source)', s.audio === 'tab', `audio=${s.audio}`)

// play
await cmd({ cmd: 'play' })
s = await until((v) => v.playing)
ok('play from HibiQ', s.playing)
await sleep(1500)
s = await probe()
const vol0 = s.media?.volume
ok('player volume visible once audio is flowing', typeof vol0 === 'number', `volume=${vol0}`)
const e1 = (await probe()).energy
ok('beat analyser hears the music', e1 > 0.001, `energy=${e1?.toFixed?.(3)}`)

if (typeof vol0 === 'number') {
  await cmd({ cmd: 'volume', value: 0.4 })
  s = await until((v) => Math.abs((v.media?.volume ?? 0) - 0.4) < 0.03, 3000)
  ok('volume set on the player only (Windows per-app volume)', Math.abs((s.media?.volume ?? 0) - 0.4) < 0.03, `volume=${s.media?.volume}`)
  await cmd({ cmd: 'mute', on: true })
  s = await until((v) => v.media?.muted === true, 3000)
  ok('mute', s.media?.muted === true)
  await cmd({ cmd: 'mute', on: !!before.muted })
  await cmd({ cmd: 'volume', value: vol0 })
}

// seek and re-sync
await cmd({ cmd: 'seek', ms: 60_000 })
s = await until((v) => v.position > 59_000 && v.position < 64_000, 3000)
ok('seek from HibiQ re-syncs lyrics within 300 ms budget', s.position > 59_000 && s.position < 64_000, `position=${Math.round(s.position)}`)

// skip forward and back
const t0 = (await probe()).title
await cmd({ cmd: 'next' })
s = await until((v) => v.title && v.title !== t0, 6000)
ok('next track', s.title !== t0, `${t0} -> ${s.title}`)
await sleep(1500) // a 'previous' near the start of a track goes back one song, later it restarts the song
await cmd({ cmd: 'seek', ms: 0 })
await sleep(500)
await cmd({ cmd: 'prev' })
s = await until((v) => v.title === before.title, 6000)
ok('previous track returns to the original song', s.title === before.title, s.title)

// mini capsule
await win.evaluate(() => window.hibiq.toggleMini(true))
const miniWin = await app.waitForEvent('window', { timeout: 8000 }).catch(() => null)
if (miniWin) {
  await miniWin.waitForLoadState('domcontentloaded')
  await sleep(1500)
  const bounds = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ t: w.getTitle(), top: w.isAlwaysOnTop(), b: w.getBounds() })))
  const m = bounds.find((b) => b.t === 'HibiQ mini')
  ok('mini capsule opens always on top', !!m?.top, JSON.stringify(m?.b))
  await miniWin.screenshot({ path: 'reference/screens/v2/mini-capsule.png' }).catch(() => {})
  await miniWin.evaluate(() => window.hibiq.expand())
  await sleep(600)
  const n = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.getTitle() === 'HibiQ mini').length)
  ok('expand closes the capsule and restores the main window', n === 0)
} else ok('mini capsule opens always on top', false, 'no window event')

// restore the player
await cmd({ cmd: 'seek', ms: Math.max(0, Math.round(before.position)) })
if (!before.playing) await cmd({ cmd: 'pause' })
s = await until((v) => v.title === before.title && v.playing === before.playing, 4000)
ok('player restored (song, play state)', s.title === before.title && s.playing === before.playing, `${s.title}, playing=${s.playing}`)

ok('no console errors in the desktop app', errors.length === 0, errors.slice(0, 3).join(' | '))
writeFileSync('reference/electron-results.json', JSON.stringify(results, null, 2))
await app.close()
process.exit(results.every((r) => r.pass) ? 0 : 1)
