// Bass + space with generated sound only, muted, in a plain browser. Nothing on this PC is captured:
//  1. the layers rendered offline: how long each room rings, how much bass is added, never above full scale
//  2. a generated WAV opened as the listener's own file: on from the menu, follows pauses and style changes
//  3. music in another app, with a stand-in for the shell's capture feeding made-up PCM through the real
//     worklet; a capture that cannot leave HibiQ out must switch the effect off
//  4. a YouTube song inside HibiQ: left alone, and the menu says so
// BASE=http://127.0.0.1:5491 node tests/bass-space.mjs [screenshot folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE, args } from './url.mjs'

const out = args[0]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what) }

/** four seconds on, two off: a plucked chord and a kick, 16-bit stereo */
function wav(seconds = 24, rate = 44100) {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40)
  for (let i = 0; i < n; i++) {
    const t = i / rate, beat = t % 0.5
    const v = t % 6 < 4 ? 0.16 * Math.exp(-beat * 6) * (Math.sin(2763 * t) + Math.sin(3481 * t) + Math.sin(4142 * t)) + 0.3 * Math.exp(-beat * 9) * Math.sin(377 * t) : 0
    b.writeInt16LE(v * 32767, 44 + i * 4); b.writeInt16LE(v * 32767, 46 + i * 4)
  }
  return b
}

const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.route((u) => u.hostname !== '127.0.0.1' && u.hostname !== 'localhost', (r) => r.abort()) // nothing leaves this PC
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke', startupIntro: false }, version: 5 })))
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })

// ---- 1
const m = await p.evaluate(async () => {
  const fx = await import('/src/core/soundfx.ts')
  const sr = 48000
  const render = async (secs, settings, fill) => {
    const c = new OfflineAudioContext(2, secs * sr, sr)
    const buf = c.createBuffer(2, secs * sr, sr)
    for (let ch = 0; ch < 2; ch++) fill(buf.getChannelData(ch), ch)
    const src = c.createBufferSource(); src.buffer = buf
    const l = fx.buildLayers(c, src, settings)
    l.out.connect(c.destination); src.start()
    return (await c.startRendering()).getChannelData(0)
  }
  const rms = (x, a, z) => { let s = 0; for (let i = a; i < z; i++) s += x[i] * x[i]; return Math.sqrt(s / (z - a)) }
  const rooms = {}
  for (const room of fx.ROOM_IDS) {
    // half a second of noise, then silence: how long until the room is 40 dB down
    const x = await render(8, { bass: 0, space: 1, room }, (d) => { for (let i = 0; i < sr / 2; i++) d[i] = (Math.random() - 0.5) * 0.4 })
    const w = sr / 20, top = Math.max(...Array.from({ length: 12 }, (_, k) => rms(x, k * w, (k + 1) * w)))
    let k = 10
    while (k < 158 && rms(x, k * w, (k + 1) * w) > top * 0.01) k++
    rooms[room] = { ring: +((k * w) / sr - 0.5).toFixed(2), level: +(20 * Math.log10(top / rms(Float32Array.from({ length: w }, () => (Math.random() - 0.5) * 0.4), 0, w))).toFixed(1) }
  }
  const sine = (d) => { for (let i = 0; i < d.length; i++) d[i] = 0.1 * Math.sin((2 * Math.PI * 60 * i) / sr) }
  const bass = {}
  for (const v of [0, 0.5, 1]) bass[v] = +(20 * Math.log10(1 + rms(await render(2, { bass: v, space: 0, room: 'hall' }, sine), sr, 2 * sr) / (0.1 / Math.SQRT2))).toFixed(1)
  const loud = await render(3, { bass: 1, space: 1, room: 'cathedral' }, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * 70 * i) / sr) > 0 ? 0.9 : -0.9 })
  return { rooms, bass, peak: +loud.reduce((a, v) => Math.max(a, Math.abs(v)), 0).toFixed(2) }
})
console.log(JSON.stringify(m))
const ring = Object.values(m.rooms).map((r) => r.ring)
check(ring.every((r, i) => !i || r > ring[i - 1] * 1.6), `each room rings clearly longer: ${ring.join(', ')} s to fall 40 dB`)
check(m.bass[0] < 0.2 && m.bass[0.5] > 2 && m.bass[1] > m.bass[0.5], `bass adds ${m.bass[0.5]} dB at half and ${m.bass[1]} dB at full`)
check(m.peak <= 1, `the added layer peaks at ${m.peak} on a full-scale square wave`)

