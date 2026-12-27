// 3.12 stage 8: the menu bubble swallows a notice when its time is over; never a click blocked, never cut short while read.
//   PORT=5380 node tests/swallow-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stage-8/notice'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
async function open(w, h, opts = {}) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, ...opts })).newPage()
  p.errs = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', style: 'karaoke', autoHide: false }, version: 5 }))
    const raf = requestAnimationFrame.bind(window) // a slow-motion clock for the pictures
    window.requestAnimationFrame = (cb) => raf((n) => { if (window.__slow) { window.__from ??= n; n = window.__from + (n - window.__from) * window.__slow } cb(n) })
  })
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(2500)
  await p.evaluate(async () => { window.__t = await import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/src/state/toast.ts'))) })
  return p
}
const toast = (p, text, more) => p.evaluate(([t, m]) => window.__t.showToast(t, m), [text, more])
const drop = (p) => p.evaluate(() => window.__t.useToast.setState({ toast: null }))
for (const [w, h] of [[1280, 800], [900, 600], [600, 900]]) {
  const p = await open(w, h)
  await p.mouse.move(w / 2, h / 2)
  await toast(p, 'Added to your liked songs', { icon: 'heart', art: '/thumbs/koi.webp' }); await p.waitForTimeout(900)
  const clip = { x: w / 2 - 240, y: 0, width: 480, height: 170 }
  const under = await p.evaluate(() => { const r = document.querySelector('.toast').getBoundingClientRect(); return !document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.toast') })
  ok(under, `${w}x${h}: a pop-up lets clicks through`)
  await p.evaluate(() => { window.__slow = 0.06 }); await drop(p)
  if (w === 1280) {
    const shot = async (ms) => { await p.waitForFunction((ms) => { const e = document.querySelector('.swallow'); if (!e) return false; window.__s0 ??= performance.now(); return (performance.now() - window.__s0) * 0.06 >= ms }, ms); await p.screenshot({ path: `${OUT}/${String(ms).padStart(3, '0')}.png`, clip }) }
    for (const ms of [90, 170, 250, 330, 420, 520, 620, 700, 760]) await shot(ms)
  } else { await p.waitForTimeout(4200); await p.screenshot({ path: `${OUT}/${w}x${h}.png`, clip: { ...clip, x: Math.max(0, clip.x) } }) }
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.swallow')).pointerEvents) === 'none', `${w}x${h}: the strands take no clicks`)
  await p.evaluate(() => { window.__slow = 0 }); await p.waitForTimeout(1200)
  ok(await p.evaluate(() => !document.querySelector('.swallow') && !document.querySelector('.toast')), `${w}x${h}: it is gone and leaves nothing behind`)
  ok(!p.errs.length, `${w}x${h}: no page errors ${p.errs.slice(0, 2)}`)
  await p.context().close()
}
{
  const p = await open(1280, 800)
  const t0 = Date.now()
  await toast(p, 'Nothing played from this one yet')
  await p.waitForTimeout(700)
  const r = await p.locator('.toast').boundingBox()
  await p.mouse.move(r.x + 40, r.y + 20); await p.waitForTimeout(4500)
  ok(await p.locator('.toast').count() === 1, `a pop-up under the pointer stays (${Date.now() - t0} ms)`)
  await p.mouse.move(640, 600); await p.waitForTimeout(2000)
  ok(await p.locator('.toast').count() === 0, 'and leaves once the pointer has gone')
  // wanted again half way
  await toast(p, 'One'); await p.waitForTimeout(600); await drop(p); await p.waitForTimeout(250); await toast(p, 'Two'); await p.waitForTimeout(1200)
  const two = await p.locator('.toast').boundingBox()
  ok(await p.locator('.toast').count() === 1 && two.height > 36, 'a new one during a swallow arrives whole')
  // with the bar hidden it only fades
  await p.evaluate(() => document.querySelector('.app').classList.add('idle')); await p.waitForTimeout(700); await drop(p); await p.waitForTimeout(60)
  ok(await p.locator('.swallow').count() === 0, 'no strands when the bar is hidden')
  await p.context().close()
  const q = await open(1280, 800, { reducedMotion: 'reduce' })
  await toast(q, 'Hello'); await q.waitForTimeout(500); await drop(q); await q.waitForTimeout(60)
  ok(await q.locator('.swallow').count() === 0, 'reduced motion: a plain fade'); await q.waitForTimeout(500)
  const tGone = Date.now(); await q.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 3000 }).catch(() => {}); ok(await q.locator('.toast').count() === 0, `reduced motion: and it goes (${560 + Date.now() - tGone} ms)`)
  await q.context().close()
}
await b.close()
process.exit(bad ? 1 : 0)
