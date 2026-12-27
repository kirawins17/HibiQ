// 3.12 stage 8: main-thread cost of the startup film and of each player, playing and at rest.
//   node tests/cost-312-s8.mjs http://127.0.0.1:5380 [runs]
// Median of `runs` (3). Muted, throwaway profile, and the now-playing bridge is cut off.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const url = process.argv[2], N = +(process.argv[3] ?? 3)
const ARGS = ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function page(b, init) {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(init[0], init[1])
  const c = await p.context().newCDPSession(p)
  await c.send('Performance.enable')
  const m = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const span = async (ms) => { const a = await m(); await sleep(ms); const z = await m(); return +(100 * (z.TaskDuration - a.TaskDuration) / (z.Timestamp - a.Timestamp)).toFixed(1) }
  return { p, m, span }
}
for (const player of ['bar', 'circle', 'retro']) {
  const play = [], rest = []
  for (let i = 0; i < N; i++) {
    const b = await chromium.launch({ args: ARGS })
    const { p, span } = await page(b, [(player) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player, style: 'karaoke', autoHide: false }, version: 5 })), player])
    await p.goto(url, { timeout: 90000 }); await demo(p).click({ timeout: 60000 }); await sleep(5000)
    play.push(await span(6000))
    await p.keyboard.press('Space'); await sleep(3500)
    rest.push(await span(6000))
    await b.close()
  }
  console.log(player, JSON.stringify({ playing: med(play), paused: med(rest) }))
}
const film = []
for (let i = 0; i < N; i++) {
  const b = await chromium.launch({ args: ARGS })
  const { p, m } = await page(b, [() => {
    localStorage.setItem('hibiq.force-intro', '1'); window.__t = []
    const f = (n) => { if (document.querySelector('.startup-intro')) { window.__from ??= n; window.__t.push(n) } else if (window.__from && !window.__done) window.__done = n; requestAnimationFrame(f) }
    requestAnimationFrame(f)
  }])
  await p.goto(url, { timeout: 90000, waitUntil: 'commit' }); await p.waitForFunction(() => window.__from, null, { timeout: 60000 })
  await sleep(900) // the app's own start is over
  const a = await m(); await p.waitForFunction(() => window.__done, null, { timeout: 20000 }); const z = await m()
  film.push(await p.evaluate((pct) => { const d = window.__t.slice(1).map((x, i) => x - window.__t[i]).sort((a, b) => a - b); return { pct, ms: Math.round(window.__done - window.__from), p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * .95)].toFixed(1) } }, +(100 * (z.TaskDuration - a.TaskDuration) / (z.Timestamp - a.Timestamp)).toFixed(1)))
  await b.close()
}
console.log('intro', JSON.stringify(Object.fromEntries(['pct', 'ms', 'p50', 'p95'].map((k) => [k, med(film.map((f) => f[k]))]))))
