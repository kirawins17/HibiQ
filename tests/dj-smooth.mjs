// Step C against the real YouTube player (muted): the next song enters in its first quarter, a next
// song that will not start is tried once more a little later instead of cancelling the mix, and the
// blend then happens and hands over at normal speed or with the speed stepped back after it.
//   URL=http://localhost:5341 node tests/dj-smooth.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: '', durationMs })
const A = yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)
const B = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => {
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { djMix: true, autoTransitions: false, startupIntro: false }, version: 5 }))
  localStorage.setItem('hibiq.lastSource', 'desktop')
  window.__hibiqEndlessResolve = async () => null
})
// the now-playing bridge can pause every other player on the PC: keep it out of reach
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
await p.waitForTimeout(1000)
await p.evaluate(([a, b2]) => { const s = window.__hibiqSearch; s.playNow(a); s.addToQueue(b2) }, [A, B])
const st = () => p.evaluate(() => {
  const s = window.__hibiqSearchPlayer.getState(); const g = window.__hibiqSearch
  const info = (y) => y && { state: y.getPlayerState(), t: +y.getCurrentTime().toFixed(1), rate: y.getPlaybackRate(), vol: y.getVolume() }
  return { index: s.index, phase: s.blend.phase, plan: g.plan(), live: info(g.active()), spare: info(g.spare()) }
})
for (let i = 0; i < 60 && (await st()).phase !== 'lined'; i++) await p.waitForTimeout(1000)
let s = await st()
console.log('plan', JSON.stringify({ ...s.plan, lyrics: !!s.plan?.lyrics }))
ok(s.phase === 'lined', 'a blend is planned')
ok(s.plan && s.plan.enter <= B.durationMs * 0.25, `the next song enters in its first quarter (${s.plan?.enter} ms)`)
for (let i = 0; i < 30 && !(await p.evaluate(() => window.__hibiqSearch.spare()?.getPlayerState() === 2)); i++) await p.waitForTimeout(500)
// the next song will not start the first time (as with an advert): its play call does nothing once
await p.evaluate(() => {
  const g = window.__hibiqSearch; const sp = g.spare(); const real = sp.playVideo.bind(sp); let n = 0
  sp.playVideo = () => { if (n++ > 0) real() }
  const pl = g.plan(); pl.at = g.active().getCurrentTime() * 1000 + 1000
})
await p.waitForTimeout(6500)
s = await st()
ok(s.plan && s.plan.retried && Number.isFinite(s.plan.at) && s.phase === 'lined', `a late start moved the mix point instead of cancelling it (at ${s.plan?.at})`)
// bring the moved mix point close so the test does not wait the full retry gap
await p.evaluate(() => { const g = window.__hibiqSearch; const pl = g.plan(); if (pl) pl.at = Math.min(pl.at, g.active().getCurrentTime() * 1000 + 1000) })
const trace = []
for (let i = 0; i < 80; i++) {
  s = await st(); trace.push(s)
  if (trace.some((x) => x.phase === 'blending') && s.phase !== 'blending') break
  await p.waitForTimeout(300)
}
ok(trace.some((x) => x.phase === 'blending'), 'the second try blended')
s = await st()
ok(s.index === 1 && s.live.state === 1, 'the next song took over')
const bentRate = s.live.rate
console.log('rate after the blend', bentRate)
for (let i = 0; i < 40 && (await st()).live.rate !== 1; i++) await p.waitForTimeout(500)
ok((await st()).live.rate === 1, `the speed is back to normal (it was ${bentRate} right after the blend)`)
ok(!errors.length, 'no page errors ' + errors.join(' | '))
await b.close()
process.exit(bad ? 1 : 0)
