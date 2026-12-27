// DJMIZ on the real YouTube player (muted): every move that plays a recording, a DJ's line, and a blend
// (localhost, not 127.0.0.1: YouTube refuses to play these songs for an address that is a number)
// whose two beats are known, which has to be laid beat on beat before it is heard.
//   URL=http://localhost:5342 node tests/djmiz.mjs [case,case]
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5342'
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const A = yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)
const B = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
const cases = (process.argv[2] ?? 'scratchCut,rewind,riserDrop,sync').split(',')
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
async function run(name) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: false, startupIntro: false }, version: 6 }))
    localStorage.setItem('hibiq.lastSource', 'desktop')
    window.__hibiqEndlessResolve = async () => null
  })
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
  await p.evaluate(async ([tech, a, b2]) => {
    const { layout } = await import('/src/core/djplan.ts')
    window.__hibiqPlan = (x, y) => layout(tech === 'sync' ? 'beatBlend' : tech, { outBpm: x || 100, inBpm: y || x || 100, sync: tech === 'sync', shape: 0 })
    const s = window.__hibiqSearch
    s.playNow(a); s.addToQueue(b2)
  }, [name, A, B])
  await p.waitForFunction(() => window.__hibiqSearch.plan() && window.__hibiqSearch.spare()?.getPlayerState() === 2, null, { timeout: 60000 })
  await p.waitForTimeout(800)
  const plan = await p.evaluate((sync) => {
    const g = window.__hibiqSearch, pl = g.plan()
    // a tail and its entry stay as planned; only the moment moves
    if (sync) { pl.sync = [111, 222]; pl.enter = Math.max(pl.enter, 7500); pl.at = g.active().getCurrentTime() * 1000 + 8500 }
    else pl.at = g.active().getCurrentTime() * 1000 + 1500
    return { tail: pl.tx.tail, fade: pl.tx.fade, bpm: pl.bpm, enter: pl.enter, sounds: pl.sounds.map((s) => s.clip.id) }
  }, name === 'sync')
  await p.waitForFunction(() => window.__hibiqSearchPlayer.getState().index === 1 && window.__hibiqSearchPlayer.getState().blend.phase === 'off', null, { timeout: 45000 })
  await p.waitForTimeout(500)
  const r = await p.evaluate(() => ({ ev: window.__hibiqMixEvents, live: window.__hibiqSearch.active().getPlayerState(), vol: window.__hibiqSearch.active().getVolume(), spare: window.__hibiqSearch.spare()?.getPlayerState(), title: window.__playback.getState().track?.title }))
  const start = r.ev.find((e) => e.type === 'start')
  const sounds = r.ev.filter((e) => e.type === 'sound')
  console.log(name, JSON.stringify({ plan, start, sounds: sounds.map(({ kind, clip, t, ends }) => ({ kind, clip, t, ends })) }))
  ok(r.title === 'Dance The Night' && r.live === 1 && r.vol === 80 && r.spare !== 1, `${name}: the next song took over at full volume and the old one stopped`)
  if (name === 'sync') ok(start.offBeat !== null && Math.abs(start.offBeat) <= 40, `sync: the beats lie ${start.offBeat} ms apart as the blend starts`)
  else {
    ok(start.technique === name && sounds.length === plan.sounds.length && sounds.length > 0, `${name}: its recordings played (${sounds.map((s) => s.clip)})`)
    const lead = sounds.find((s) => ['scratch', 'rewind', 'riser'].includes(s.kind))
    if (lead) ok(Math.abs(lead.ends - plan.tail) <= 2, `${name}: it ends on the hand-off (${lead.ends} of ${Math.round(plan.tail)} ms)`)
  }
  ok(!errors.length, `${name}: no page errors ${errors.join(' | ')}`)
  await p.close()
}
await Promise.all(cases.map((c) => run(c).catch((e) => ok(false, `${c}: ${e.message.split('\n')[0]}`))))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
