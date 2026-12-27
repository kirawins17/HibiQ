// F-67 Sim inside HibiQ: opens with G, flies, hears its keys from both sides, rests while away, keeps its flight.
// node tests/dusk.mjs [url] [chromium|msedge|webkit] [picture folder]     msedge draws on the real graphics card
import { demo } from './_demo.mjs'
import * as pw from 'playwright'
const [url = 'http://127.0.0.1:5341', engine = 'msedge', pics] = process.argv.slice(2)
const b = engine === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ channel: engine === 'msedge' ? 'msedge' : undefined, args: ['--mute-audio', ...(engine === 'msedge' ? ['--use-angle=d3d11'] : [])] })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errs = []
p.on('pageerror', (e) => (engine === 'webkit' && /AudioContext/.test(e)) || errs.push(String(e).slice(0, 200)))
p.on('console', (m) => m.type() === 'error' && /dusk/i.test(m.location().url) && errs.push(m.text().slice(0, 200)))
const asked = []
p.on('request', (r) => /\/dusk\/(?!cover)/.test(r.url()) && asked.push(r.url()))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { if (parent === window) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, lowPower: 'off', reducedMotion: 'off' }, version: 6 }))
  else { let n = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => { n++; f(t) }); Object.defineProperty(window, '__frames', { get: () => n, configurable: true }) } })
await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
await demo(p).click(); await p.waitForTimeout(3000)
ok(!asked.length && !await p.locator('.game-frame').count(), 'nothing of the game loads before it is asked for')
const dusk = (f, a) => p.evaluate(([s, a]) => new Function('w', 'a', `return (${s})(w, a)`)(document.querySelector('.game-frame').contentWindow, a), [String(f), a])
const frames = async (ms = 1500) => { const n = await dusk((w) => w.__frames); await p.waitForTimeout(ms); return await dusk((w) => w.__frames) - n }
const hears = engine !== 'webkit' // Playwright's WebKit on Windows has no AudioContext, so the game cannot make a sound there
const isOpen = () => p.evaluate(() => { const l = document.querySelector('.game-layer'); return !!l && !l.inert })
const seen = () => p.locator('.game-frame').isVisible()

