// The new moving parts of 3.14, filmed: the Q pulled until it tears, the queue growing and closing, the iPod
// raised and pocketed in Vespera. No part of the screen may flash more than 3 times in any second (WCAG
// 2.3.1, brightness), and with reduced motion the Q and the queue change without a film.
//   PORT=5341 node tests/motion-314.mjs       (needs ffmpeg)
import { demo as playDemo } from './_demo.mjs'
import { chromium } from 'playwright'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const BASE = `http://localhost:${process.env.PORT ?? 5341}`, dir = mkdtempSync(join(tmpdir(), 'motion-'))
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
// worst count of flashes in any second over cells of 16 x 16 px, where at least a quarter of a 341 x 256 tile goes through it
function flashes(file) {
  const W = 80, H = 50, TX = 21, TY = 16
  const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=25,scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 29 }).stdout
  const lin = Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  const n = raw.length / (W * H) | 0, cell = Array.from({ length: W * H }, () => ({ lo: 1, hi: 0, dir: 0, turns: [] }))
  let worst = 0
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < W * H; i++) {
      const c = cell[i], x = lin[raw[f * W * H + i]]
      c.hi = Math.max(c.hi, x); c.lo = Math.min(c.lo, x)
      if (c.dir <= 0 && x - c.lo >= 0.1 && c.lo < 0.8) { c.dir = 1; c.hi = x; c.turns.push(f) } else if (c.dir >= 0 && c.hi - x >= 0.1 && x < 0.8) { c.dir = -1; c.lo = x; c.turns.push(f) }
      c.turns = c.turns.filter((t) => f - t < 25)
    }
    for (let y = 0; y + TY <= H; y += 4) for (let x = 0; x + TX <= W; x += 4) {
      const t = []; for (let v = 0; v < TY; v++) for (let u = 0; u < TX; u++) t.push(cell[(y + v) * W + x + u].turns.length >> 1)
      worst = Math.max(worst, t.sort((p, q) => q - p)[t.length >> 2])
    }
  }
  return { n, worst }
}
async function film(name, go, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir, size: { width: 1280, height: 800 } }, ...opts }), p = await c.newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.route(/__nowplaying/, (r) => r.abort())
  await go(p); await c.close()
  const r = flashes(await p.video().path())
  ok(r.n > 20 && r.worst <= 3 && !errs.length, `${name}: at most ${r.worst} flashes in a second (${r.n} frames)${errs.length ? ' ' + errs[0] : ''}`)
}
const demo = async (p) => { await p.goto(BASE); await playDemo(p).click(); await p.waitForTimeout(2500) }
const pull = async (p) => {
  const r = await p.locator('#qtab').boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2
  await p.mouse.move(700, 300); await p.mouse.move(720, 320); await p.waitForTimeout(500)
  for (let i = 0; i < 3; i++) { await p.mouse.move(x + 60, y - 40, { steps: 5 }); await p.mouse.move(x + 138, y - 80, { steps: 5 }); await p.mouse.move(x + 420, y - 200, { steps: 6 }); await p.waitForTimeout(700) }
}
const queue = async (p) => { for (let i = 0; i < 3; i++) { await p.mouse.move(600, 700 + i); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('[data-queue]').click()); await p.waitForTimeout(900); await p.keyboard.press('Escape'); await p.waitForTimeout(700) } }
{ // the counter has to catch a strobe, or it proves nothing
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir, size: { width: 1280, height: 800 } } }), p = await c.newPage()
  await p.setContent('<style>@keyframes s{0%,49%{background:#000}50%,100%{background:#fff}}body{animation:s .2s infinite}</style>'); await p.waitForTimeout(3000); await c.close()
  const r = flashes(await p.video().path()); ok(r.worst > 3, `a strobe is caught (${r.worst})`)
}
await film('the Q pulled until it tears', async (p) => { await demo(p); await pull(p) })
await film('the queue', async (p) => { await demo(p); await queue(p) })
await film('the iPod in Vespera', async (p) => {
  await p.addInitScript(() => localStorage.setItem('vespera.gfx', 'medium')); await p.goto(`${BASE}/vespera/index.html`)
  await p.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 90000 }); await p.mouse.click(640, 300); await p.waitForTimeout(1500)
  for (const k of ['r', 'r', 'g', 'g', 'r', 'r', 'g', 'g', 'Tab', 'Tab']) { await p.keyboard.press(k); await p.waitForTimeout(450) }
})
const draws = async (opts) => {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts }), p = await c.newPage(); await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => { window.__puts = 0; const put = CanvasRenderingContext2D.prototype.putImageData; CanvasRenderingContext2D.prototype.putImageData = function (...a) { window.__puts++; return put.apply(this, a) } })
  await demo(p); const n = await p.evaluate(() => window.__puts); await pull(p); const m = (await p.evaluate(() => window.__puts)) - n; await c.close(); return m
}
const full = await draws({}), calm = await draws({ reducedMotion: 'reduce' })
ok(full > 60 && calm < 6, `reduced motion: the Q stays still when the pointer comes near (${calm} drawings, ${full} without it)`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
