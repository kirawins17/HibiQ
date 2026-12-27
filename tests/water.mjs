// 3.8: the top bar's water. Frames of the drop travelling, the album view (nothing open), and what it costs.
//   URL=http://localhost:5341 node tests/water.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL, args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()))
await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
await p.goto(process.env.URL ?? 'http://localhost:5341')
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
const cover = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#0e2f6b"/><circle cx="380" cy="240" r="190" fill="#3f9cff"/></svg>')}`
const song = (id, artUrl) => p.evaluate(({ id, artUrl }) => import('/src/core/session.ts').then((m) => m.startExternal({ track: { id, title: 'Blinding Lights', artist: 'The Weeknd', album: '', durationMs: 200000, artUrl }, position: () => 30000 + performance.now() % 100000, playing: () => true, toggle: () => {}, seek: () => {} })), { id, artUrl })
await song('t:blue', cover)
await p.waitForTimeout(2500)
console.log('gpu', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); const x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?' }))
ok(await p.evaluate(() => document.querySelector('.dock-nav').classList.contains('wet')), 'the shader compiled')
const clip = { x: 483, y: 0, width: 400, height: 84 }
const shot = (n) => p.screenshot({ path: `${OUT}/water-${n}.png`, clip })
await p.mouse.move(683, 300); await shot('0-rest')
await p.getByRole('button', { name: 'Search' }).focus()
await p.evaluate(() => { window.__slow = true })
await p.getByRole('button', { name: 'Listen' }).click()
for (let i = 1; i <= 5; i++) { await p.waitForTimeout(40); await shot(`${i}-to-listen`) }
await p.waitForTimeout(900); await shot('6-listen')
await p.mouse.move(700, 36); await p.waitForTimeout(500); await shot('7-hover')
await p.mouse.move(683, 300)
await p.keyboard.press('Escape'); await p.waitForTimeout(900)
await p.keyboard.press('v'); await p.waitForTimeout(1200); await shot('8-album')
await p.keyboard.press('v'); await p.waitForTimeout(900)
const ms = () => p.evaluate(() => new Promise((res) => { const t = []; const f = (n) => { t.push(n); if (t.length < 240) return requestAnimationFrame(f); const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); res({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95: +d[Math.floor(d.length * .95)].toFixed(1) }) }; requestAnimationFrame(f) }))
console.log('with water', JSON.stringify(await ms()))
const el = await p.addStyleTag({ content: '.dock-nav { display: none !important }' }); await p.waitForTimeout(400)
console.log('no top bar ', JSON.stringify(await ms()))
await el.evaluate((e) => e.remove())
// the icon has to read on the drop whatever the cover
for (const [name, bg, spot] of [['white', '#f4f4f2', '#222'], ['yellow', '#ffd60a', '#ffe873'], ['red', '#b3001b', '#ff3b30'], ['pink', '#ffb3d9', '#ff7ac0']]) {
  await song(`t:${name}`, `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="${bg}"/><circle cx="300" cy="300" r="90" fill="${spot}"/></svg>`)}`)
  await p.mouse.move(683, 300 + Math.random() * 40)
  await p.waitForTimeout(2600)
  await p.mouse.move(683, 340)
  await p.waitForTimeout(700)
  await shot(`c-${name}`)
}
ok(!errors.length, `no errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
process.exit(bad ? 1 : 0)