await p.keyboard.press('g')
await p.waitForFunction(() => document.querySelector('.game-frame')?.contentWindow?.dusk?.ready, null, { timeout: 120000 }).catch(() => {})
ok(await dusk((w) => w.dusk.ready && w.document.body.classList.contains('ready')), 'G opens it and the world is made')
ok(await p.evaluate(() => document.activeElement?.className === 'game-frame'), 'the keys are the game\'s at once')
ok(await dusk((w) => [...w.document.fonts].filter((f) => f.status === 'loaded').length === 2), 'both of its fonts load')
await p.waitForTimeout(1500)
ok(await frames() > 5, 'it flies')
if (pics) await p.screenshot({ path: `${pics}/dusk-${engine}-title.png` })
const r = await p.locator('.game-frame').boundingBox()
ok(r.width >= 784 && r.height >= 400, `room for the whole cockpit (${Math.round(r.width)}x${Math.round(r.height)})`)
await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.move(r.x + r.width * .6, r.y + r.height * .45, { steps: 8 }); await p.waitForTimeout(1800)
ok(await dusk((w) => w.document.body.classList.contains('flying')), 'the mouse takes the controls')
await p.mouse.click(r.x + r.width * .6, r.y + r.height * .45, { button: 'right' }); await p.waitForTimeout(400)
ok(await dusk((w) => w.document.querySelectorAll('.pips .gone').length) === 1, 'right click fires a missile')
await p.keyboard.press('f'); await p.waitForTimeout(400)
ok(await dusk((w) => w.document.querySelectorAll('.pips .gone').length) === 2, 'F fires another')
for (const v of ['1', '2']) { await p.keyboard.press('Space'); await p.waitForTimeout(1800); if (pics) await p.screenshot({ path: `${pics}/dusk-${engine}-view${v}.png` }) }
await p.keyboard.press('m'); await p.waitForTimeout(200)
if (hears) ok(await dusk((w) => w.document.querySelector('.sound').getAttribute('aria-pressed')) === 'true', 'M turns its sound on')
await p.keyboard.press('m')
await p.evaluate(() => { document.activeElement.blur(); window.focus() }); await p.keyboard.press('m'); await p.waitForTimeout(200)
if (hears) ok(await dusk((w) => w.document.querySelector('.sound').getAttribute('aria-pressed')) === 'true', 'a key that lands on HibiQ reaches the game too')
await p.keyboard.press('m')
await dusk((w) => { w.__same = true })
for (const k of ['Escape', 'g', 'p']) {
  await p.keyboard.press(k); await p.waitForTimeout(1300)
  ok(!await isOpen() && !await seen(), `${k} puts it away`)
  if (k === 'Escape') ok(await frames() === 0, 'and it rests: not one frame while away')
  await p.keyboard.press('g'); await p.waitForTimeout(1300)
  ok(await isOpen() && await seen() && await dusk((w) => w.__same) && await frames(1000) > 3, 'G brings the same flight back, flying')
}
await p.locator('.game-head button').click(); await p.waitForTimeout(100); await p.keyboard.press('g'); await p.waitForTimeout(1500)
const back = await p.locator('.game-box').evaluate((e) => { const q = e.getBoundingClientRect(); return Math.abs(q.width - e.offsetWidth) < 2 && getComputedStyle(e).opacity === '1' })
ok(await isOpen() && back, 'opened again halfway through leaving, it stands whole')
for (let i = 0; i < 10; i++) { await p.keyboard.press('g'); await p.waitForTimeout(90) }
await p.waitForTimeout(1500)
ok(await isOpen() && await seen(), 'ten quick presses end where they should')
await p.setViewportSize({ width: 900, height: 600 }); await p.waitForTimeout(900)
if (pics) await p.screenshot({ path: `${pics}/dusk-${engine}-900.png` })
const s = await p.locator('.game-frame').boundingBox()
ok(s.x >= 0 && s.y >= 0 && s.x + s.width <= 900 && s.y + s.height <= 600, `fits a 900x600 window (${Math.round(s.width)}x${Math.round(s.height)})`)
await p.setViewportSize({ width: 1440, height: 900 }); await p.keyboard.press('Escape'); await p.waitForTimeout(1200)

// the menu's page, and the credits
await p.mouse.move(700, 450); await p.mouse.move(740, 460, { steps: 3 }); await p.waitForTimeout(400)
await p.click('#menu-btn'); await p.waitForTimeout(1300); await p.click('.ks-strip'); await p.waitForTimeout(2200); await p.click('.ks-link[aria-controls="ks-app"]'); await p.waitForTimeout(1600)
await p.locator('.mn-game').scrollIntoViewIfNeeded(); await p.waitForTimeout(600)
ok(await p.locator('.mn-game-art').evaluate((i) => i.naturalWidth === 800) && /F-67 Sim/.test(await p.locator('.mn-game').innerText()), 'the menu shows F-67 Sim with its picture')
if (pics) await p.screenshot({ path: `${pics}/dusk-${engine}-menu.png` })
const cr = await p.locator('.cr').innerText()
ok(cr.includes('Thank you to everyone below. These people are the only reason HibiQ can give it to you for free. If something here made you smile, go and show them some love.'), 'the thank-you reads as asked')
ok(!/hamster|HibiQ owner|FarmMan|Planck/i.test(cr) && /Jersey 10/i.test(await p.evaluate(() => document.querySelector('.cr').textContent)), 'no owner credit, no FarmMan, the game\'s fonts credited')
await p.locator('.cr').scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
if (pics) await p.screenshot({ path: `${pics}/dusk-${engine}-credits.png` })
await p.locator('.mn-game-play').click(); await p.waitForTimeout(1600)
ok(await isOpen() && await p.evaluate(() => !document.querySelector('#hibiq-menu.open')), 'Resume closes the menu and flies on')
ok(!errs.length, `no errors ${[...new Set(errs)].join(' | ')}`)
await b.close(); if (!hears) console.log('SKIP the two sound checks: no AudioContext in this WebKit'); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
