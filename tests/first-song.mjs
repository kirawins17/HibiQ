// The first song played in HibiQ after following a PC player must drive the lyrics like any other.
//   URL=http://localhost:5341 node tests/first-song.mjs        (real YouTube, muted, no owner player)
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
export const A = { videoId: '4NRXx6U8ABQ', title: 'Blinding Lights', artist: 'The Weeknd', rawTitle: 'The Weeknd - Blinding Lights', channel: 'TheWeekndVEVO', thumb: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/mqdefault.jpg', durationMs: 262000 }
export const B = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: 'https://i.ytimg.com/vi/TUVcZfQe-Kw/mqdefault.jpg', durationMs: 230000 }
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
await p.goto(URL_)
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
await p.waitForTimeout(1500)
const state = () => p.evaluate(() => {
  const s = window.__hibiqSearchPlayer.getState(); const pb = window.__playback.getState()
  const y = window.__hibiqSearch.active()
  return { active: s.active, playing: s.playing, yt: y?.getPlayerState?.(), ytTime: y?.getCurrentTime?.(), shown: document.body.dataset.ytOn, mode: pb.mode, lyrics: pb.lyrics.status, lines: pb.lyrics.lyrics?.lines?.length, title: pb.track?.title, vivid: pb.palette.vivid, art: pb.track?.artUrl?.slice(0, 80), pos: document.querySelector('.transport-seek .tnum')?.textContent, pill: document.querySelector('.tp-lyr-t')?.textContent }
})
for (const [n, it] of [['first', A], ['second', B]]) {
  await p.evaluate((x) => window.__hibiqSearch.playNow(x), it)
  await p.waitForTimeout(12000)
  const s = await state()
  console.log(n, JSON.stringify(s))
  ok(s.active && s.shown === '1', `${n} song: the in-app player owns the session`)
  ok(s.lyrics === 'ready', `${n} song: lyrics loaded`)
  ok(s.pos && s.pos !== '0:00', `${n} song: the clock moves (${s.pos})`)
}
await b.close()
process.exit(bad ? 1 : 0)
