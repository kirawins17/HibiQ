// The people of the Do I Wanna Know? pictures, in their poses and step by step.   node tests/people-sheet.mjs <picture>
import { chromium } from 'playwright'
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1800, height: 1320 } }); await p.route(/__nowplaying/, (r) => r.abort()); await p.goto(process.env.URL ?? 'http://127.0.0.1:5341')
await p.evaluate(async () => {
  const m = await import('/src/ui/egg/people.ts'); document.body.innerHTML = '<canvas width=1800 height=1320 style="position:fixed;inset:0;z-index:99999"></canvas>'
  const g = document.querySelector('canvas').getContext('2d'), R = '#e3121f', K = '#0b0b0c'; g.fillStyle = K; g.fillRect(0, 0, 1800, 1320); g.fillStyle = R; g.fillRect(0, 660, 1800, 330)
  const S = [['STAND'], ['STAND', 'her'], ['SIDE'], ['SIDE', 'her'], ['SIT'], ['SLUMP'], ['REACH'], ['PUSH'], ['SHY'], ['CHEER']]
  S.forEach(([k, who], i) => m.person(g, m[k], 90 + i * 178, 310, 270, R, { who, cut: K }))
  for (let i = 0; i < 10; i++) m.person(g, m.walk(i * m.STRIDE / 10), 90 + i * 178, 640, 270, R, { who: i % 2 ? 'her' : 'him', cut: K, wind: .5 })
  for (let i = 0; i < 6; i++) m.person(g, m.crawl(i * m.CRAWL_STRIDE / 6), 160 + i * 300, 970, 300, K, { cut: R })
  for (let i = 0; i < 4; i++) m.person(g, m.fall(i * 500), 120 + i * 230, 1290, 270, R, { cut: K, turn: .4 }); for (let i = 0; i < 4; i++) m.person(g, m.away(i * m.STRIDE / 4), 1000 + i * 130, 1290, 270, R, { who: 'her', cut: K }); m.person(g, m.LIE, 1700, 1270, 270, R, { cut: K, turn: -Math.PI / 2 })
})
await p.screenshot({ path: process.argv[2] }); await b.close()
