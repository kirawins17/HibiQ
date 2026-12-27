// 3.8 Cast, page side, with a pretend shell and a pretend speaker (nothing on the network is touched):
// the panel's wording per source, and a file that stays in step with the speaker.
//   URL=http://localhost:5341 node tests/cast-panel.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
export function tone(seconds = 60, rate = 8000) {
  const n = seconds * rate
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 440 * 6.283) * 3000), 44 + i * 2)
  return b
}
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => {
  localStorage.setItem('hibiq.lastSource', 'desktop')
  const none = () => () => {}
  const sp = (window.__sp = { on: false, at: 0, since: 0, playing: false, vol: 0.4, log: [], lag: 900 })
  const now = () => sp.at + (sp.playing ? (performance.now() - sp.since) / 1000 : 0)
  const say = () => sp.on && sp.cb({ state: sp.playing ? 'playing' : 'paused', at: now() })
  sp.now = now
  setInterval(say, 1000)
  window.hibiq = {
    shell: true, onNowPlaying: (cb) => { window.__np = cb; return () => {} }, command: async () => true, toggleMini() {}, expand() {}, publishStyles() {}, onShell: none,
    castFind: async () => { await new Promise((r) => setTimeout(r, 900)); return [{ id: 'k', name: 'Kitchen', model: 'Google Home Mini' }] },
    castStart: async (id, bytes, o, cb) => {
      sp.log.push(`start ${o.mime} ${bytes.length}`); sp.cb = cb; cb({ volume: sp.vol })
      setTimeout(() => cb({ state: 'buffering', at: 0 }), 300)
      setTimeout(() => { sp.on = true; sp.at = o.at; sp.since = performance.now(); sp.playing = o.play; say() }, sp.lag)
    },
    // 3.9: HibiQ's own sound, live; the stand-in plays 1.2 s behind what it is handed
    castLive: async (id, o, cb) => {
      sp.log.push(`live ${o.title}`); sp.cb = cb; cb({ volume: sp.vol })
      const t0 = performance.now()
      sp.live = setInterval(() => { const s = (performance.now() - t0) / 1000; cb(s < 1.3 ? { state: 'buffering' } : { state: 'playing', at: s - 1.2, served: s }) }, 500)
    },
    castCmd: (c, v) => {
      if (c === 'stop') clearInterval(sp.live)
      sp.log.push(v === undefined ? c : `${c} ${(+v).toFixed(1)}`)
      setTimeout(() => {
        if (c === 'stop') return void (sp.on = false)
        if (c === 'volume') return sp.cb({ volume: v })
        sp.at = c === 'seek' ? v : now(); sp.since = performance.now()
        if (c === 'play') sp.playing = true
        if (c === 'pause') sp.playing = false
        say()
      }, 250)
    },
  }
})
await p.goto(process.env.URL ?? 'http://localhost:5341')
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
const open = async () => { await p.mouse.move(683, 720); await p.waitForTimeout(300); await p.getByRole('button', { name: 'More controls' }).click(); await p.waitForTimeout(600); await p.locator('.fan-item', { hasText: /Cast to|^On / }).click() }
const text = () => p.locator('.dlg.cast').innerText()

