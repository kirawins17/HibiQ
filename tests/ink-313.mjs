// Type Garden's colour change, frame by frame.   BASE=http://127.0.0.1:5341 node tests/ink-313.mjs <out>
import { demo } from './_demo.mjs'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const out = process.argv[2] ?? 'reference/3.13/ink', BASE = process.env.BASE ?? 'http://127.0.0.1:5341'; mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] }); let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const open = async (o = {}) => { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, ...o })).newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.route(/__nowplaying/, (r) => r.abort())
  // the page's clock can be slowed, so a picture can be taken of any moment
  await p.addInitScript(() => { const n = performance.now.bind(performance); let k = 1, a = 0, c = 0; performance.now = () => c + (n() - a) * k; window.__slow = (v) => { c = performance.now(); a = n(); k = v } })
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1200); await p.evaluate(() => window.__hibiqSetStyle('typegarden')); await p.waitForSelector('.tg-canvas'); await p.waitForTimeout(3500); await p.mouse.move(400, 400); return p }
const px = (p, x, y) => p.evaluate(([x, y]) => { const c = document.querySelector('.tg-canvas'), k = c.width / c.clientWidth, d = c.getContext('2d').getImageData(x * k, y * k, 1, 1).data; if (d[3] < 255) return getComputedStyle(document.querySelector('.typegarden')).backgroundColor; return `rgb(${d[0]}, ${d[1]}, ${d[2]})` }, [x, y])
const p = await open()
for (const [i, name] of ['Butter', 'Tomato', 'Moss'].entries()) {
  await p.mouse.move(60, 60); if (!(await p.locator('.sets-list').count())) await p.locator('.sets-open').click()
  await p.evaluate(() => window.__slow(0.06)); await p.getByRole('radio', { name }).click()
  for (let s = 0; s < 4; s++) { await p.waitForTimeout(1900); await p.screenshot({ path: `${out}/${i}${s}.png` }) }
  await p.evaluate(() => window.__slow(1)); await p.waitForTimeout(900)
  ok((await px(p, 1270, 500)) === { Butter: 'rgb(252, 230, 164)', Tomato: 'rgb(245, 40, 15)', Moss: 'rgb(23, 56, 43)' }[name], `${name} covers everything after it: ${await px(p, 1270, 500)}`)
}
ok(!p.errs.length, `no page errors ${p.errs}`)
const q = await open({ reducedMotion: 'reduce' }); await q.locator('.sets-open').click(); await q.getByRole('radio', { name: 'Paper' }).click(); await q.waitForTimeout(60)
ok((await px(q, 1270, 500)) === 'rgb(243, 239, 228)', 'reduced motion: the colour is simply there')
await b.close(); process.exit(bad ? 1 : 0)
