// DJMIZ on the listener's own files, measured on the sound itself: two made-up songs with clicks at
// known places are blended by the real decks, the output is recorded, and the distance between their
// clicks during the blend is read back.
//   URL=http://127.0.0.1:5342 node tests/djmiz-files.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://127.0.0.1:5342'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
async function run(name, bpmA, bpmB, how = '') {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }) // the music folder is there on a Mac only
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, startupIntro: false }, version: 6 }))
    const real = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...r) {
      if (to instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext) && !this.tap) {
        this.tap = this.context.createScriptProcessor(4096, 2, 1)
        this.tap.onaudioprocess = (e) => (window.rec ??= []).push([this.context.sampleRate, e.inputBuffer.getChannelData(0).slice()])
        real.call(this, this.tap)
        real.call(this.tap, to)
      }
      return real.call(this, to, ...r)
    }
  })
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__hibiqFiles, null, { timeout: 60000 })
  await p.evaluate(([A, B]) => {
    const wav = (bpm, first, tone) => {
      const rate = 44100, secs = 60, quiet = 14, d = new Int16Array(rate * secs)
      const beat = 60 / bpm
      for (let n = 0, t = first; t < secs - 0.2; t = first + ++n * beat) {
        const g = (n % 4 ? 0.5 : 0.8) * (t < 10 || t > secs - quiet ? 0.5 : 1), s = Math.round(t * rate)
        for (let i = 0; i < 4000; i++) d[s + i] += 14000 * g * Math.sin((2 * Math.PI * 60 * i) / rate) * Math.exp(-i / 1200)
        for (let i = 0; i < 500; i++) d[s + i] += 9000 * Math.sin((2 * Math.PI * tone * i) / rate) * Math.exp(-i / 120)
      }
      const h = new DataView(new ArrayBuffer(44)), w = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)))
      w(0, 'RIFF'); h.setUint32(4, 36 + d.byteLength, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, d.byteLength, true)
      return [h.buffer, d.buffer]
    }
    window.__hibiqFiles.folder.setState({ folder: 'test', files: [new File(wav(A, 0.31, 3000), 'Ann - First.wav'), new File(wav(B, 0.17, 7000), 'Bob - Second.wav')] })
  }, [bpmA, bpmB])
  await p.waitForFunction(() => window.__hibiqFiles.state().known === 2, null, { timeout: 30000 })
  const facts = await p.evaluate(() => window.__hibiqFiles.state().songs.map((s) => ({ t: s.title, bpm: s.facts?.bpm })))
  ok(Math.abs(facts[0].bpm / bpmA - 1) < 0.003 && Math.abs(facts[1].bpm / bpmB - 1) < 0.003, `${name}: learnt ${JSON.stringify(facts)}`)
  await p.evaluate(() => window.__hibiqFiles.playSong(window.__hibiqFiles.state().songs[0]))
  await p.waitForFunction(() => window.__hibiqFiles.mix(), null, { timeout: 10000 })
  const mix = await p.evaluate(() => { const m = window.__hibiqFiles.mix(); window.__hibiqFiles.seek(m.at - 5000); return m })
  if (how === 'pause') {
    // a second into the blend: pause, wait, go on. It has to find a later bar and line up again
    await p.waitForFunction(() => window.__hibiqFiles.state().blending, null, { timeout: 15000 })
    await p.waitForTimeout(1000)
    await p.evaluate(() => window.__playback && window.__hibiqFiles.toggle())
    await p.waitForTimeout(700)
    ok(await p.evaluate(() => window.__hibiqFiles.decks().every((d) => d.paused)), `${name}: pause stops both songs`)
    await p.evaluate(() => { window.__hibiqMixEvents = []; window.__hibiqFiles.toggle() })
  }
  if (how === 'off') {
    await p.waitForFunction(() => window.__hibiqFiles.state().blending, null, { timeout: 15000 })
    await p.evaluate(async () => (await import('/src/state/settings.ts')).useSettings.getState().setGlobal({ djMix: false }))
    await p.waitForTimeout(1500)
    const s = await p.evaluate(() => ({ d: window.__hibiqFiles.decks(), mix: window.__hibiqFiles.mix(), b: window.__hibiqFiles.state().blending }))
    ok(!s.mix && !s.b && s.d.filter((d) => !d.paused).length === 1 && s.d.find((d) => !d.paused).gain > 0.95, `${name}: DJMIZ off in a blend leaves one song at full volume, and nothing planned`)
    return p.close()
  }
  await p.evaluate(() => (window.rec = []))
  await p.waitForFunction(() => window.__hibiqFiles.state().blending || window.__hibiqFiles.state().now.title === 'Second', null, { timeout: 15000 })
  await p.waitForFunction(() => window.__hibiqFiles.state().now?.title === 'Second' && !window.__hibiqFiles.state().blending, null, { timeout: 30000 })
  await p.waitForTimeout(800)
  const got = await p.evaluate(() => {
    const rate = window.rec[0][0]
    const x = Float32Array.from(window.rec.flatMap(([, d]) => [...d]))
    const peaks = (f) => {
      // energy at one tone in 2 ms steps
      const hop = Math.round(rate * 0.002), n = hop * 2, e = []
      for (let s = 0; s + n < x.length; s += hop) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = (2 * Math.PI * f * i) / rate; re += x[s + i] * Math.cos(w); im += x[s + i] * Math.sin(w) } e.push(Math.hypot(re, im)) }
      const top = Math.max(...e), out = []
      for (let i = 1; i < e.length - 1; i++) if (e[i] > top * 0.12 && e[i] >= e[i - 1] && e[i] > e[i + 1] && (!out.length || i * 2 - out.at(-1) > 120)) out.push(i * 2)
      return out
    }
    const a = peaks(3000), b2 = peaks(7000)
    const both = b2.map((t) => a.reduce((m, y) => (Math.abs(y - t) < Math.abs(m) ? y - t : m), 1e9)).filter((d) => Math.abs(d) < 200)
    return { a: a.length, b: b2.length, both, peak: x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), log: (window.__hibiqMixEvents ?? []).filter((e) => /file|bass/.test(e.type)), track: window.__playback?.getState().track?.title }
  })
  console.log(name, JSON.stringify({ mix, ...got }))
  ok(got.track === 'Second', `${name}: the screen shows the new song`)
  if (mix.matched) {
    // the browser's pitch-preserving stretch moves sound in grains, about 9 ms either way; two hits under 30 ms apart are heard as one
    const far = got.both.map(Math.abs).sort((x, y) => x - y)
    ok(far.length >= 8 && far[Math.floor(far.length * 0.9)] <= 30, `${name}: ${far.length} beats heard together, 9 in 10 within ${far[Math.floor(far.length * 0.9)]} ms` + ` (${got.both.join(' ')}; steered to ${got.log[0]?.offBeat})`)
    ok(got.log.some((e) => e.type === 'bass-swap'), `${name}: the bass changed hands`)
    const rate = await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 8200)); return window.__hibiqFiles.decks().find((d) => !d.paused)?.rate })
    ok(rate === 1, `${name}: the new song is back at its own speed (${rate})`)
  }
  ok(got.peak <= 1, `${name}: no clipping (peak ${got.peak.toFixed(2)})`)
  ok(!errors.length, `${name}: no page errors ${errors.join(' | ')}`)
  await p.close()
}
await Promise.all([run('120 into 124', 120, 124), run('100 into 97', 100, 97), run('120 into 90', 120, 90)])
await Promise.all([run('paused in the blend', 120, 124, 'pause'), run('switched off', 120, 124, 'off')])
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