// YouTube
await p.evaluate(() => window.__hibiqSearch.playNow({ videoId: 'OiC1rgCPmUQ', title: 'Dance The Night', artist: 'Dua Lipa', rawTitle: 'Dance The Night', channel: 'Dua Lipa', thumb: 'https://i.ytimg.com/vi/OiC1rgCPmUQ/mqdefault.jpg', durationMs: 177000 }))
await p.waitForTimeout(2500)
await open(); await p.waitForTimeout(300)
await p.screenshot({ path: `${OUT}/cast-looking.png` })
await p.waitForSelector('.cast-row'); await p.waitForTimeout(400)
await p.screenshot({ path: `${OUT}/cast-youtube.png` })
ok(!/comes from YouTube/.test(await text()) && !(await p.locator('.cast-row').isDisabled()) && /Cast what's playing/.test(await text()), 'YouTube (3.9): the speaker offers "Cast what\'s playing"')
await p.locator('.cast-row').click()
await p.waitForFunction(() => /Lyrics wait/.test(document.querySelector('.cast-delay')?.textContent ?? ''), null, { timeout: 8000 })
ok(/Lyrics wait 1\.[0-4] s/.test(await text()) && (await p.evaluate(() => window.__sp.log)).includes('live Dance The Night'), `live: it casts the song and the lyrics wait for the speaker (${/Lyrics wait [\d.]+ s/.exec(await text())?.[0]})`)
await p.screenshot({ path: `${OUT}/cast-live.png` })
await p.locator('.cast-row.on').click()
await p.waitForTimeout(400)
// an own file
// (3.9: for a YouTube song the panel offers the live cast, not the file button, so the file is opened directly)
await p.keyboard.press('Escape')
await p.locator('input[type=file]').first().setInputFiles({ name: 'Test Artist - Test Tone.wav', mimeType: 'audio/wav', buffer: tone(60) })
await p.waitForFunction(() => window.__playback.getState().mode === 'local', null, { timeout: 15000 })
await p.waitForTimeout(1500)
await open(); await p.waitForSelector('.cast-row:not(:disabled)'); await p.waitForTimeout(400)
await p.screenshot({ path: `${OUT}/cast-file.png` })
const el = () => p.evaluate(() => { const a = document.querySelector('audio'); return { at: a.currentTime, paused: a.paused, muted: a.muted, sp: window.__sp.now(), playing: window.__sp.playing, log: window.__sp.log } })
await p.locator('.cast-row').click(); await p.waitForTimeout(500)
let s = await el()
ok(s.paused && s.muted && s.log.some((x) => x.startsWith('start audio/wav')), 'it waits, silent, until the speaker has the song')
await p.waitForTimeout(3500)
s = await el()
ok(!s.paused && s.muted && Math.abs(s.at - s.sp) < 0.35, `then runs along with it (${(s.at - s.sp).toFixed(2)} s apart)`)
ok(!s.log.some((x) => /^(play|pause|seek)/.test(x)), 'and its own moves are not sent back to the speaker')
await p.screenshot({ path: `${OUT}/cast-on.png` })
await p.getByRole('button', { name: 'Done' }).click(); await p.waitForTimeout(500)
await p.keyboard.press('Space'); await p.waitForTimeout(2500)
s = await el()
ok(s.paused && !s.playing && s.log.at(-1) === 'pause', 'pause reaches the speaker')
await p.keyboard.press('Space'); await p.waitForTimeout(2500)
s = await el()
ok(!s.paused && s.playing, 'play reaches the speaker')
await p.evaluate(() => { document.querySelector('audio').currentTime = 30 }); await p.waitForTimeout(3500)
s = await el()
ok(s.log.filter((x) => x.startsWith('seek')).length === 1 && s.at > 30 && Math.abs(s.at - s.sp) < 0.35, `a jump reaches it once, and both stay together (${(s.at - s.sp).toFixed(2)} s apart)`)
await p.evaluate(() => { const x = window.__sp; x.at = x.now() + 5; x.since = performance.now() }); await p.waitForTimeout(1600)
s = await el()
ok(Math.abs(s.at - s.sp) < 0.35, 'when the speaker moves by itself, the page follows')
await open(); await p.waitForTimeout(700)
await p.locator('.cast-row.on').click(); await p.waitForTimeout(700)
s = await el()
ok(s.paused && !s.muted && s.log.at(-1) === 'stop', 'stop: back on this PC, paused, with its sound')
await p.screenshot({ path: `${OUT}/cast-after.png` })
ok(!errors.length, `no page errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
process.exit(bad ? 1 : 0)
