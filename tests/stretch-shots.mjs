// Stretch in the dev build, a few lines with made-up words: node tests/stretch-shots.mjs [outdir]
import { chromium } from 'playwright'
const OUT = process.argv[2] ?? 'reference/3.17/stretch/'
import { mkdirSync } from 'node:fs'
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: +(process.env.W ?? 1280), height: +(process.env.H ?? 800) } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto('http://127.0.0.1:5341', { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForTimeout(4000)
const cdp = await p.context().newCDPSession(p)
await cdp.send('LayerTree.enable')
let lastTree = null; cdp.on('LayerTree.layerTreeDidChange', (t) => { if (t.layers) lastTree = t.layers })
const layerArea = async () => { await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await p.waitForTimeout(300); const ls = (lastTree ?? []).filter((l) => l.drawsContent); return { n: ls.length, a: ls.reduce((x, l) => x + l.width * l.height, 0) } }
const before = await layerArea()
const texts = process.env.TEXTS ? process.env.TEXTS.split('|') : ['we drove all night under neon', 'nothing stays golden forever', 'hold on', 'every single heartbeat counts tonight']
await p.evaluate(async (texts) => {
  const React = (await import('/node_modules/.vite/deps/react.js')).default
  const RD = await import('/node_modules/.vite/deps/react-dom_client.js'); const createRoot = RD.createRoot ?? RD.default.createRoot
  const { clock } = await import('/src/core/clock.ts')
  const S = (await import('/src/styles/Stretch.tsx')).default
  const lines = texts.map((text, i) => ({ index: i, start: 2000 + i * 4000, end: 2000 + i * 4000 + 3500, text, words: [], kind: 'main' }))
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:99999'; document.body.append(el)
  window.__clock = clock
  const track = { id: 't', title: 'Golden Hour Drive', artist: 'Test Artist', album: '', durationMs: 20000, artUrl: '/scenes/tetons/photo.webp' }
  createRoot(el).render(React.createElement(S, { lyrics: { lines, synced: true }, track, reduced: false, settings: {}, palette: {} }))
  clock.sync(0, false, undefined, true)
}, texts)
await p.waitForTimeout(900); await p.screenshot({ path: OUT + 's-intro.png' })
for (let i = 0; i < texts.length; i++) {
  await p.evaluate((ms) => window.__clock.sync(ms, false, undefined, true), 2000 + i * 4000 + 3300)
  await p.waitForTimeout(800); await p.screenshot({ path: OUT + `s-${i}.png` })
  // nothing of the line may leave the window (the big white word used to run off the right edge)
  const off = await p.evaluate(() => [...document.querySelectorAll('.str-w')].filter((w) => { const r = w.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1 }).map((w) => w.textContent))
  console.log(off.length ? `FAIL line ${i} leaves the window: ${off.join(' ')}` : `PASS line ${i} fits`)
}
const after = await layerArea()
const win = +(process.env.W ?? 1280) * +(process.env.H ?? 800)
console.log(`Stretch adds ${after.n - before.n} drawing layers, ${((after.a - before.a) / win).toFixed(2)} windows of texture`)
console.log('errors:', errs.slice(0, 5)); await b.close()
