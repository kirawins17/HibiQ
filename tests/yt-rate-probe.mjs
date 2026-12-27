// Probe the real YouTube IFrame player: does it take fine playback rates, and how long do seeks take?
// Run: PORT=5320 node tests/yt-rate-probe.mjs  (needs the network; plays muted)
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { BASE } from './url.mjs'
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage()
await p.goto(BASE)
const out = await p.evaluate(async () => {
  await new Promise((res) => {
    window.onYouTubeIframeAPIReady = res
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s)
  })
  const host = document.createElement('div'); document.body.appendChild(host)
  const pl = await new Promise((res) => { const x = new window.YT.Player(host, { width: 320, height: 180, videoId: 'jfKfPfyJRdk', playerVars: { autoplay: 1, mute: 1, playsinline: 1, origin: location.origin }, events: { onReady: () => res(x) } }) })
  pl.mute(); pl.playVideo()
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  for (let i = 0; i < 100 && pl.getPlayerState() !== 1; i++) await wait(100)
  await wait(3000)
  const rates = pl.getAvailablePlaybackRates()
  const tried = {}
  for (const r of [0.97, 0.99, 1.01, 1.03, 1.05]) { pl.setPlaybackRate(r); await wait(400); tried[r] = pl.getPlaybackRate() }
  pl.setPlaybackRate(1); await wait(500)
  // seek lag: seek a playing video forward 2 s; after 1.5 s compare with where it should be
  const lags = []
  for (let i = 0; i < 12; i++) {
    const t0 = performance.now(); const target = pl.getCurrentTime() + 2
    pl.seekTo(target, true)
    await wait(1500)
    const expect = target + (performance.now() - t0) / 1000
    lags.push(Math.round((expect - pl.getCurrentTime()) * 1000))
    await wait(500)
  }
  // getCurrentTime resolution: how often it changes
  const ticks = []; let last = pl.getCurrentTime(); const s0 = performance.now()
  while (performance.now() - s0 < 1000) { const c = pl.getCurrentTime(); if (c !== last) { ticks.push(Math.round((c - last) * 1000)); last = c } await wait(5) }
  return { state: pl.getPlayerState(), rates, tried, lags, ticks: ticks.slice(0, 20) }
})
console.log(JSON.stringify(out))
writeFileSync('reference/sync/yt-probe.json', JSON.stringify(out, null, 2))
await b.close()
