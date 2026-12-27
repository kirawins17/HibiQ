// The album view's light on real kinds of cover: black, white, one colour, clashing colours, brown.
//   URL=http://localhost:5341 node tests/album-glow.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
const svg = (s) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">${s}</svg>`)}`
const COVERS = {
  black: svg('<rect width="600" height="600" fill="#060606"/><circle cx="300" cy="300" r="150" fill="none" stroke="#eee" stroke-width="5"/>'),
  white: svg('<rect width="600" height="600" fill="#f2f2f0"/><rect x="250" y="120" width="100" height="360" fill="#222"/>'),
  blue: svg('<rect width="600" height="600" fill="#12317a"/><circle cx="380" cy="240" r="170" fill="#4d8dff"/>'),
  redgreen: svg('<rect width="300" height="600" fill="#b81f26"/><rect x="300" width="300" height="600" fill="#1f8a45"/>'),
  brown: svg('<rect width="600" height="600" fill="#5c462c"/><rect y="380" width="600" height="220" fill="#33261a"/>'),
  sunset: svg('<rect width="600" height="600" fill="#f08a2c"/><circle cx="300" cy="430" r="200" fill="#d6284f"/>'),
}
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
await p.goto(process.env.URL ?? 'http://localhost:5341')
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
let i = 0
for (const [name, artUrl] of Object.entries(COVERS)) {
  await p.evaluate(({ name, artUrl }) => import('/src/core/session.ts').then((m) => m.startExternal({ track: { id: `t:${name}`, title: name, artist: 'Test cover', album: '', durationMs: 200000, artUrl }, position: () => 30000, playing: () => true, toggle: () => {}, seek: () => {} })), { name, artUrl })
  await p.waitForTimeout(900)
  if (!(await p.locator('.album-view').count())) await p.keyboard.press('v')
  await p.mouse.move(...[[330, 120], [980, 200], [360, 560], [640, 60], [980, 520], [330, 300]][i++])
  await p.waitForTimeout(1500)
  console.log(name, await p.evaluate(() => { const c = document.querySelector('.av-cover').style; return [c.getPropertyValue('--glow'), c.getPropertyValue('--glow2'), c.getPropertyValue('--x'), c.getPropertyValue('--y')].join(' ') }))
  await p.screenshot({ path: `${OUT}/glow-${name}.png` })
}
const rate = () => p.evaluate(() => new Promise((r) => { const t = []; const f = (n) => { t.push(n); t.length < 90 ? requestAnimationFrame(f) : r((1000 / ((t.at(-1) - t[0]) / (t.length - 1))).toFixed(1)) }; requestAnimationFrame(f) }))
const fps = await rate()
await p.addStyleTag({ content: '.av-light, .av-rim { display: none }' })
await p.waitForTimeout(500)
console.log('fps (software drawing) with the light', fps, 'without', await rate(), 'errors', errors.length)
await b.close()
process.exit(errors.length ? 1 : 0)
