// The menu's switches: a drop under the chosen one that flows to the next; the style previews in red and black, real colour under the pointer.
//   PORT=5341 node tests/menu-glass-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/p1'; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
await p.screenshot({ path: `${OUT}/duo-look.png` })
const card = p.locator('.sp-body .sp-pick').nth(2); await card.hover(); await p.waitForTimeout(700)
await p.screenshot({ path: `${OUT}/duo-hover.png`, clip: { x: 640, y: 300, width: 800, height: 520 } })
await p.getByRole('tab').nth(2).click(); await p.waitForTimeout(1000)
const seg = p.locator('.mn-card:not([hidden]) .gl-seg[aria-label="Alignment"]'); await seg.scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
const box = await seg.boundingBox(), clip = { x: box.x - 20, y: box.y - 50, width: box.width + 40, height: box.height + 80 }
const under = () => seg.evaluate((s) => { const d = s.querySelector('.lq-drop').getBoundingClientRect(), o = s.querySelector('[data-state=on]').getBoundingClientRect(); return Math.abs(d.left - o.left) < 1.5 && Math.abs(d.right - o.right) < 1.5 })
ok(await under(), 'the drop is under the chosen one')
await seg.evaluate((s) => { const d = s.querySelector('.lq-drop'); window.__w = []; const t = performance.now(); const f = () => { window.__w.push(d.getBoundingClientRect().width); if (performance.now() - t < 700) requestAnimationFrame(f) }; requestAnimationFrame(f) })
await seg.locator('.gl-seg-item').last().click(); await p.waitForTimeout(110)
await p.screenshot({ path: `${OUT}/seg-mid.png`, clip }); await p.waitForTimeout(900)
const w = await p.evaluate(() => ({ from: window.__w[0], max: Math.max(...window.__w), to: window.__w.at(-1) }))
ok(w.max > Math.max(w.from, w.to) + 20 && await under(), `it stretches over and settles (${w.from.toFixed(0)}, ${w.max.toFixed(0)}, ${w.to.toFixed(0)})`)
await p.screenshot({ path: `${OUT}/seg-after.png`, clip })
await seg.getByRole('radio', { name: 'Centre' }).click(); await p.waitForTimeout(900)
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
