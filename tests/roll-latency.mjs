// How quickly the official YouTube player is back after a short seekTo (muted): decides whether beat
// rolls are usable.  URL=http://localhost:5361 CHANNEL=msedge node tests/roll-latency.mjs
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: process.env.CHANNEL || undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(process.env.URL ?? 'http://localhost:5361', { waitUntil: 'domcontentloaded', timeout: 90000 })
await p.waitForFunction(() => window.__hibiqSearch, null, { timeout: 60000 })
const all = []
for (const [videoId, title] of [['TUVcZfQe-Kw', 'Levitating'], ['fHI8X4OXluQ', 'Blinding Lights'], ['60ItHLz5WEA', 'Faded']]) {
  const r = await p.evaluate(async ([videoId, title]) => {
    const wait = (ms) => new Promise((f) => setTimeout(f, ms))
    window.__hibiqSearch.playNow({ videoId, title, artist: '', rawTitle: title, channel: '', thumb: '', durationMs: 200000 })
    for (let i = 0; i < 200 && window.__hibiqSearch.active()?.getPlayerState?.() !== 1; i++) await wait(100)
    await wait(12000)
    const y = window.__hibiqSearch.active(); const out = []
    for (const back of [0.6, 0.6, 0.6, 0.6, 5, 5]) {
      const t0 = performance.now(); let stall = null; let resumed = null
      y.seekTo(y.getCurrentTime() - back, true)
      while (performance.now() - t0 < 2500) {
        const s = y.getPlayerState()
        if (s === 3 && stall === null) stall = Math.round(performance.now() - t0)
        if (s === 1 && stall !== null && resumed === null) { resumed = Math.round(performance.now() - t0); break }
        await wait(4)
      }
      out.push({ back, stall, resumed }); await wait(1500)
    }
    return out
  }, [videoId, title])
  console.log(title, JSON.stringify(r)); all.push(...r.map((x) => x.resumed).filter((x) => x !== null))
}
all.sort((a, c) => a - c)
console.log(`playing again after: median ${all[all.length >> 1]} ms, fastest ${all[0]}, slowest ${all.at(-1)}, n ${all.length}`)
await b.close()