// ---- 2
const st = () => p.evaluate(async () => { const { getFxStatus } = await import('/src/core/soundfx.ts'); return getFxStatus() })
const until = async (what, f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f(await st())) return check(true, what); await sleep(150) } check(false, `${what} (${JSON.stringify(await st())})`) }
const levels = () => p.evaluate(() => window.__hibiqFx?.levels())
const menu = async () => { await p.mouse.move(600, 300); await p.mouse.move(620, 310); await sleep(500); await p.locator('#menu-btn').click(); await sleep(1300); await p.locator('[role=tab]').nth(3).click(); await sleep(500) }
const close = async () => { await p.keyboard.press('Escape'); await sleep(1000) }
await demo(p).click({ timeout: 60000 })
await p.locator('input[type=file][accept*="audio"]').first().setInputFiles({ name: 'Made Up - Test Tone.wav', mimeType: 'audio/wav', buffer: wav() })
await p.waitForFunction(() => { const a = document.querySelector('audio'); return a && a.currentTime > 0.3 }, null, { timeout: 30000 })
await menu()
const sw = p.locator('#hibiq-menu [data-part="sound"] [role=switch]')
await sw.click()
await until('turns on over a local file', (s) => s.state === 'on' && s.mode === 'local' && s.hearing)
let top = 0
for (let i = 0; i < 12; i++) { top = Math.max(top, (await levels()).out); await sleep(80) }
check(top > 0.005, `a layer is coming out (${top.toFixed(3)} RMS)`)
if (out) await p.screenshot({ path: `${out}/menu-local.png` })
for (const r of ['Studio', 'Cathedral']) await p.locator('#hibiq-menu [data-part="sound"]').getByText(r, { exact: true }).first().click()
check(await p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.soundfx')).room === 'cathedral'), 'the room is remembered')
await close()
await p.evaluate(async () => { const { useSettings } = await import('/src/state/settings.ts'); useSettings.getState().setStyle('kinetic') })
await sleep(2500)
check((await st()).state === 'on', 'stays on when the style changes')

// ---- 3: the shell's capture, played by a stand-in
await p.evaluate(async () => {
  const { usePlayback } = await import('/src/state/playback.ts')
  document.querySelector('audio').pause()
  window.__heard = { starts: 0, stops: 0 }
  window.hibiq = { othersSound: async (cb) => {
    window.__heard.starts++
    let n = 0
    const t = setInterval(() => {
      const a = new Int16Array(960)
      for (let i = 0; i < 480; i++, n++) a[i * 2] = a[i * 2 + 1] = 6000 * Math.sin((2 * Math.PI * 80 * n) / 48000) * (1 + Math.sin(n / 9000)) * 0.5
      cb(window.__deaf ? new ArrayBuffer(0) : a.buffer)
    }, 10)
    return () => { window.__heard.stops++; clearInterval(t) }
  } }
  usePlayback.setState({ mode: 'desktop', playing: true })
})
await until('follows to music in another app', (s) => s.state === 'on' && s.mode === 'apps' && s.hearing)
await sleep(800)
check((await levels()).out > 0.005, 'a layer is coming out over the other app')
await p.evaluate(async () => { const { usePlayback } = await import('/src/state/playback.ts'); usePlayback.setState({ mode: 'mix', playing: true }) })
await until('lets go for a YouTube song inside HibiQ', (s) => s.state === 'off')
await sleep(500)
check(await p.evaluate(() => window.__heard.starts === 1 && window.__heard.stops === 1), 'the capture was started once and stopped once')
await menu()
const note = () => p.locator('#hibiq-menu .sfx-status').innerText()
check(/YouTube's own player/.test(await note()), 'the menu says why it cannot work on that song')
if (out) await p.screenshot({ path: `${out}/menu-youtube.png` })
await p.evaluate(async () => { window.__deaf = true; const { usePlayback } = await import('/src/state/playback.ts'); usePlayback.setState({ mode: 'desktop', playing: true }) })
await until('a capture that would hear HibiQ is refused', (s) => s.state === 'error')
check(/would not let HibiQ hear/.test(await note()) && (await sw.getAttribute('aria-checked')) === 'false', 'it says so and the switch is off')
check(!errs.length, `no page errors ${errs.slice(0, 2).join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
