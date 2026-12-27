// 3.12 mix, full transitions on the real, official, visible YouTube player (muted browser) and a
// local file made here. Records every volume and seek call sent to the two players, the gate edges,
// the beat-roll jumps and HibiQ's own scheduled sounds, and checks their timing.
//   npx vite --port 5361   (with HIBIQ_BRIDGE_APP=no-such-player)
//   URL=http://localhost:5361 CHANNEL=msedge node tests/mix-transition.mjs [out.json]
// The page cannot reach the now-playing bridge (blocked below), so no other player is ever touched.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
const URL_ = process.env.URL ?? 'http://localhost:5361'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const S = [
  yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000),
  yt('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran', 263000), yt('fHI8X4OXluQ', 'Blinding Lights', 'The Weeknd', 200000),
  yt('kJQP7kiw5Fk', 'Despacito', 'Luis Fonsi', 282000), yt('60ItHLz5WEA', 'Faded', 'Alan Walker', 212000), yt('RgKAFK5djSk', 'See You Again', 'Wiz Khalifa', 237000),
]
const TECH = (process.env.TECH ?? 'stutterOut,beatRoll,scratchCut,riserDrop,beatBlend').split(',')
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => {
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: false, startupIntro: false }, version: 5 }))
  window.__hibiqEndlessResolve = async () => null
})
await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
const report = { transitions: [], local: null }

await p.evaluate(async ([songs, techs]) => {
  const { layout } = await import('/src/core/djplan.ts')
  let n = 0
  window.__hibiqPlan = (a, b2) => layout(techs[n++ % techs.length], { outBpm: a || 100, inBpm: b2 || a || 100, outGenre: 'Pop', inGenre: 'Pop', outKey: { pc: 9, minor: true } })
  const s = window.__hibiqSearch
  s.addToQueue(songs[0])
  for (const x of songs.slice(1)) s.addToQueue(x)
}, [S.slice(0, TECH.length + 1), TECH])

for (const tech of TECH) {
  await p.waitForFunction(() => window.__hibiqSearch.plan() && window.__hibiqSearch.spare()?.getPlayerState() === 2, null, { timeout: 90000 }).catch(() => {})
  const planned = await p.evaluate(() => {
    const g = window.__hibiqSearch; const pl = g.plan()
    if (!pl) return null
    window.__hibiqMixEvents = []
    window.__calls = []
    const note = (who, y) => {
      for (const k of ['setVolume', 'seekTo', 'playVideo', 'pauseVideo']) {
        const f = (y.__real ??= {})[k] ??= y[k].bind(y)
        y[k] = (...a) => { window.__calls.push({ at: Math.round(performance.now()), who, k, v: a[0] }); return f(...a) }
      }
    }
    note('out', g.active()); note('in', g.spare())
    window.__pos = []
    clearInterval(window.__posT)
    const out = g.active(); const inc = g.spare()
    window.__posT = setInterval(() => window.__pos.push([Math.round(performance.now()), +(out.getCurrentTime() ?? 0).toFixed(2), out.getPlayerState(), +(inc.getCurrentTime() ?? 0).toFixed(2), inc.getPlayerState()]), 25)
    pl.at = g.active().getCurrentTime() * 1000 + 1500
    return { technique: pl.tx.technique, bpm: pl.bpm, beat: pl.tx.beat, tail: pl.tx.tail, fade: pl.tx.fade, enter: pl.enter, index: window.__hibiqSearchPlayer.getState().index }
  })
  if (!planned) { ok(false, `${tech}: no plan`); break }
  await p.waitForFunction((i) => { const s = window.__hibiqSearchPlayer.getState(); return s.index > i && s.blend.phase !== 'blending' }, planned.index, { timeout: 60000 }).catch(() => {})
  await p.waitForTimeout(400) // YouTube reports the last volume a moment late
  const r = await p.evaluate(() => { clearInterval(window.__posT); const s = window.__hibiqSearchPlayer.getState(); return { events: window.__hibiqMixEvents, calls: window.__calls, pos: window.__pos, index: s.index, vol: window.__hibiqSearch.active().getVolume(), want: s.volume, state: window.__hibiqSearch.active().getPlayerState() } })
  const start = r.events.find((e) => e.type === 'start')
  ok(r.index === planned.index + 1 && r.vol === r.want, `${tech}: handed over, next song at the listener's volume (${r.vol})`)
  if (start) {
    const z = start.zero; const beat = start.beat
    const synth = r.events.filter((e) => e.type.startsWith('synth:'))
    const gates = r.events.filter((e) => e.type === 'gate' && e.on && e.t < start.tail - 2)
    const offBeat = gates.map((g) => Math.abs(g.t - Math.round(g.t / (beat / 4)) * (beat / 4)))
    if (gates.length) ok(Math.max(...offBeat) <= 40, `${tech}: ${gates.length} gate openings, at most ${Math.round(Math.max(...offBeat))} ms off the sixteenth grid`)
    const rolls = r.events.filter((e) => e.type === 'roll')
    // when the player really plays again, against the beat the roll lands on
    const lag = rolls.map((x) => { const q = r.pos.find((q) => q[0] > x.at + 60 && q[2] === 1); return q ? Math.round(q[0] - z - x.lands) : null })
    if (rolls.length) ok(lag.every((l) => l !== null && l < beat / 4), `${tech}: ${rolls.length} rolls, playing again ${lag.join(', ')} ms from the beat (under 0 is early, and gated until the beat)`)
    const heard = r.calls.find((c) => c.who === 'in' && c.k === 'setVolume' && c.v > 0)
    const before = heard && r.pos.filter((q) => q[0] <= heard.at).at(-1)
    console.log(`     ${planned.technique} ${planned.bpm} BPM, beat ${beat} ms, tail ${start.tail}, fade ${start.fade}; ${synth.length} sounds: ${[...new Set(synth.map((e) => e.type.slice(6)))].join(', ')}; next song heard ${heard ? heard.at - z : '?'} ms after grid zero, player state then ${before?.[4]}, at ${before?.[3]} s (planned ${(planned.enter / 1000).toFixed(1)} s)`)
    report.transitions.push({ pos: r.pos.map((q) => [q[0] - z, ...q.slice(1)]).filter((q) => q[0] > -200 && q[0] < start.tail + 1500), planned, start, gates: r.events.filter((e) => e.type === 'gate'), rolls, lag, synth, calls: r.calls.map((c) => ({ ...c, at: c.at - z })) })
  } else ok(false, `${tech}: never started`)
}

