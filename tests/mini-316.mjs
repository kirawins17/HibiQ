// 3.16 part 4: the mini player at its three sizes, following the main window's demo song: the ring runs
// round the edge, the line is sung, each size shows its own controls.  PORT=5341 node tests/mini-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/mini'; mkdirSync(OUT, { recursive: true })
const BASE = `http://127.0.0.1:${process.env.PORT ?? 5341}`
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } })
const main = await ctx.newPage()
await main.route(/__nowplaying/, (r) => r.abort())
await main.goto(BASE); await demo(main).click(); await main.waitForTimeout(3000)
const fails = []
const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
const SIZES = { small: [340, 76], medium: [420, 96], large: [520, 120] }
for (const [size, [w, h]] of Object.entries(SIZES)) {
  const p = await ctx.newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.setViewportSize({ width: w, height: h })
  // the shell's prefs, the only part of window.hibiq the mini reads for its size
  await p.addInitScript((size) => {
    const own = { shellPrefs: async () => ({ hotkeys: false, hotkeyList: [], mini: { size, opacity: 0.9, snap: true }, miniPinned: true }) }
    // everything else the app asks of the shell: listeners that never fire, calls that do nothing
    const any = new Proxy(function () {}, { get: (_, k) => (k === 'then' || typeof k === 'symbol' ? undefined : any), apply: () => any })
    window.hibiq = new Proxy(own, { get: (t, k) => (k in t ? t[k] : any) })
  }, size)
  await p.goto(`${BASE}/#mini`); await p.waitForTimeout(2500)
  const cls = await p.locator('.mini').getAttribute('class')
  ok(cls.includes(`size-${size}`), `${size}: capsule sized (${cls})`)
  const off1 = await p.evaluate(() => parseFloat(document.querySelector('.mini-ring-run')?.style.strokeDashoffset ?? 'NaN'))
  await p.waitForTimeout(1500)
  const off2 = await p.evaluate(() => parseFloat(document.querySelector('.mini-ring-run')?.style.strokeDashoffset ?? 'NaN'))
  ok(off1 > 0 && off1 < 1 && off2 < off1, `${size}: ring runs (${off1.toFixed(4)} -> ${off2.toFixed(4)})`)
  const line = await p.locator('.mini-line').first().innerText()
  ok(line.trim().length > 0, `${size}: sung line "${line.trim().slice(0, 30)}"`)
  await p.screenshot({ path: `${OUT}/${size}.png` })
  await p.mouse.move(w / 2, h / 2); await p.waitForTimeout(700)
  const btns = await p.locator('.mini-controls button').evaluateAll((n) => n.map((x) => x.getAttribute('aria-label')))
  ok(size === 'small' ? !btns.includes('Like') : btns.includes('Like'), `${size}: controls ${btns.join(', ')}`)
  if (size === 'large') ok(await p.locator('.mini-next').count() === 1, 'large: next line waits underneath')
  await p.screenshot({ path: `${OUT}/${size}-hover.png` })
  // nothing spills out of the capsule
  const spill = await p.evaluate(() => { const m = document.querySelector('.mini').getBoundingClientRect(); return [...document.querySelectorAll('.mini-controls button, .mini-line, .mini-meta')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > m.right + 1 || r.bottom > m.bottom + 1) }).map((e) => e.className) })
  ok(!spill.length, `${size}: nothing spills ${spill.join(',')}`)
  ok(!errs.length, `${size}: no page errors ${errs.join(' | ')}`)
  await p.close()
}
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
