// The startup film: a still of each beat at four sizes, how smoothly it runs, sound, skipping,
// reduced motion, and that the app is left as it was.
//   URL=http://localhost:5341 node tests/intro-film.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const URL = process.env.URL ?? 'http://localhost:5341'
async function open(opts = {}, init = {}) {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, ...opts })
  p.errors = []
  p.on('pageerror', (e) => p.errors.push(e.message))
  // this film sets the desktop source: keep the bridge, which can pause other players, out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((init) => {
    localStorage.setItem('hibiq.force-intro', '1')
    if (!init.fresh) localStorage.setItem('hibiq.intro-known', '1')
    window.__t = []
    const f = (n) => { const on = document.querySelector('.startup-intro'); if (on) { window.__from ??= n; window.__t.push(n) } else if (window.__from && !window.__done) window.__done = n; requestAnimationFrame(f) }
    requestAnimationFrame(f)
    if (init.sound === false) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { introSound: false }, version: 5 }))
    window.__ctx = 0; const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ctx++ } }
  }, init)
  return p
}
// stills of every beat at four sizes, the words included
for (const [w, h] of [[1280, 800], [900, 600], [600, 900], [420, 780]]) {
  const p = await open({ viewport: { width: w, height: h } })
  await p.addInitScript(() => { // it runs by itself, and every frame waits while a picture is taken
    const raf = window.requestAnimationFrame.bind(window)
    window.__ran = 0; window.__stop = 0
    const held = []
    let last = 0
    const tick = (n) => {
      if (document.querySelector('.startup-intro')?.hasAttribute('data-started') && (!window.__ran || window.__ran < window.__stop)) window.__ran += Math.max(1, Math.min(60, n - (last || n)))
      last = n
      if (window.__ran < window.__stop || !window.__ran) for (const cb of held.splice(0)) raf(cb)
      raf(tick)
    }
    raf(tick)
    window.requestAnimationFrame = (cb) => { if (window.__ran && window.__ran >= window.__stop) { held.push(cb); return 0 } return raf(cb) }
    // the film has begun once its words are told to be empty
    const seen = setInterval(() => { const f = document.querySelector('.startup-intro'); if (f?.querySelector('.intro-line')?.hasAttribute('data-say')) { f.setAttribute('data-started', ''); clearInterval(seen) } }, 4)
  })
  await p.goto(URL)
  for (const [name, t] of [['1-gather', 420], ['2-logo', 950], ['3-dive', 1450], ['4-red', 1750], ['5-tunnel', 2000], ['6-into', 2650], ['7-ready', 3600]]) {
    await p.evaluate((t) => { window.__stop = t }, t); await p.waitForFunction((t) => window.__ran >= t, t, { timeout: 20000, polling: 50 })
    await p.waitForTimeout(650)
    await p.screenshot({ path: `${OUT}/${w}x${h}-${name}.png` })
    if (name === '6-into' || name === '7-ready') {
      const r = await p.evaluate(() => [...document.querySelectorAll('.intro-line span')].filter((s) => +getComputedStyle(s).opacity > 0.9).map((s) => { const b = s.getBoundingClientRect(); return { text: s.textContent, in: b.left >= 0 && b.right <= innerWidth } }))
      ok(r.map((x) => x.text).join(' Q ') === (name === '6-into' ? 'Into the' : 'Ready to Q the music') && r.every((x) => x.in), `${w}x${h}: "${r.map((x) => x.text).join(' Q ')}", inside the window`)
    }
  }
  ok(!p.errors.length, `${w}x${h}: no page errors ${p.errors.slice(0, 2)}`)
  await p.close()
}
const gone = (p) => p.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 25000 })
const ready = (p) => p.waitForSelector('.startup-intro')
// real time, as a returning listener
{
  const p = await open()
  p.on('console', (m) => m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && p.errors.push(m.text()))
  await p.goto(URL)
  await p.waitForFunction(() => window.__done, null, { timeout: 20000 })
  const r = await p.evaluate(() => { const d = window.__t.slice(1).map((x, i) => x - window.__t[i]).sort((a, b) => a - b); return { ms: Math.round(window.__done - window.__from), fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * .95)].toFixed(1), worst: +d.at(-1).toFixed(1), root: document.getElementById('root').style.visibility, ctx: window.__ctx } })
  console.log('    ', JSON.stringify(r))
  ok(r.ms > 4300 && r.ms < 6500 && r.p95 < 34, 'runs smoothly, about five seconds, and hands over')
  ok(r.root === '', 'leaves the app where it was')
  await p.waitForTimeout(1000)
  ok(await p.evaluate(() => +getComputedStyle(document.querySelector('main.start')).opacity) === 1, 'and the start page comes up after it')
  ok(r.ctx >= 1, 'has its own sound')
  ok(!p.errors.length, `no console errors ${p.errors.slice(0, 2).join(' | ')}`)
  await p.reload(); await p.waitForTimeout(800)
  ok(!(await p.locator('.startup-intro').count()), 'a reload does not play it again')
  await p.close()
}
{
  const p = await open({}, { sound: false })
  await p.goto(URL); await ready(p); await p.waitForTimeout(700)
  ok(await p.evaluate(() => window.__ctx) === 0, 'startup sound off: silent')
  const t = Date.now(); await p.keyboard.press('/'); await gone(p)
  ok(Date.now() - t < 1200, `a returning listener skips it with any key (${Date.now() - t} ms)`)
  await p.waitForTimeout(400)
  ok(!(await p.locator('[role=dialog], .search-sheet').count()), 'and the key does nothing else: / opened no search behind the film')
  await p.close()
}
{
  const p = await open({}, { fresh: true })
  await p.goto(URL); await ready(p); await p.waitForTimeout(300)
  const skip = p.locator('.intro-skip')
  ok(!(await skip.isVisible()), 'first time ever: no Skip in the first second')
  await p.waitForTimeout(1100)
  ok(await skip.isVisible(), 'then Skip is there')
  await p.keyboard.press('a'); await p.mouse.click(300, 300); await p.waitForTimeout(500)
  ok(await p.locator('.startup-intro').count() === 1, 'a stray key or click does not end the first one')
  await p.screenshot({ path: `${OUT}/skip.png` })
  await p.keyboard.press('Tab')
  ok(await p.evaluate(() => document.activeElement?.className === 'intro-skip'), 'Tab goes to Skip')
  await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  ok(!(await p.locator('.startup-intro').count()), 'and Enter on it ends the film')
  await p.close()
}
{
  const p = await open({ reducedMotion: 'reduce' })
  await p.goto(URL); await ready(p); await p.waitForTimeout(900)
  await p.screenshot({ path: `${OUT}/calm.png` })
  await gone(p)
  ok(!p.errors.length, 'reduced motion: the line without the flight, then the app')
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
