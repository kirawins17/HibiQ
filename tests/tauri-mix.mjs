// The real app (WebView2), muted, with throwaway data: a song plays on for 80 s with the video hidden,
// then a genuine jump to just before the mix point and a real blend, then the next song plays on.
//   node tests/tauri-mix.mjs [path\to\hibiq.exe]
import { launch, sleep } from './tauri-launch.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await sleep(3000)
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
const [A, B] = [yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000), yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)]
await w.evaluate(([a, b]) => { window.__hibiqSearch.playNow(a); window.__hibiqSearch.addToQueue(b) }, [A, B])
const st = () => w.evaluate(() => {
  const s = window.__hibiqSearchPlayer.getState(), g = window.__hibiqSearch
  const i = (y) => y?.getPlayerState && { s: y.getPlayerState(), v: y.getVolume(), r: y.getPlaybackRate(), t: +y.getCurrentTime().toFixed(1), id: y.getVideoData().video_id }
  return { index: s.index, phase: s.blend.phase, err: s.error, plan: g.plan(), live: i(g.active()), spare: i(g.spare()) }
})
const until = async (f, ms) => { const end = Date.now() + ms; let s; do { s = await st().catch(() => null); if (s && f(s)) return s; await sleep(400) } while (Date.now() < end); return s }
let s = await until((x) => x.live?.s === 1 && x.live.t > 1, 45000)
ok(s?.live?.s === 1, 'the song plays in the app')
await w.evaluate(() => document.querySelector('.yt-win [aria-label="Hide the video in the bar"]').click())
await sleep(1500)
ok(await w.evaluate(() => getComputedStyle(document.querySelector('.yt-win')).opacity === '0'), 'the video is hidden')
const t0 = (await st()).live.t
await sleep(80000)
s = await st()
ok(s.live.id === A.videoId && s.live.s === 1 && s.live.t - t0 > 75, `80 s hidden: the music played on (${(s.live.t - t0).toFixed(1)} s) ${s.err ?? ''}`)
s = await until((x) => x.phase === 'lined', 30000)
const tx = s.plan?.tx, fades = tx?.tail === 0
console.log('plan', s.plan?.key, tx?.technique, JSON.stringify({ tail: tx?.tail, fade: tx?.fade, total: tx?.total, tempo: tx?.tempo }))
await w.evaluate(() => window.__hibiqSearch.seek(window.__hibiqSearch.plan().at - 4000))
s = await until((x) => x.phase === 'blending', 30000)
const both = []
while ((s = await st()).phase === 'blending') { both.push(s); await sleep(500) }
console.log(both.filter((_, i) => i % 4 === 0).map((x) => `  ${x.live.id}@${x.live.t} vol ${x.live.v} x${x.live.r} | ${x.spare.id}@${x.spare.t} vol ${x.spare.v} x${x.spare.r}`).join('\n'))
// three of the seven moves fade one song into the other; the other four play out the last bars on their own and hand over on the beat
if (fades) ok(both.some((x) => x.live.s === 1 && x.spare.s === 1 && x.live.v > 20 && x.spare.v > 20), `the real mix point (${tx.technique}): both songs are heard together`)
else {
  const heard = both.map((x) => x.live.v > 20 || x.spare.v > 20)
  ok(both[0]?.live.v > 20 && both.some((x) => x.spare.s === 1 && x.spare.v > 20), `the real mix point (${tx?.technique}): the song plays to its last beats and the next one takes over`)
  ok(!heard.some((h, i) => i > 1 && !h && !heard[i - 1] && !heard[i - 2]), `and there is no hole between them (${heard.filter((h) => !h).length} of ${heard.length} samples silent, half a second apart)`)
}
await sleep(20000)
s = await st()
ok(s.index === 1 && s.live.id === B.videoId && s.live.s === 1 && s.live.v === 80 && s.live.r === 1 && s.spare?.s !== 1, `the next song plays on alone, at full volume (${s.live.t} s in)`)
await w.evaluate(() => document.querySelector('.tp-video')?.click())
await sleep(1200)
await w.screenshot({ path: 'reference/dj-mix/11-real-app.png' })
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
