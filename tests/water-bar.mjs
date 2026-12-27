// 3.9 H: the bottom bar's water. It stirs while the music plays, a press sends a ripple, a pause lets
// it settle and then stop drawing, and reduced motion keeps it still. Plus what it costs in frames.
//   URL=http://localhost:5341 node tests/water-bar.mjs
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.9'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: process.env.CHANNEL, args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => { localStorage.setItem('hibiq.lastSource', 'desktop'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', startupIntro: false }, version: 5 })); window.__on = true
  // count each canvas's draws: the bar's clock and seek line move too, so pixels alone cannot tell
  window.__draws = {}
  const real = WebGLRenderingContext.prototype.drawArrays
  WebGLRenderingContext.prototype.drawArrays = function (...a) { const k = this.canvas.className || 'other'; window.__draws[k] = (window.__draws[k] ?? 0) + 1; return real.apply(this, a) }
})
await p.goto(process.env.URL ?? 'http://localhost:5341')
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
await p.evaluate(() => import('/src/core/session.ts').then((m) => m.startExternal({ track: { id: 't:w', title: 'Blinding Lights', artist: 'The Weeknd', album: '', durationMs: 200000 }, position: () => 30000 + (performance.now() % 100000), playing: () => window.__on, toggle: () => (window.__on = !window.__on), seek: () => {} })))
await p.waitForTimeout(2500)
await p.mouse.move(683, 700)
await p.waitForTimeout(600)
ok(await p.locator('.transport .tp-water').count() === 1, 'the bar has its water')
console.log('draws so far', JSON.stringify(await p.evaluate(() => window.__draws)), await p.evaluate(() => document.querySelector('.transport').className))
const bar = await p.locator('.transport').boundingBox()
const clip = { x: bar.x - 14, y: bar.y - 14, width: bar.width + 28, height: bar.height + 28 }
const pixels = (n) => p.screenshot({ clip, path: `${OUT}/water-bar-${n}.png` })
// did the bar's water draw during `ms`? (a screenshot is kept for looking at)
const differ = async (a, ms) => { await pixels(a); const n0 = await p.evaluate(() => window.__draws['tp-water'] ?? 0); await p.waitForTimeout(ms); return (await p.evaluate(() => window.__draws['tp-water'] ?? 0)) - n0 > 0 }
ok(await differ('playing', 400), 'playing: the surface moves')
// pause: it settles, then stops drawing
await p.evaluate(() => { window.__on = false; window.__playback.setState({ playing: false }) })
await p.waitForTimeout(3500)
ok(!(await differ('paused', 700)), 'paused: it settles and stops drawing')
await p.mouse.click(bar.x + 300, bar.y + 10)
ok(await differ('click', 120), 'a press while paused sends a ripple')
await p.waitForTimeout(3000)
ok(!(await differ('after-click', 700)), 'and it settles again')
// readable: the song title over the water stays light on dark
const tc = await p.evaluate(() => getComputedStyle(document.querySelector('.transport .dock-meta b') ?? document.querySelector('.transport')).color)
console.log('title colour', tc)
await p.evaluate(() => { window.__on = true; window.__playback.setState({ playing: true }) })
await p.waitForTimeout(800)
ok(await differ('playing-again', 400), 'playing again: it stirs again')
const ms = () => p.evaluate(() => new Promise((res) => { const t = []; const f = (n) => { t.push(n); if (t.length < 240) return requestAnimationFrame(f); const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); res(+(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1)) }; requestAnimationFrame(f) }))
const withWater = await ms()
const s = await p.addStyleTag({ content: '.transport .tp-water { display: none !important }' })
await p.waitForTimeout(300)
const without = await ms()
await s.evaluate((e) => e.remove())
console.log(`frames a second, playing: ${withWater} with the bar's water, ${without} without`)
// reduced motion: still
await p.emulateMedia({ reducedMotion: 'reduce' })
await p.waitForTimeout(1500)
ok(!(await differ('reduced', 600)), 'reduced motion: the water is still')
ok(!errors.length, 'no page errors ' + errors.join(' | '))
await b.close()
process.exit(bad ? 1 : 0)
