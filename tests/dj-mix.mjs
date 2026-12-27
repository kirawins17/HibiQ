// The DJMIZ, the mini player and the queue against the real YouTube player (muted).
//   URL=http://localhost:5341 node tests/dj-mix.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const URL_ = process.env.URL ?? 'http://localhost:5341'
const OUT = process.argv[2] ?? 'reference/dj-mix'
mkdirSync(OUT, { recursive: true })
const yt = (id, title, artist, durationMs) => ({ videoId: id, title, artist, rawTitle: `${artist} - ${title}`, channel: artist, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, durationMs })
const A = yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)
const B = yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)
const C = yt('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran', 263000)
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
p.on('console', (m) => /YouTube player error/.test(m.text()) && console.log(m.text()))
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
// the now-playing bridge can pause every other player on the PC: keep it out of reach
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 })
await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
// these checks are about the long overlapping blend; the planner would choose by chance
await p.evaluate(async () => { const { layout } = await import('/src/core/djplan.ts'); window.__hibiqPlan = (a, b) => layout('beatBlend', { outBpm: a || 100, inBpm: b || a || 100 }) })
await p.waitForTimeout(1200)
await p.evaluate(([a, b, c]) => { const s = window.__hibiqSearch; s.playNow(a); s.addToQueue(b); s.addToQueue(c) }, [A, B, C])
const st = () => p.evaluate(() => {
  const s = window.__hibiqSearchPlayer.getState(); const g = window.__hibiqSearch; const pb = window.__playback.getState()
  const info = (y) => y && { state: y.getPlayerState(), vol: y.getVolume(), t: +y.getCurrentTime().toFixed(1), rate: y.getPlaybackRate(), id: y.getVideoData().video_id }
  return { index: s.index, phase: s.blend.phase, at: s.blend.at, fade: s.blend.fade, bpm: s.blend.bpm, matched: s.blend.matched, live: info(g.active()), spare: info(g.spare()), title: pb.track?.title, lyrics: pb.lyrics.status, plan: g.plan(), thumbs: s.queue.map((q) => q.thumb.slice(0, 40)) }
})
for (let i = 0; i < 45 && (await st()).phase !== 'lined'; i++) await p.waitForTimeout(1000)
let s = await st()
console.log('plan', JSON.stringify(s.plan))
ok(s.phase === 'lined' && s.at > 230000 * 0.6, 'a blend is planned in the last part of the song')
await p.mouse.move(640, 700)
await p.waitForTimeout(700)
await p.screenshot({ path: `${OUT}/1-playing.png` })
await p.getByRole('button', { name: 'Up next' }).click()
await p.waitForTimeout(900)
await p.screenshot({ path: `${OUT}/2-queue.png` })
ok(!(await p.evaluate(() => { const a = document.querySelector('.sp-queue').getBoundingClientRect(); const w = document.querySelector('.yt-win').getBoundingClientRect(); return a.left < w.right && w.left < a.right && a.top < w.bottom && w.top < a.bottom })), 'the video steps aside for the queue')
for (let i = 0; i < 20 && !(await p.evaluate(() => window.__hibiqSearch.spare()?.getPlayerState() === 2)); i++) await p.waitForTimeout(500)
// YouTube refuses long jumps in an automated browser (it buffers for ever), so bring the mix point here
// instead; SEEK=1 does the real jump
await p.evaluate((seek) => { const g = window.__hibiqSearch; const p = g.plan(); if (seek) g.seek(p.at - 2500); else p.at = g.active().getCurrentTime() * 1000 + 1500 }, process.env.SEEK === '1')
const trace = []
for (let i = 0; i < 60; i++) {
  s = await st()
  trace.push(s)
  if (s.phase === 'blending' && trace.filter((x) => x.phase === 'blending').length === 5) await p.screenshot({ path: `${OUT}/3-blending.png` })
  if (trace.some((x) => x.phase === 'blending') && s.phase !== 'blending') break
  await p.waitForTimeout(400)
}
for (const x of trace.filter((_, i) => i % 3 === 0)) console.log(x.phase, 'index', x.index, x.title, '| live', JSON.stringify(x.live), '| spare', JSON.stringify(x.spare))
const mix = trace.filter((x) => x.phase === 'blending')
ok(mix.some((x) => x.live.state === 1 && x.spare.state === 1 && x.live.vol > 20 && x.spare.vol > 20), 'both songs are heard at once')
s = await st()
// 3.9: a bent speed steps back where the song's next line starts (YouTube cannot glide), so right after
// the blend it may still be 0.95 or 1.05; dj-smooth.mjs checks that it comes back to 1
ok(s.index === 1 && s.title === 'Dance The Night' && s.live.state === 1 && s.live.vol === 80 && [1, 0.95, 1.05].includes(s.live.rate), `the next song took over at full volume (speed ${s.live.rate})`)
await p.waitForTimeout(2500)
s = await st()
ok(s.lyrics === 'ready', 'the new song has its lyrics')
ok(s.spare.state !== 1, 'the old song stopped')
ok(s.live.id === B.videoId, `the player plays the song the app shows (${s.live.id})`)
const now = await p.evaluate(() => { const l = document.querySelector('.q-list').getBoundingClientRect(); const r = document.querySelector('[aria-current=true]').getBoundingClientRect(); return { top: Math.round(r.top - l.top), text: document.querySelector('[aria-current=true] b').textContent } })
ok(now.text === 'Dance The Night' && now.top >= 0 && now.top < 120, `the queue glided to the current song (${now.text}, ${now.top}px from the top)`)
await p.screenshot({ path: `${OUT}/4-after.png` })
// tuck the video into the bar: the music carries on
await p.keyboard.press('Escape')
await p.mouse.move(640, 720)
await p.waitForTimeout(500)
const t0 = (await st()).live.t
await p.locator('.yt-head').hover({ force: true })
await p.getByRole('button', { name: 'Hide the video in the bar' }).click({ force: true })
await p.waitForTimeout(300)
await p.screenshot({ path: `${OUT}/5-tucking.png` })
await p.waitForTimeout(900)
await p.mouse.move(640, 722)
await p.screenshot({ path: `${OUT}/6-tucked.png` })
// Under Playwright, playback stops with YouTube error 5 at about 40 s, visible or hidden alike (checked in
// Chromium and Edge, 75 s each). So this only covers the first seconds; the long check runs in the real app.
// HIDDEN=16 makes that stop land in the middle of the second blend: the next song has to carry on by itself.
const HIDDEN = Number(process.env.HIDDEN ?? 6)
for (let i = 0; i < HIDDEN; i++) {
  await p.waitForTimeout(1000)
  if (process.env.TRACE) { const x = await st(); console.log(i, x.index, x.phase, 'live', JSON.stringify(x.live), 'spare', JSON.stringify(x.spare), await p.evaluate(() => window.__hibiqSearchPlayer.getState().error)) }
}
s = await st()
ok(s.live.state === 1 && s.live.t - t0 > HIDDEN * 0.8, `the music kept playing while hidden (${(s.live.t - t0).toFixed(1)} s on)`)
await p.mouse.move(640, 720)
await p.getByRole('button', { name: 'Show the video' }).click()
await p.waitForTimeout(900)
ok(s.live.id === B.videoId, 'still the right song after the next one was preloaded')
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.yt-win')).opacity === '1'), 'the video comes back out')
// like
await p.getByRole('button', { name: 'Like', exact: true }).click()
await p.waitForTimeout(230)
await p.screenshot({ path: `${OUT}/7-like.png` })
// move and resize the window
const box = () => p.evaluate(() => { const r = document.querySelector('.yt-win').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) } })
const b0 = await box()
await p.mouse.move(b0.x + 80, b0.y + 18); await p.mouse.down(); await p.mouse.move(400, 200, { steps: 8 }); await p.mouse.move(130, 110, { steps: 8 }); await p.mouse.up()
await p.waitForTimeout(700)
const b1 = await box()
ok(b1.x < 120 && b1.y < 120, `drag moves the video (${JSON.stringify(b1)})`)
await p.locator('.yt-head').hover({ force: true })
await p.getByRole('button', { name: 'Make the video bigger' }).click({ force: true })
await p.waitForTimeout(500)
const b2 = await box()
const set = await p.evaluate(() => document.querySelector('.yt-win').style.getPropertyValue('--w'))
ok(set === '460px' && Math.abs(b2.w - 460) <= 1, `bigger (set ${set}, measured ${b2.w})`)
await p.mouse.move(b2.x + b2.w - 1, b2.y + 38 + ((b2.w - 16) * 9) / 16 + 7); await p.mouse.down(); await p.mouse.move(b2.x + 620, b2.y + 420, { steps: 6 }); await p.mouse.up()
await p.waitForTimeout(500)
ok((await box()).w > 560, `the corner resizes freely (${(await box()).w})`)
await p.screenshot({ path: `${OUT}/8-big.png` })
// the second blend, with the queue closed: the pill above the bar
for (let i = 0; i < 40 && !(await p.evaluate(() => window.__hibiqSearch.plan() && window.__hibiqSearch.spare()?.getPlayerState() === 2)); i++) await p.waitForTimeout(500)
await p.evaluate(() => { const g = window.__hibiqSearch; g.plan().at = g.active().getCurrentTime() * 1000 + 800 })
await p.waitForFunction(() => window.__hibiqSearchPlayer.getState().blend.phase === 'blending', null, { timeout: 15000 })
await p.mouse.move(640, 720)
await p.waitForTimeout(1800)
await p.screenshot({ path: `${OUT}/9-pill.png` })
await p.waitForFunction(() => window.__hibiqSearchPlayer.getState().blend.phase !== 'blending', null, { timeout: 20000 })
s = await st()
ok(s.index === 2 && s.live.id === C.videoId && s.live.state === 1, 'the third song blended in too')
// a pause in the middle of things leaves one player, paused
await p.evaluate(() => window.__hibiqSearch.toggle())
await p.waitForTimeout(700)
s = await st()
ok(s.live.state === 2 && s.spare?.state !== 1, 'pause stops all sound')
await p.mouse.move(640, 720)
await p.locator('[data-queue]').click({ force: true })
await p.waitForTimeout(700)
await p.screenshot({ path: `${OUT}/10-queue-played.png` })
ok(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
