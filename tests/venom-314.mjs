// The Venom on the menu's Q: pictures of every state, what a frame costs, and no drawing while it is left alone.
//   PORT=5341 node tests/venom-314.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
const OUT = 'reference/3.15/venom'; mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => {
  window.__puts = []
  const put = CanvasRenderingContext2D.prototype.putImageData
  CanvasRenderingContext2D.prototype.putImageData = function (...a) { window.__puts.push(performance.now()); return put.apply(this, a) }
})
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
const mid = async () => { const r = await p.locator('#qtab').boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
const shot = async (name, r = 190) => { const [x, y] = await mid(); const X = Math.max(0, x - r), Y = Math.max(0, y - r); await p.screenshot({ path: `${OUT}/${name}.png`, clip: { x: X, y: Y, width: Math.min(r * 2, 1280 - X), height: Math.min(r * 2, 800 - Y) } }) }
const puts = () => p.evaluate(() => window.__puts.length)
// bring the Q to the middle
let [x, y] = await mid()
await p.mouse.move(700, 300); await p.mouse.move(720, 320); await p.waitForTimeout(500); await p.mouse.move(x, y); await p.waitForTimeout(60); await p.mouse.down(); await p.mouse.move(x + 60, y - 40, { steps: 4 }); await p.mouse.move(620, 420, { steps: 14 }); await shot('drag'); await p.mouse.up(); await p.waitForTimeout(250)
await p.mouse.move(1000, 120); await p.waitForTimeout(2600)
const n0 = await puts(); await p.waitForTimeout(1500); ok((await puts()) === n0, `left alone it draws nothing (${(await puts()) - n0})`)
await shot('rest', 90);
[x, y] = await mid()
// near, caught, then pulled away until it tears
await p.mouse.move(x + 120, y - 70); await p.waitForTimeout(120); await shot('reach')
await p.mouse.move(x + 138, y - 80); await p.waitForTimeout(70); await shot('hold')
const film = p.evaluate(() => new Promise((r) => { const cv = document.querySelector('.q-metal'), o = []; const t0 = performance.now(); const f = () => { o.push([Math.round(performance.now() - t0), cv.toDataURL()]); if (performance.now() - t0 < 520) requestAnimationFrame(f); else r(o) }; requestAnimationFrame(f) }))
await p.mouse.move(x + 330, y - 190)
const frames = await film; rmSync(`${OUT}/tear`, { recursive: true, force: true }); mkdirSync(`${OUT}/tear`, { recursive: true })
frames.forEach(([t, u]) => writeFileSync(`${OUT}/tear/${String(t).padStart(3, '0')}.png`, Buffer.from(u.split(',')[1], 'base64')))
await p.mouse.move(1200, 100); await p.waitForTimeout(1800)
await p.locator('#qtab').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(110); await shot('opening', 330); await p.waitForTimeout(800)
await shot('open', 330); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(130); await shot('moving', 330); await p.waitForTimeout(700); await shot('open2', 330)
await p.waitForTimeout(2600); const n1 = await puts(); await p.waitForTimeout(1000); ok((await puts()) === n1, 'open and left alone, it lies still too')
// cost: frame gaps while it walks the words
const g = await p.evaluate(async () => { const o = []; let l = performance.now(); for (let i = 0; i < 120; i++) { if (i % 24 === 0) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); o.push(n - l); l = n } o.sort((a, z) => a - z); return [o[60], o[108]] })
ok(g[1] < 22, `smooth while it moves round the words (half under ${g[0].toFixed(1)}, 9 in 10 under ${g[1].toFixed(1)} ms)`)
const cost = await p.evaluate(async () => { const { makeVenom } = await import('/src/ui/venom.ts'); const c = document.createElement('canvas'); c.width = c.height = 960; const g = c.getContext('2d'); g.setTransform(1.5, 0, 0, 1.5, 480, 480); const v = makeVenom(320); const ps = Array.from({ length: 24 }, (_, i) => ({ ax: i * 11 - 20, ay: 0, ar: 20, bx: i * 11 - 8, by: 4, br: 20 })); for (let i = 0; i < 20; i++) v.draw(g, ps, i * 16, 1.5); const t = performance.now(); for (let i = 0; i < 60; i++) v.draw(g, ps, i * 16, 1.5); return (performance.now() - t) / 60 })
ok(cost < 6, `the biggest body takes ${cost.toFixed(2)} ms a frame`)
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
