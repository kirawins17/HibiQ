// Drives an open Vespera window over its debug port: enter, walk, look, frames per second, sound graph, memory.
//   node tests/vespera-window.mjs <out> [query]     (Vespera started with --remote-debugging-port=9377 --mute-audio)
import { chromium } from 'playwright'
const [out, q = ''] = process.argv.slice(2)
const b = await chromium.connectOverCDP('http://127.0.0.1:9377'), p = b.contexts()[0].pages()[0]
const errs = []
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('requestfailed', (r) => errs.push('failed ' + r.url()))
const off = []; p.on('request', (r) => { if (!/localhost|127\.0\.0\.1|^blob:|^data:/.test(r.url())) off.push(r.url()) })
await p.addInitScript(() => { const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ac = this; const an = this.createAnalyser(); window.__an = an } }; const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (d, ...r) { if (d === window.__ac?.destination && this !== window.__an) c.call(this, window.__an); return c.call(this, d, ...r) } })
const t0 = Date.now(), u = new URL(p.url()); u.search = q
await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 120000 }); console.log('loaded after', Date.now() - t0, 'ms', p.url())
await p.mouse.click(640, 300); await p.waitForTimeout(4000)
await p.screenshot({ path: `${out}/a.png` })
const fps = () => p.evaluate(() => new Promise((r) => { const d = []; let l = performance.now(); const f = (n) => { d.push(n - l); l = n; d.length < 300 ? requestAnimationFrame(f) : (d.sort((a, b) => a - b), r({ fps: +(1000 / (d.reduce((a, b) => a + b) / d.length)).toFixed(1), p95: +d[285].toFixed(1) })) }; requestAnimationFrame(f) }))
console.log('standing', await fps())
const place = () => p.evaluate(() => localStorage.getItem('vespera.place'))
await p.waitForTimeout(2500); const before = await place()
await p.keyboard.down('w'); const walking = await fps(); await p.waitForTimeout(2500); await p.keyboard.up('w'); await p.waitForTimeout(3000)
console.log('walking', walking, before, '->', await place())
await p.mouse.move(700, 400); await p.mouse.down(); await p.mouse.move(400, 380, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(800)
await p.screenshot({ path: `${out}/b.png` })
console.log('sound', await p.evaluate(() => { const d = new Float32Array(2048); window.__an.getFloatTimeDomainData(d); return { state: window.__ac.state, peak: +Math.max(...d.map(Math.abs)).toFixed(3) } }))
console.log('errors', errs.slice(0, 5), 'outside requests', off)
await b.close()
