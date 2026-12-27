// Step D: is YouTube's own clock good enough to line beats up to about 40 ms? This plays a real video
// (muted) in the IFrame player and measures how often getCurrentTime() changes and how far it strays
// from a straight line. (Seek landing and start delay cannot be measured here: an automated browser's
// player refuses long jumps, see dj-mix.mjs, and a stuck player gives meaningless numbers.)
//   URL=http://localhost:5341 node tests/yt-clock-probe.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage()
await p.goto(URL_)
const out = await p.evaluate(async () => {
  await new Promise((res) => {
    if (window.YT?.Player) return res()
    window.onYouTubeIframeAPIReady = res
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s)
  })
  const host = document.createElement('div'); document.body.appendChild(host)
  const pl = await new Promise((res) => { const x = new window.YT.Player(host, { width: 320, height: 180, videoId: 'TUVcZfQe-Kw', playerVars: { autoplay: 1, mute: 1, playsinline: 1, origin: location.origin }, events: { onReady: () => res(x) } }) })
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  pl.mute(); pl.playVideo()
  for (let i = 0; i < 200 && pl.getPlayerState() !== 1; i++) await wait(100)
  if (pl.getPlayerState() !== 1) return { error: 'did not play', state: pl.getPlayerState() }
  await wait(3000)
  // 1. the clock: sample for 8 s, fit a line, look at the steps and the scatter
  const xs = [], ys = []
  const t0 = performance.now()
  let last = -1; const steps = []; let lastChange = t0
  while (performance.now() - t0 < 8000) {
    const now = performance.now(); const c = pl.getCurrentTime()
    if (c !== last) { if (last >= 0) steps.push(Math.round(now - lastChange)); lastChange = now; last = c; xs.push(now); ys.push(c * 1000) }
    await wait(2)
  }
  const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n
  const k = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0)
  const res = xs.map((x, i) => ys[i] - (my + k * (x - mx)))
  const sd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / n)
  const worst = Math.max(...res.map(Math.abs))
  steps.sort((a, b) => a - b)
  return { rate: +k.toFixed(4), samples: n, stepMedian: steps[Math.floor(steps.length / 2)], stepMax: steps.at(-1), jitterSd: +sd.toFixed(1), jitterWorst: +worst.toFixed(1)}
})
console.log(JSON.stringify(out))
if (!out.error) {
  console.log(`clock: changes every ${out.stepMedian} ms (most ${out.stepMax}), scatter ${out.jitterSd} ms (worst ${out.jitterWorst} ms)`)
}
await b.close()
