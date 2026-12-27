// Step A, "off means off": with the DJMIZ off, five song changes in a row have no overlap, no mashup
// or transition video, and no speed change, even with the mashups switch left on and finders that
// always have a hit. Then the same finders with the DJMIZ on, to show the test would catch a leak.
//   URL=http://localhost:5341 node tests/dj-off.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
// real, embeddable official videos (the player has to really play them)
const SONGS = [
  yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000),
  yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000),
  yt('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran', 263000),
  yt('fHI8X4OXluQ', 'Blinding Lights', 'The Weeknd', 200000),
  yt('kJQP7kiw5Fk', 'Despacito', 'Luis Fonsi', 282000),
  yt('60ItHLz5WEA', 'Faded', 'Alan Walker', 212000),
  yt('RgKAFK5djSk', 'See You Again', 'Wiz Khalifa', 237000),
]
const MASH = yt('hT_nvWreIhg', 'Counting Stars', 'OneRepublic', 257000)

async function run(djMix) {
  const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(([dj, songs, mash]) => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: dj, autoTransitions: true, startupIntro: false }, version: 5 }))
    localStorage.setItem('hibiq.lastSource', 'desktop')
    window.__mashCalls = 0
    // finders that always have something: a leak in the gate shows up as a transition in the queue
    window.__hibiqTransitions = {
      findMashup: async (_k, song) => { window.__mashCalls++; return { mashup: { ...mash, rawTitle: `${song.title} x Counting Stars mashup` }, partner: songs[6] } },
    }
    // the endless mix: each pick is the next unplayed song of the list
    let n = 2
    window.__hibiqEndlessSources = { related: async () => Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, title: `Stand-in ${i}`, artist: `Artist ${i}`, durationMs: 200000, rank: 900000 - i })) }
    // (round again when the list ends: the picker now passes over stand-ins from a far genre)
    window.__hibiqEndlessResolve = async () => songs[2 + ((n++ - 2) % 5)]
  }, [djMix, SONGS, MASH])
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
  await p.waitForTimeout(1000)
  await p.evaluate(([a, b2]) => { const s = window.__hibiqSearch; s.playNow(a); s.addToQueue(b2) }, SONGS.slice(0, 2))
  const sample = () => p.evaluate(() => {
    const s = window.__hibiqSearchPlayer.getState(); const g = window.__hibiqSearch
    const info = (y) => y && { state: y.getPlayerState(), rate: y.getPlaybackRate(), vol: y.isMuted() ? 0 : y.getVolume() }
    return { index: s.index, phase: s.blend.phase, live: info(g.active()), spare: info(g.spare()), trans: s.queue.filter((q) => q.transition).length, title: s.queue[s.index]?.title }
  })
  const trace = []
  const watch = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { trace.push(await sample()); await p.waitForTimeout(200) } }
  let changes = 0
  for (let i = 0; i < 5; i++) {
    // let it play a few seconds, then end it the way the player does when a video ends
    for (let k = 0; k < 40 && (await sample()).live?.state !== 1; k++) await p.waitForTimeout(250)
    await watch(3000)
    const before = (await sample()).index
    await p.evaluate(() => window.__hibiqSearch.next(true))
    for (let k = 0; k < 120 && (await sample()).index === before; k++) { trace.push(await sample()); await p.waitForTimeout(250) }
    if ((await sample()).index !== before) changes++
  }
  // a plan is made 5 s into a song: give it time. With the DJMIZ on (the control), pull the mix point
  // close so a blend really happens; with it off, nothing may be planned however long it plays
  if (djMix) {
    await p.evaluate((x) => window.__hibiqSearch.addToQueue(x), yt('OPf0YbXqDm0', 'Uptown Funk', 'Mark Ronson', 270000))
    for (let k = 0; k < 120 && (await sample()).phase !== 'lined'; k++) { trace.push(await sample()); await p.waitForTimeout(500) }
    await p.evaluate(() => { const g = window.__hibiqSearch; const pl = g.plan(); if (pl) pl.at = g.active().getCurrentTime() * 1000 + 1000 })
    await watch(14000)
  } else await watch(15000)
  const titles = [...new Set(trace.map((x) => x.title))]
  const out = { changes, titles, overlap: trace.filter((x) => x.live?.state === 1 && x.spare?.state === 1 && x.spare.vol > 0).length, rates: [...new Set(trace.flatMap((x) => [x.live?.rate, x.spare?.rate]).filter((r) => r !== undefined))], trans: Math.max(...trace.map((x) => x.trans)), phases: [...new Set(trace.map((x) => x.phase))], mashCalls: await p.evaluate(() => window.__mashCalls), mixEvents: await p.evaluate(() => (window.__hibiqMixEvents ?? []).map((e) => e.type)), errors }
  await b.close()
  return out
}

const off = await run(false)
console.log('DJMIZ off:', JSON.stringify(off))
ok(off.changes === 5, `five song changes happened (${off.changes})`)
ok(off.overlap === 0, 'no moment where two songs play at once')
ok(off.mixEvents.length === 0, 'no gate, roll or HibiQ sound')
ok(off.trans === 0 && off.mashCalls === 0, 'no mashup or transition was looked for or queued')
ok(off.rates.every((r) => r === 1), `speed stayed 1 (${off.rates.join(', ')})`)
ok(off.phases.every((x) => x === 'off' || x === 'finding'), `no blend was planned (${off.phases.join(', ')})`)
ok(!off.errors.length, 'no page errors ' + off.errors.join(' | '))

const on = await run(true)
console.log('DJMIZ on (control):', JSON.stringify({ ...on, titles: on.titles.length }))
ok(on.mashCalls > 0 && on.trans === 0, 'control: with the DJMIZ on, mashups are looked for, and none plays without a yes')
ok(on.phases.includes('blending') && on.overlap > 0, `control: with the DJMIZ on, a blend happens and the two songs overlap (${on.phases.join(', ')}; ${on.overlap} samples)`)
process.exit(bad ? 1 : 0)
