// Interrupting a blend (pause, next, previous, seek, DJMIZ off) and dragging the queue.
import { chromium } from 'playwright'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
const S = [yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000), yt('JGwWNGJdvx8', 'Shape of You', 'Ed Sheeran', 263000), yt('4NRXx6U8ABQ', 'Blinding Lights', 'The Weeknd', 262000)]
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
async function open() {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(process.env.URL ?? 'http://localhost:5341', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
  // these checks are about the long overlapping blend; the planner would choose by chance
  await p.evaluate(async () => { const { layout } = await import('/src/core/djplan.ts'); window.__hibiqPlan = (a, b) => layout('beatBlend', { outBpm: a || 100, inBpm: b || a || 100, sync: true }) })
  await p.evaluate((S) => { window.__hibiqSearch.playNow(S[0]); for (const x of S.slice(1)) window.__hibiqSearch.addToQueue(x) }, S)
  p.st = () => p.evaluate(() => {
    const s = window.__hibiqSearchPlayer.getState(), g = window.__hibiqSearch
    const i = (y) => y?.getPlayerState && { s: y.getPlayerState(), v: y.getVolume(), r: y.getPlaybackRate(), t: y.getCurrentTime(), id: y.getVideoData().video_id }
    return { index: s.index, phase: s.blend.phase, live: i(g.active()), spare: i(g.spare()), q: s.queue.map((x) => x.title) }
  })
  return p
}
async function toBlend(p, ms = 2500) {
  await p.waitForFunction(() => window.__hibiqSearch.plan() && window.__hibiqSearch.spare()?.getPlayerState?.() === 2, null, { timeout: 60000 })
  await p.evaluate(() => { const g = window.__hibiqSearch; g.plan().at = g.active().getCurrentTime() * 1000 + 500 })
  await p.waitForFunction(() => window.__hibiqSearchPlayer.getState().blend.phase === 'blending', null, { timeout: 15000 })
  await p.waitForTimeout(ms)
}
const full = (s, id) => s.live.s === 1 && s.live.id === id && s.live.v === 80 && s.live.r === 1 && s.spare?.s !== 1
const cases = {
  'pause then play, early': async (p) => {
    await toBlend(p)
    await p.evaluate(() => window.__hibiqSearch.toggle()); await p.waitForTimeout(900)
    let s = await p.st(); ok(s.live.s !== 1 && s.spare?.s !== 1, `pause in a blend: both songs stop (${s.live.s}, ${s.spare?.s})`)
    await p.evaluate(() => window.__hibiqSearch.toggle()); await p.waitForTimeout(13000)
    s = await p.st(); console.log('  ', JSON.stringify(s)); ok(full(s, S[s.index].videoId), 'play again: one song, full volume, normal speed')
  },
  'next, early': async (p) => { await toBlend(p); await p.mouse.move(640, 730); await p.waitForTimeout(400); await p.getByRole('button', { name: /^Next track/ }).click({ timeout: 4000 }); await p.waitForTimeout(4000); const s = await p.st(); console.log('  ', JSON.stringify(s)); ok(s.index === 1 && full(s, S[1].videoId), 'next in a blend: goes to the song that was coming in, not past it') },
  'next, late': async (p) => { await toBlend(p, 6500); await p.mouse.move(640, 730); await p.waitForTimeout(400); await p.getByRole('button', { name: /^Next track/ }).click({ timeout: 4000 }); await p.waitForTimeout(5000); const s = await p.st(); console.log('  ', JSON.stringify(s)); ok(s.index === 2 && full(s, S[2].videoId), 'next after the hand-over: the third song, alone') },
  'seek, early': async (p) => { await toBlend(p); /* well before the mix point, or it would rightly blend again */ await p.evaluate(() => window.__hibiqSearch.seek(0)); await p.waitForTimeout(1500); const s = await p.st(); console.log('  ', JSON.stringify(s)); ok(full(s, S[s.index].videoId) && s.phase !== 'blending', 'seek in a blend: the blend is called off and one song plays on') },
  'drag': async (p) => {
    await p.evaluate(async () => (await import('/src/state/intents.ts')).setQueueOpen(true)); await p.waitForTimeout(1200)
    const g = await p.locator('.q-grip').last().boundingBox(); const top = await p.locator('.q-grip').first().boundingBox()
    await p.mouse.move(g.x + 8, g.y + 20); await p.mouse.down(); await p.mouse.move(g.x + 8, g.y - 30, { steps: 8 }); await p.mouse.move(g.x + 8, top.y - 6, { steps: 12 }); await p.waitForTimeout(200); await p.mouse.up(); await p.waitForTimeout(900)
    const s = await p.st(); ok(s.q.join() === 'Levitating,Blinding Lights,Dance The Night,Shape of You', `drag the last song to the top (${s.q.join(', ')})`)
    await p.waitForFunction(() => window.__hibiqSearch.spare()?.getVideoData?.().video_id === '4NRXx6U8ABQ', null, { timeout: 30000 }).catch(() => {})
    const t = await p.st(); ok(t.spare?.id === S[3].videoId && t.live.id === S[0].videoId && t.live.s === 1, 'the mix gets the new next song ready, and the current one plays on')
  },
}
// one at a time: five YouTube players at once starve each other. ONLY=drag runs the cases with that in their name
for (const [name, run] of Object.entries(cases).filter(([n]) => n.includes(process.env.ONLY ?? ''))) {
  const p = await open()
  await run(p).catch((e) => ok(false, `${name}: ${e.message.split('\n')[0]}`))
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
