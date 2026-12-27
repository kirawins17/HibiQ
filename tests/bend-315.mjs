// The glass that bends: a checkerboard with words behind the player bar and a pop-up must curve in along all four edges, at each size.
//   PORT=5341 node tests/bend-315.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.15/bend'; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function open(opts) {
  const p = await (await b.newContext(opts)).newPage()
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2000)
  await p.evaluate(() => window.__hibiqSetStyle('ladder')); await p.waitForSelector('.whiplash .sets-open'); await p.waitForTimeout(1200)
  return p
}
const board = (p, sel) => p.evaluate((sel) => {
  const d = document.createElement('div'); d.id = 'board'
  d.style.cssText = 'position:absolute;inset:0;z-index:5;pointer-events:none;overflow:hidden;font:700 22px/32px sans-serif;color:#06c;background:repeating-conic-gradient(#fff 0 25%,#222 0 50%) 0 0/32px 32px'
  d.textContent = 'glass bends these words '.repeat(400)
  document.querySelector(sel).before(d)
}, sel)
const bend = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s), v = e.style.getPropertyValue('--bend'), f = v && document.getElementById(v.slice(5, -1)); return { v, w: f && +f.getAttribute('width'), ew: e.offsetWidth, used: getComputedStyle(e).backdropFilter } }, sel)
for (const [name, opts] of [['1280', { viewport: { width: 1280, height: 800 } }], ['1920x1.25', { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.25 }], ['narrow', { viewport: { width: 600, height: 900 }, deviceScaleFactor: 1.5 }]]) {
  const p = await open(opts), { height } = opts.viewport
  await p.mouse.move(400, 400); await p.mouse.move(420, 380); await p.waitForTimeout(800)
  let s = await bend(p, '.transport'); ok(s.w === s.ew && s.used.startsWith('url('), `${name}: the bar bends, its lens is its size (${s.w})`)
  await p.screenshot({ path: `${OUT}/bar-${name}.png`, clip: { x: 0, y: height - 190, width: opts.viewport.width, height: 190 } })
  await p.locator('.sets-open').click(); await p.waitForTimeout(2300); await p.mouse.move(410, 390)
  s = await bend(p, '.lm-skin'); ok(s.w === s.ew && s.used.startsWith('url('), `${name}: so does the pop-up`)
  await p.screenshot({ path: `${OUT}/pop-${name}.png`, clip: { x: 0, y: 0, width: 520, height: 620 } })
  await board(p, '.sets'); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/board-pop-${name}.png`, clip: { x: 0, y: 0, width: 420, height: 520 } }); await p.evaluate(() => document.getElementById('board').remove())
  await p.keyboard.press('Escape'); await board(p, '.transport'); await p.mouse.move(400, 500); await p.waitForTimeout(1100)
  await p.screenshot({ path: `${OUT}/board-bar-${name}.png`, clip: { x: 0, y: height - 190, width: opts.viewport.width, height: 190 } }); await p.evaluate(() => document.getElementById('board').remove())
  if (name === '1280') { await p.setViewportSize({ width: 1100, height: 700 }); await p.waitForTimeout(700); s = await bend(p, '.transport'); ok(s.w === s.ew, `resized: a new lens (${s.w})`) }
  ok(!p.errs.length, `${name}: no page errors ${p.errs.slice(0, 2)}`); await p.context().close()
}
const p = await open({ viewport: { width: 1280, height: 800 } })
await p.evaluate(() => window.__hibiqGpu && window.__hibiqGpu.tiers.set('ladder', 2)); await p.evaluate(() => window.__hibiqSetStyle('ladder'))
await p.evaluate(() => localStorage.setItem('hibiq.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('hibiq.settings') || '{}'), state: { ...(JSON.parse(localStorage.getItem('hibiq.settings') || '{}').state), lowPower: 'on' } }))); await p.reload()
await demo(p).click(); await p.waitForTimeout(2500)
const s = await bend(p, '.transport'); ok(!s.v && s.used.startsWith('blur('), 'low power: the plain blur')
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
