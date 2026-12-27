// 3.12 stage 8: the circle player's queue hides under the record and slides out for a pointer, a key or a tap.
//   PORT=5380 node tests/circle-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stage-8/circle'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
async function open(w, h, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...opts })
  const p = await ctx.newPage()
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/^https:..[^/]*(youtube|ytimg|googlevideo)/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'circle', style: 'karaoke' }, version: 5 })))
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1500)
  return p
}
const seed = (p) => p.evaluate(async () => {
  // the very copy the app runs: after an edit the dev server adds a version to the address
  const at = performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes('/src/ui/search/player.ts'))
  const { usePlayer } = await import(at)
  window.__player = usePlayer
  // style thumbnails stand in for covers
  usePlayer.setState({ active: true, index: 0, queue: ['aurora', 'neon', 'koi', 'drive', 'paint', 'vinyl'].map((n, i) => ({ videoId: `test${i}`, title: `Test song ${i} ${n}`, artist: 'Test artist', rawTitle: n, channel: 'x', thumb: `/thumbs/${n}.webp`, durationMs: 200000 })) })
})
const state = (p) => p.evaluate(() => {
  const r = (e) => { const x = e?.getBoundingClientRect(); return x && { l: x.left, t: x.top, r: x.right, b: x.bottom } }
  const items = [...document.querySelectorAll('.cp-tuck')], d = r(document.querySelector('.cp-disc')), c = [(d.l + d.r) / 2, (d.t + d.b) / 2], R = (d.r - d.l) / 2
  const hit = (a, z) => a && z && a.l < z.r && z.l < a.r && a.t < z.b && z.t < a.b
  const boxes = items.map(r)
  return {
    shown: items.filter((e) => getComputedStyle(e).visibility === 'visible').length, n: items.length,
    inside: boxes.every((x) => Math.hypot(x.l - c[0], (x.t + x.b) / 2 - c[1]) < R),
    onScreen: boxes.every((x) => x.l >= 0 && x.r <= innerWidth && x.b <= innerHeight),
    onTab: boxes.some((x) => hit(x, r(document.querySelector('.qtab-btn')))),
    onZoom: boxes.some((x) => hit(x, r(document.querySelector('.code-cam')))),
crossed: items.some((e, i) => i && (() => { const m = (x) => r(x.querySelector('img') ?? x); const [u, v] = [m(items[i - 1]), m(e)]; return hit({ ...u, r: u.l + 36 }, { ...v, r: v.l + 36 }) })()),
  }
})
for (const [w, h] of [[1280, 800], [900, 600], [600, 900]]) {
  const p = await open(w, h); await seed(p)
  await p.mouse.move(w - 40, 60); await p.waitForTimeout(900)
  let s = await state(p)
  ok(s.shown === 0 && s.inside, `${w}x${h}: the queue is out of sight, inside the record`)
  await p.screenshot({ path: `${OUT}/${w}x${h}-rest.png` })
  const d = await p.locator('.cp-disc').boundingBox()
  await p.mouse.move(d.x + d.width * .75, d.y + d.height * .5, { steps: 6 })
  if (w === 1280) { // held part way, to see them leave the record
    await p.waitForFunction(() => document.querySelector('.circle-player.out'))
    await p.evaluate(() => document.querySelector('.circle-player').getAnimations({ subtree: true }).forEach((a) => { if (a.transitionProperty) { a.pause(); a.currentTime = 175 } }))
    await p.screenshot({ path: `${OUT}/${w}x${h}-mid.png` })
    await p.evaluate(() => document.querySelector('.circle-player').getAnimations({ subtree: true }).forEach((a) => a.transitionProperty && a.play()))
  }
  await p.waitForTimeout(1000)
  s = await state(p)
  const want = w > 700 && h > 700 ? 5 : 4
  ok(s.shown === want && s.onScreen && !s.onTab && !s.onZoom && !s.crossed, `${w}x${h}: near the record all come out, on screen and clear of the tab and each other ${JSON.stringify(s)}`)
  await p.screenshot({ path: `${OUT}/${w}x${h}-out.png` })
  const it = await p.locator('button.cp-item').nth(1).boundingBox()
  await p.mouse.move(it.x + it.width - 12, it.y + it.height / 2, { steps: 5 }); await p.waitForTimeout(500)
  ok((await state(p)).shown === want, `${w}x${h}: it stays out while the pointer goes to a song`)
  await p.mouse.click(it.x + 20, it.y + it.height / 2); await p.waitForTimeout(200)
  ok(await p.evaluate(() => window.__player.getState().index) === 2, `${w}x${h}: a press plays that song`)
  await p.mouse.move(w - 40, 60, { steps: 4 }); await p.waitForTimeout(1100)
  ok((await state(p)).shown === 0, `${w}x${h}: and it goes back when the pointer leaves`)
  ok(!p.errors.length, `${w}x${h}: no page errors ${p.errors.slice(0, 2)}`)
  await p.context().close()
}
{ // keyboard
  const p = await open(1280, 800); await seed(p)
  await p.locator('.cp-disc').focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await p.waitForTimeout(700)
  ok((await state(p)).shown === 5, 'keyboard: reaching the record brings the queue out')
  const seen = []
  for (let i = 0; i < 9; i++) { await p.keyboard.press('Tab'); seen.push(await p.evaluate(() => document.activeElement.getAttribute('aria-label') ?? '')) }
  ok(seen.filter((x) => /^Play Test song/.test(x)).length === 4, `keyboard: Tab reaches its four songs`)
  await p.locator('.cp-disc').focus(); await p.waitForTimeout(700)
  for (let i = 0; i < 6 && !/Test song/.test(await p.evaluate(() => document.activeElement.ariaLabel ?? '')); i++) await p.keyboard.press('Tab')
  await p.keyboard.press('Escape'); await p.waitForTimeout(1200)
  ok((await state(p)).shown === 0, 'keyboard: Escape puts it back')
  await p.context().close()
}
{ // touch
  const p = await open(600, 900, { hasTouch: true }); await seed(p)
  const d = await p.locator('.cp-disc').boundingBox(), at = [d.x + d.width * .7, d.y + d.height * .4]
  await p.touchscreen.tap(...at); await p.waitForTimeout(900)
  ok((await state(p)).shown === 4, 'touch: the first tap brings the queue out')
  await p.touchscreen.tap(300, 200); await p.waitForTimeout(900)
  ok((await state(p)).shown === 0, 'touch: a tap elsewhere puts it back')
  await p.context().close()
}
{ // nothing queued, and reduced motion
  const p = await open(1280, 800, { reducedMotion: 'reduce' })
  await p.mouse.move(70, 735, { steps: 4 }); await p.waitForTimeout(500)
  ok(await p.locator('.cp-label').innerText() === 'Nothing queued yet' && (await state(p)).shown === 1, 'empty queue: it says so')
  await p.screenshot({ path: `${OUT}/empty-reduced.png` })
  await p.context().close()
}
await b.close()
process.exit(bad ? 1 : 0)
