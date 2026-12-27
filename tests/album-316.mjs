// 3.16 part 5: album mode's water ground (WebGL, or the CSS fallback), the cover on top, no errors, frame time.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/album'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
await p.mouse.move(700, 600); await p.waitForTimeout(300)
await p.locator('.dock-art, .rd-art').first().click(); await p.waitForTimeout(3200)
const w = await p.evaluate(() => { const e = document.querySelector('.av-water'); return e ? { tag: e.tagName, ready: e.dataset?.ready, css: e.classList.contains('css'), op: getComputedStyle(e).opacity } : null })
ok(!!w && (w.ready === '1' || w.css), `water layer up ${JSON.stringify(w)}`)
const ft = await p.evaluate(() => new Promise((r) => { const t = []; let l = performance.now(); const f = (n) => { t.push(n - l); l = n; t.length < 120 ? requestAnimationFrame(f) : r(t.reduce((a, b) => a + b) / t.length) }; requestAnimationFrame(f) }))
ok(ft < 41.7, `frame time ${ft.toFixed(2)} ms (24 fps floor 41.7)`)
await p.screenshot({ path: `${OUT}/album.png` })
await p.waitForTimeout(2000); await p.screenshot({ path: `${OUT}/album-2s.png` })
await p.mouse.click(200, 450); await p.waitForTimeout(1800)
ok(await p.locator('.album-view').count() === 1, 'a click on the water keeps album mode')
await p.locator('.av-cover').click(); await p.waitForTimeout(1800)
ok(!(await p.locator('.album-view').count()), 'a click on the cover closes album mode')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
