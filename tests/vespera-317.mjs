// Vespera 3.17: no trench or bank left by the plateau trail, water all round the dome, the grotto boardwalk and the bridge.
//   node tests/vespera-317.mjs   (dev server on 5341)
import { chromium } from 'playwright'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${BASE}/vespera/index.html?dbg&low&novm`)
await p.waitForFunction(() => window.__height && window.__push, null, { timeout: 90000 })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const r = await p.evaluate(() => {
  const h = window.__height, P = window.__push
  // the trail band sat at z 2 to 6 east of x -62: compare it with the ground 8 m either side
  const trench = [80, 100, 120, 140, 160].map((x) => h(x, 4) - (h(x, -4) + h(x, 12)) / 2)
  const pond = [8, 14, 20, 26].map((x) => h(x, 4))
  return { trench, pond, pier: P(-159.8, -35, -166.6, -35), off: P(-166.4, -35, -170, -35), side: P(-163, -35, -163, -38), bridge: P(-153, -66, -153, -55) }
})
ok(r.trench.every((d) => d > -6), `no trench through the hills (${r.trench.map((d) => d.toFixed(1))})`)
ok(r.pond.every((y) => y < -.3), `water, not a bank, in front of the dome (${r.pond.map((y) => y.toFixed(1))})`)
ok(r.pier[0] < -166 && Math.abs(r.pier[2] - 24.25) < .1, 'walk out to the end of the boardwalk at deck height')
ok(r.off[0] > -166.7, 'not off its end into the pool')
ok(r.side[1] > -35.7, 'nor over its side')
ok(r.bridge[1] > -55.5, 'the bridge still crosses the stream')
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '))
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
