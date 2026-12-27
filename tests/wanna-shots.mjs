import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.env.OUT ?? 'reference/wanna/'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.goto('http://127.0.0.1:5341'); await p.waitForTimeout(3000)
const texts = ['crawling under the fence', 'a phone in the kitchen', 'always', 'maybe the bus is late', 'busy with the lamps', 'leaves fall on the roof', 'thought it through', 'colour in the glass', 'something plain to say']
await p.evaluate(async (texts) => {
  const React = (await import('/node_modules/.vite/deps/react.js')).default
  const RD = await import('/node_modules/.vite/deps/react-dom_client.js'); const createRoot = RD.createRoot ?? RD.default.createRoot
  const { clock } = await import('/src/core/clock.ts')
  const W = (await import('/src/ui/egg/Wanna.tsx')).default
  const lines = texts.map((text, i) => ({ index: i, start: 2000 + i * 4000, end: 2000 + i * 4000 + 3500, text, words: [], kind: 'main' }))
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:99999'; document.body.append(el)
  window.__clock = clock
  createRoot(el).render(React.createElement(W, { lyrics: { lines, synced: true }, reduced: false }))
  clock.sync(0, false, undefined, true)
}, texts)
await p.waitForTimeout(800)
await p.screenshot({ path: OUT + 'w-rest.png' })
for (let i = 0; i < texts.length; i++) {
  await p.evaluate((ms) => window.__clock.sync(ms, false, undefined, true), 2000 + i * 4000 + 3200)
  await p.waitForTimeout(900)
  await p.screenshot({ path: OUT + `w-${i}.png` })
}
console.log('errors:', errs.slice(0, 5))
await b.close()
