// The Q in the corner: a pointer that comes near is pulled in and the menu comes out of it; a click while
// it is held opens the menu and nothing behind it; it never pulls a pointer off the player; nothing is
// drawn at rest; keyboard, reduced motion and narrow windows.
//   URL=http://localhost:5341 node tests/q-grip-312.mjs <folder for pictures>
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const OUT = process.argv[2] ?? 'reference/3.12/q'
const URL = process.env.URL ?? 'http://localhost:5341'
import { mkdirSync } from 'node:fs'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, t) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', t) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const held = (p) => p.evaluate(() => document.documentElement.classList.contains('q-held'))
const openN = (p) => p.locator('.qfan[data-open]').count()
const spot = async (p) => { const r = await p.locator('#qtab').first().boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
async function start(w, h, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, ...opts })).newPage()
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(URL); await demo(p).click(); await p.waitForTimeout(2500)
  return p
}
for (const [w, h] of [[1280, 800], [700, 800], [420, 780]]) {
  const p = await start(w, h), tag = `${w}x${h}`
  await p.mouse.move(w * 0.6, h * 0.3); await p.waitForTimeout(600)
  const q = await spot(p)
  ok(!(await held(p)) && !(await openN(p)), `${tag}: at rest it holds nothing`)
  // count the Q's own drawing at rest
  const draws = await p.evaluate(() => new Promise((r) => { const c = document.querySelector('.q-metal').getContext('2d'); let n = 0; const f = c.clearRect; c.clearRect = function (...a) { n++; return f.apply(this, a) }; setTimeout(() => { c.clearRect = f; r(n) }, 1000) }))
  ok(draws === 0, `${tag}: draws nothing while at rest (${draws})`)
  await p.mouse.move(q.x + 100, q.y - 70, { steps: 6 })
  let saw = false
  for (let i = 0; i < 12 && !saw; i++) { saw = await held(p); await p.waitForTimeout(30) }
  ok(saw, `${tag}: a pointer that comes near is caught`)
  await p.waitForTimeout(1300)
  ok(await openN(p) === 1 && !(await held(p)), `${tag}: it is let go and the menu is out`)
  const names = await p.evaluate(() => [...document.querySelectorAll('.qfan-line .w')].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.trim(), r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, +getComputedStyle(e.closest('.qfan-line')).opacity] }))
  ok(names.length === 5 && names.every((n) => n[1]), `${tag}: all five words are inside the window (${names.filter((n) => !n[1]).map((n) => n[0])})`)
  const l = await p.locator('.qfan-line').nth(2).boundingBox()
  await p.mouse.move(l.x + l.width * 0.6, l.y + l.height / 2, { steps: 6 }); await p.waitForTimeout(600)
  ok(await p.locator('.qfan-line').nth(2).getAttribute('data-on') !== null, `${tag}: the line under the pointer is the one it aims at`)
  await p.screenshot({ path: `${OUT}/${tag}-aim.png` })
  await p.mouse.move(w * 0.7, h * 0.2, { steps: 8 }); await p.waitForTimeout(900)
  ok(await openN(p) === 0, `${tag}: it folds away when the pointer leaves`)
  ok(!p.errors.length, `${tag}: no page errors ${p.errors.slice(0, 2)}`)
  await p.context().close()
}
{
  const p = await start(1280, 800), q = await spot(p)
  await p.evaluate(() => { window.__hits = 0; addEventListener('click', (e) => { if (!e.target.closest('.qdial')) window.__hits++ }) })
  await p.mouse.move(600, 300); await p.mouse.move(q.x + 100, q.y - 70, { steps: 6 })
  for (let i = 0; i < 15 && !(await held(p)); i++) await p.waitForTimeout(20)
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(900)
  ok(await openN(p) === 1 && await p.evaluate(() => window.__hits) === 0, 'a click while it is held opens the menu, and nothing behind it is clicked')
  await p.mouse.move(700, 200, { steps: 4 }); await p.waitForTimeout(700)
  ok(await openN(p) === 1, 'opened by a click, it stays')
  await p.mouse.click(700, 200); await p.waitForTimeout(700)
  ok(await openN(p) === 0, 'and a click elsewhere closes it')
  // the player's own buttons
  let pulled = 0, tried = 0
  for (const r of await p.evaluate(() => [...document.querySelectorAll('.transport button, .transport [role=slider]')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }).sort((a, b) => a.x - b.x).slice(0, 4))) {
    await p.mouse.move(r.x + 4, r.y, { steps: 2 }); await p.mouse.move(r.x, r.y, { steps: 2 }); await p.waitForTimeout(250); tried++
    if (await held(p)) pulled++
  }
  ok(tried > 0 && pulled === 0, `never pulls a pointer off the player's buttons (${tried} tried)`)
  await p.mouse.move(700, 200); await p.waitForTimeout(700)
  await p.locator('#qtab').first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  ok(await p.evaluate(() => document.activeElement?.classList.contains('qfan-line')), 'Enter opens it with a line in focus')
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(300)
  ok(await p.evaluate(() => document.activeElement?.hasAttribute('data-on')), 'the arrows walk the lines and the Q aims along')
  await p.keyboard.press('Escape'); await p.waitForTimeout(600)
  ok(await openN(p) === 0 && !(await held(p)), 'Esc puts it away')
  await p.context().close()
}
{
  // it can be carried anywhere, from itself or while it holds the hand, and stays there
  const p = await start(1280, 800), q = await spot(p), near = (a, x, y) => Math.hypot(a.x - x, a.y - y) < 3
  await p.mouse.move(600, 300)
  await p.mouse.move(q.x, q.y); await p.mouse.down(); await p.mouse.move(q.x + 2, q.y + 1); await p.mouse.move(900, 300, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(600)
  ok(near(await spot(p), 900, 300), `dragged, it goes there (${JSON.stringify(await spot(p))})`)
  ok(await openN(p) === 0, 'a drag is not a click: the menu stays shut')
  await p.reload(); await demo(p).click(); await p.waitForTimeout(2500)
  ok(near(await spot(p), 900, 300), 'and is still there after a restart')
  await p.mouse.move(300, 200); await p.waitForTimeout(300); await p.mouse.move(800, 250, { steps: 6 })
  for (let i = 0; i < 15 && !(await held(p)); i++) await p.waitForTimeout(20)
  ok(await held(p), 'it pulls a pointer in from its new place')
  await p.mouse.down(); await p.mouse.move(500, 420, { steps: 30 }); await p.mouse.up(); await p.waitForTimeout(600)
  ok(near(await spot(p), 500, 420) && !(await held(p)), `held and pulled, it comes along (${JSON.stringify(await spot(p))})`)
  await p.mouse.click(500, 420); await p.waitForTimeout(700)
  ok(await openN(p) === 1, 'a click on it there opens the menu')
  await p.keyboard.press('Escape'); await p.mouse.move(200, 200); await p.waitForTimeout(500)
  await p.mouse.move(500, 420); await p.mouse.down(); await p.mouse.move(5000, -900, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(600)
  let s = await spot(p)
  ok(s.x < 1280 && s.x > 1200 && s.y > 0 && s.y < 60, 'thrown out of the window, it stays whole at the edge')
  await p.setViewportSize({ width: 900, height: 600 }); await p.waitForTimeout(700); s = await spot(p)
  ok(s.x < 900 && s.x > 820 && s.y < 60, 'and keeps that corner in a smaller window')
  await p.locator('#qtab').focus(); await p.keyboard.press('Shift+ArrowLeft'); await p.waitForTimeout(600)
  ok(Math.abs((await spot(p)).x - (s.x - 24)) < 2, 'Shift and an arrow move it too')
  ok(!p.errors.length, `no page errors ${p.errors.slice(0, 2)}`)
  await p.context().close()
}
{
  const p = await start(1280, 800, { reducedMotion: 'reduce' }), q = await spot(p)
  await p.mouse.move(600, 300); await p.mouse.move(q.x + 100, q.y - 70, { steps: 6 }); await p.waitForTimeout(400)
  ok(!(await held(p)) && !(await openN(p)), 'reduced motion: no pull')
  await p.mouse.move(q.x + 24, q.y, { steps: 4 }); await p.waitForTimeout(400)
  ok(await openN(p) === 1, 'and on the Q itself the menu is simply there')
  await p.screenshot({ path: `${OUT}/reduced.png` })
  await p.context().close()
}
await b.close()
process.exit(bad ? 1 : 0)
