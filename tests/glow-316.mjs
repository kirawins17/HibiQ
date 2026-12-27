// The edge light in 3.16: Beat (pulses on the song's beat, a pair of lights per bar that meet at the top)
// and Words (album and artist round the edge). Pictures into reference/3.16/glow.
//   PORT=5341 node tests/glow-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/glow'; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(3000)
const border = (o) => p.evaluate((o) => window.__settings.getState().updateBorder(o), o)
await p.screenshot({ path: `${OUT}/chase.png` })

await border({ animation: 'beat', enabled: true }); await p.waitForTimeout(600)
// sample the ripple lights for a few seconds: they must appear, travel, and hide again
const seen = await p.evaluate(async () => {
  const out = []; const t = performance.now()
  while (performance.now() - t < 5000) {
    const n = [...document.querySelectorAll('.edge-light:not(.edge-bloom):not(.edge-core) > b')]
    out.push(n.map((x) => [+x.style.opacity, x.style.transform]))
    await new Promise((r) => setTimeout(r, 50))
  }
  return out
})
const lit = seen.filter((f) => f.some(([o]) => o > 0.3))
const moved = new Set(lit.map((f) => f[0][1])).size
ok(seen[0].length === 4, `four ripple lights in the tube (${seen[0].length})`)
ok(lit.length > 10 && moved > 8, `a bar sends them round (${lit.length} lit frames, ${moved} places)`)
for (let i = 0; i < 6; i++) { await p.screenshot({ path: `${OUT}/beat-${i}.png` }); await p.waitForTimeout(330) }

await border({ animation: 'marquee' }); await p.waitForTimeout(1500)
const w = await p.evaluate(() => { const t = document.querySelectorAll('.edge-words textPath'); return { n: t.length, text: t[0]?.textContent.slice(0, 60), off: t[0]?.getAttribute('startOffset') } })
ok(w.n === 4 && /\u2022/.test(w.text ?? ''), `the words ring is there: ${JSON.stringify(w)}`)
await p.waitForTimeout(800)
const w2 = await p.evaluate(() => document.querySelector('.edge-words textPath')?.getAttribute('startOffset'))
ok(w2 !== w.off, `and it moves (${w.off} to ${w2})`)
await p.screenshot({ path: `${OUT}/words.png` })
await p.screenshot({ path: `${OUT}/words-corner.png`, clip: { x: 1100, y: 0, width: 340, height: 260 } })
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
