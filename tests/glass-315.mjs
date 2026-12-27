// The liquid glass controls: the drop sits under the chosen button and stretches on its way, the pop-ups grow out of their buttons, fit, and give the focus back.
//   PORT=5341 node tests/glass-315.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.15/glass'; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function open(opts = {}) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, ...opts })).newPage()
  p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2000)
  return p
}
const style = async (p, id, sel) => { await p.evaluate((i) => window.__hibiqSetStyle(i), id); await p.waitForSelector(sel, { timeout: 60000 }); await p.waitForTimeout(1200); await p.mouse.move(400, 500); await p.mouse.move(410, 480); await p.waitForTimeout(700) }
const shot = (p, n, w = 460, h = 240) => p.screenshot({ path: `${OUT}/${n}.png`, clip: { x: 0, y: 0, width: w, height: h } })
const under = (p, sel) => p.evaluate((s) => { const r = (e) => e.getBoundingClientRect(), d = r(document.querySelector(`${s} > .lq-drop`)), on = document.querySelector(`${s} > [aria-pressed=true]`), o = r(on), j = on.nextElementSibling?.dataset.join !== undefined ? r(on.nextElementSibling) : o; return Math.abs(d.left - o.left) < 1.5 && Math.abs(d.right - j.right) < 1.5 && Math.abs(d.top - o.top) < 1.5 }, sel)
/** click, and watch the drop's width on the way */
const slide = async (p, sel, name) => {
  await p.evaluate((s) => { const d = document.querySelector(`${s} > .lq-drop`); window.__w = []; const t = performance.now(); const f = () => { window.__w.push(d.getBoundingClientRect().width); if (performance.now() - t < 700) requestAnimationFrame(f) }; requestAnimationFrame(f) }, sel)
  await p.locator(sel).getByRole('button', { name }).click(); await p.waitForTimeout(95); await shot(p, `${sel.slice(1)}-slide`); await p.waitForTimeout(900)
  return p.evaluate(() => { const w = window.__w; return { from: w[0], max: Math.max(...w), to: w.at(-1) } })
}
const pop = async (p, name, opener, list) => {
  await p.locator(opener).click(); await p.waitForTimeout(170); await shot(p, `${name}-pop-mid`, 460, 520); await p.waitForTimeout(1100); await shot(p, `${name}-pop`, 460, 520)
  const r = await p.locator(list).boundingBox(), bar = await p.locator('.transport').boundingBox(), vw = p.viewportSize().width
  ok(r.x >= 0 && r.x + r.width <= vw && r.y + r.height < bar.y, `${name}: the pop-up fits (${Math.round(r.width)} x ${Math.round(r.height)})`)
  ok(await p.evaluate((l) => [...document.querySelectorAll(`${l} :is(button, span, p, label)`)].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline' || e.matches('.lm-roll, .lm-roll *, .lm-read')), list), `${name}: no words cut off`)
  await p.keyboard.press('Escape'); await p.waitForTimeout(900)
  ok(await p.locator(list).count() === 0 && await p.evaluate((o) => document.activeElement?.matches(o), opener), `${name}: Esc closes it and gives the focus back`)
  await p.locator(opener).click(); await p.waitForTimeout(900); await p.mouse.click(640, 300); await p.waitForTimeout(900); ok(await p.locator(list).count() === 0, `${name}: a press outside closes it`)
}
let p = await open()
await style(p, 'code', '.code-cam'); await shot(p, 'code'); ok(await under(p, '.code-cam'), 'Code: the drop is under the chosen one')
let w = await slide(p, '.code-cam', 'Zoom'); ok(w.max > Math.max(w.from, w.to) + 15 && await under(p, '.code-cam'), `Code: it stretches over and settles (${w.from.toFixed(0)}, ${w.max.toFixed(0)}, ${w.to.toFixed(0)} px)`); await shot(p, 'code-zoom')
await slide(p, '.code-cam', 'Regular'); ok(await under(p, '.code-cam'), 'Code: and back')
await style(p, 'ipod', '.ipod-finish'); await shot(p, 'ipod'); w = await slide(p, '.ipod-finish', 'Black'); ok(w.max > Math.max(w.from, w.to) + 15 && await under(p, '.ipod-finish'), 'iPod: the drop slides to Black'); ok(await p.locator('.ipod-stage.black').count() === 1, 'iPod: and the player is black'); await shot(p, 'ipod-black'); await slide(p, '.ipod-finish', 'Silver')
await style(p, 'caredit', '.ce-chip'); await p.waitForTimeout(5000); await p.mouse.move(600, 500); await p.waitForTimeout(800); await shot(p, 'caredit'); ok(await under(p, '.ce-chip'), 'Car edit: the drop is under the chosen one and its refresh')
w = await slide(p, '.ce-chip', 'Still'); ok(await under(p, '.ce-chip'), 'Car edit: it slides to Still'); await shot(p, 'caredit-still')
await style(p, 'drive', '.drive-chip'); await p.waitForTimeout(6500); await p.mouse.move(400, 400); await p.waitForTimeout(700); await shot(p, 'drive', 640); ok(await under(p, '.dc-seg'), 'Drive: the drop is under day or night')
await slide(p, '.dc-seg', /./).catch(() => {}); await p.locator('.dc-seg button').nth(1).click(); await p.waitForTimeout(900); ok(await under(p, '.dc-seg'), 'Drive: and slides to night'); await shot(p, 'drive-night', 640)
await style(p, 'neon', '.sfx-bar'); await shot(p, 'neon'); await pop(p, 'neon', '.sfx-more', '.sfx-card'); await p.locator('.sfx-btn').click(); await p.waitForTimeout(700); await shot(p, 'neon-on', 460, 520); await p.keyboard.press('Escape'); await p.locator('.sfx-btn').click().catch(() => {})
await style(p, 'typegarden', '.sets-open'); await shot(p, 'typegarden'); await pop(p, 'typegarden', '.sets-open', '.sets-list')
ok(!p.errs.length, 'no page errors so far'); await p.context().close(); p = await open(); // the demo is short
await style(p, 'ladder', '.whiplash .sets-open'); await shot(p, 'whiplash'); await pop(p, 'whiplash', '.sets-open', '.sets-list')
for (const n of ['Dusk', 'Aurora', 'Ember', 'Candy', 'Citrus', 'Lagoon']) {
  await p.mouse.move(500 + Math.random() * 99, 420); await p.waitForTimeout(350); if (!(await p.locator('.sets-list').count())) await p.locator('.sets-open').click(); await p.waitForTimeout(300)
  await p.getByRole('radio', { name: n }).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(900)
  await p.waitForFunction(() => document.querySelectorAll('.wl-w.on').length > 1, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(350)
  await p.screenshot({ path: `${OUT}/grad-${n.toLowerCase()}.png` })
}
ok(!p.errs.length, `no page errors ${p.errs.slice(0, 2)}`); await p.context().close()
p = await open({ viewport: { width: 600, height: 900 } })
for (const [id, o, l] of [['ladder', '.sets-open', '.sets-list'], ['neon', '.sfx-more', '.sfx-card']]) { await style(p, id, o); await p.locator(o).click(); await p.waitForTimeout(1200); const r = await p.locator(l).boundingBox(); ok(r.x >= 0 && r.x + r.width <= 600, `narrow ${id}: the pop-up fits`); await p.screenshot({ path: `${OUT}/narrow-${id}.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(800) }
await p.context().close()
p = await open({ reducedMotion: 'reduce' })
await style(p, 'ipod', '.ipod-finish'); await p.locator('.ipod-finish button').nth(1).click(); await p.waitForTimeout(60); ok(await under(p, '.ipod-finish'), 'reduced motion: the drop is simply there')
await style(p, 'ladder', '.sets-open'); await p.locator('.sets-open').click(); await p.waitForTimeout(250); const still = await p.locator('.sets-list').boundingBox(); await p.waitForTimeout(400); const later = await p.locator('.sets-list').boundingBox(); ok(still && later.y === still.y, 'reduced motion: the pop-up does not travel')
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
