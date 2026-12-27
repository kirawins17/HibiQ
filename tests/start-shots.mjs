// Start page and startup animation: screenshots at the brief's widths, the "More ways" state, and a
// frame strip of the intro (forced on; automated runs skip it otherwise). Against the built preview.
// Usage: PORT=5320 node tests/start-shots.mjs [tag]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const port = process.env.PORT || 5320, tag = process.argv[2] || 'after'
const out = `reference/overnight/${tag}/start`
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const sizes = [[360, 740], [390, 844], [768, 1024], [1366, 768], [1600, 900]]
const res = {}
for (const [w, h] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://127.0.0.1:${port}/`); await p.waitForTimeout(1200)
  const fit = await p.evaluate(() => { const m = document.querySelector('.start'); return { scroll: m.scrollHeight > m.clientHeight + 1, docScroll: document.documentElement.scrollHeight > innerHeight + 1 } })
  await p.screenshot({ path: `${out}/start-${w}.png` })
  await p.click('.start-more'); await p.waitForTimeout(450)
  const fit2 = await p.evaluate(() => { const m = document.querySelector('.start'); return m.scrollHeight > m.clientHeight + 1 })
  await p.screenshot({ path: `${out}/start-more-${w}.png` })
  res[w] = { scrolls: fit.scroll || fit.docScroll, scrollsWithMore: fit2, errors: errs.length }
  await p.close()
}
console.log(JSON.stringify(res))
// intro frame strip
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.addInitScript(() => localStorage.setItem('hibiq.force-intro', '1'))
await p.goto(`http://127.0.0.1:${port}/`)
const t0 = Date.now(); let k = 0
while (Date.now() - t0 < 2000) { const t = Date.now() - t0; await p.screenshot({ path: `${out}/intro-${String(k++).padStart(2, '0')}-${t}ms.png` }) }
const fps = await p.evaluate(() => new Promise((r) => { localStorage.removeItem('hibiq.force-intro'); sessionStorage.removeItem('hibiq.intro-played'); localStorage.setItem('hibiq.force-intro', '1'); r(0) }))
// frame timing: reload with the intro and count rAF intervals while it runs
await p.reload(); 
const timing = await p.evaluate(() => new Promise((r) => { const ts = []; const f = (t) => { ts.push(t); if (document.querySelector('.startup-intro')) requestAnimationFrame(f); else { const d = ts.slice(1).map((x, i) => x - ts[i]); d.sort((a, b) => a - b); r({ frames: ts.length, ms: Math.round(ts.at(-1) - ts[0]), p50: d[d.length >> 1]?.toFixed(1), p95: d[Math.floor(d.length * 0.95)]?.toFixed(1), worst: d.at(-1)?.toFixed(1) }) } }; requestAnimationFrame(f) }))
console.log('intro', JSON.stringify(timing), 'frames saved', k)
await b.close()
