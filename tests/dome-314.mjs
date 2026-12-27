// Vespera: you can walk over the bridge into the dome and back, at any angle, without falling in the lake.
//   BASE=http://127.0.0.1:5341 node tests/dome-314.mjs
import { chromium } from 'playwright'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 900, height: 600 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`${BASE}/vespera/index.html?dbg&low`)
await p.waitForFunction(() => window.__push && window.__col && window.__g, null, { timeout: 90000 })
const r = await p.evaluate(() => {
  const { DOCK: D } = window.__col
  const at = (al, lt) => [D.x + D.ux * al - D.uz * lt, D.z + D.uz * al + D.ux * lt]
  const runs = []
  for (let i = 0; i < 20; i++) {
    const from = at(12, -1.2 + (i % 5) * 0.6), to = at(20.5, -1.6 + Math.floor(i / 5) * 1.05)
    for (const [a, c, way] of [[from, to, 'in'], [to, from, 'out']]) {
      let low = 9
      window.__probe = (q) => (low = Math.min(low, window.__g(q.x, q.z)))
      const end = window.__push(...a, ...c)
      runs.push({ i, way, low: +low.toFixed(2), short: +Math.hypot(end[0] - c[0], end[1] - c[1]).toFixed(2) })
    }
  }
  return runs
})
const fell = r.filter((x) => x.low < 0.4), stuck = r.filter((x) => x.short > 1)
console.log(fell.length ? 'FAIL' : 'PASS', `${r.length - fell.length}/${r.length} walks stay dry`, fell.slice(0, 3))
console.log(stuck.length ? 'FAIL' : 'PASS', `${r.length - stuck.length}/${r.length} walks arrive`, stuck.slice(0, 3))
await b.close(); process.exit(fell.length || stuck.length ? 1 : 0)