// a local file: a 100 BPM click track made here, then another song takes over
report.local = await p.evaluate(async () => {
  const rate = 22050; const n = rate * 30; const d = new Int16Array(n)
  for (let i = 0; i < n; i++) { const t = (i / rate) % 0.6; d[i] = 12000 * Math.sin(2 * Math.PI * (60 + 90 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9) }
  const h = new DataView(new ArrayBuffer(44)); const str = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); h.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); str(36, 'data'); h.setUint32(40, n * 2, true)
  const file = () => new File([h.buffer, d.buffer], 'Test Act - Click.wav', { type: 'audio/wav' })
  const { startLocal, stopSession } = await import('/src/core/session.ts')
  const { exitGraph, exitSamples } = await import('/src/core/localFx.ts')
  window.__hibiqMixEvents = []
  const el = new Audio(); const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  await startLocal({ audio: file() }, el); await wait(6500)
  await startLocal({ audio: file() }, el); await wait(300)
  const onNext = window.__hibiqMixEvents.slice()
  await wait(5000); window.__hibiqMixEvents = []; stopSession(); await wait(300)
  const onStop = window.__hibiqMixEvents.slice()
  // the effects themselves, rendered offline: what the chain really puts out
  const x = new Float32Array(d.length); d.forEach((v, i) => (x[i] = v / 32768))
  const dry = exitSamples(x, rate, rate * 12, 600)
  const oc = new OfflineAudioContext(1, rate * 6, rate)
  const { length } = exitGraph(oc, dry, rate, 600, 0.8, 0, oc.destination)
  const out = (await oc.startRendering()).getChannelData(0)
  const rms = (a, z) => Math.sqrt(out.slice(a * rate, z * rate).reduce((q, v) => q + v * v, 0) / ((z - a) * rate))
  return { onNext, onStop, length, peak: out.reduce((m, v) => Math.max(m, Math.abs(v)), 0), body: rms(0, 2.4), echo: rms(2.5, 3.5), tail: rms(5, 6) }
})
const L = report.local
console.log('     local', JSON.stringify(L))
ok(L.onNext.some((e) => e.type === 'local-ready' && Math.abs(e.bpm - 100) < 2), `local file: its own tempo is counted (${L.onNext.find((e) => e.type === 'local-ready')?.bpm} BPM, made at 100)`)
ok(L.onNext.some((e) => e.type === 'local-exit'), 'local file: stutter, reverse, filter and echo when another song takes over')
ok(!L.onStop.some((e) => e.type === 'local-exit'), 'local file: a plain stop stays plain')
ok(L.echo > 0.001 && L.echo < L.body && L.tail < L.echo && L.peak <= 1, 'local file: the rendered echo rings on, quieter, and dies away without clipping')
ok(!errors.length, `no page errors ${errors.slice(0, 3).join(' | ')}`)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 1))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
