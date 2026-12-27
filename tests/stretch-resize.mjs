// Stretch after the window changes size: the picture is repainted at the new size and no word is cut off.
//   node tests/stretch-resize.mjs http://127.0.0.1:5341
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 700, height: 500 } })
const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'stretch' }, version: 6 })))
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
await demo(p).click()
await p.locator('.str-line').waitFor({ timeout: 60000 })
await p.keyboard.press('Space') // paused, so no new line can repaint it for us
await p.waitForTimeout(800)
const line = await p.locator('.str-line').getAttribute('aria-label')
for (const [w, h] of [[1500, 800], [420, 760]]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(700)
  const m = await p.evaluate(() => { const c = document.querySelector('.str-shot'), r = document.querySelector('.stretch').getBoundingClientRect(); return { canvas: c.width / c.height, box: r.width / r.height, out: [...document.querySelectorAll('.str-w')].filter((e) => { const q = e.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1 }).length, line: document.querySelector('.str-line')?.getAttribute('aria-label') } })
  ok(m.line === line, `${w}x${h}: still the same line, so only the resize can have repainted it`)
  ok(Math.abs(m.canvas - m.box) < .02, `${w}x${h}: the picture has the window's shape (${m.canvas.toFixed(2)} / ${m.box.toFixed(2)})`)
  ok(m.out === 0, `${w}x${h}: no word leaves the window`)
}
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
