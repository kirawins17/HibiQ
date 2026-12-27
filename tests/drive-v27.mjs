// Drive & Listen v27: the credit card waits for the menu to close, the engine sound is a real loop
// that switches on with no interstitial, and nothing throws.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() } })
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.waitForTimeout(1500)
// (a) panel open: picking Drive shows no card until the panel closes
await p.keyboard.press('p')
await p.waitForSelector('.menu-reveal.open', { timeout: 5000 })
await p.evaluate(() => window.__hibiqSetStyle('drive'))
await p.waitForSelector('.drive', { state: 'attached', timeout: 15000 })
await p.waitForTimeout(1500)
ok((await p.locator('.drive-intro').count()) === 0, 'no credit card while the panel is open')
await p.keyboard.press('Escape')
const t0 = Date.now()
await p.waitForSelector('.drive-intro', { timeout: 2000 }).catch(() => {})
const showed = Date.now() - t0
ok((await p.locator('.drive-intro').count()) === 1 && showed < 500, `card shows within 500 ms of closing the panel (${showed} ms)`)
ok(!(await p.locator('.menu-reveal.open').count()), 'panel is closed while the card plays')
await p.waitForTimeout(3300)
ok((await p.locator('.drive-intro').count()) === 0, 'card is gone after about 3.2 s')
// (b) engine button: no overlay or interstitial appears
await p.mouse.move(400, 300)
const snap = () => p.evaluate(() => {
  const vw = innerWidth, vh = innerHeight
  const els = [...document.body.querySelectorAll('*')].filter((e) => ['fixed', 'absolute'].includes(getComputedStyle(e).position))
  const big = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width * r.height > 0.5 * vw * vh && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05 })
  return { n: els.length, big: big.map((e) => e.className?.toString?.() || e.tagName) }
})
const before = await snap()
await p.getByRole('button', { name: /^Engine$/ }).click()
await p.waitForTimeout(600)
const mid = await snap()
const newBig = [...mid.big].filter((c) => !before.big.includes(c))
ok(newBig.length === 0 && mid.n <= before.n, `engine on adds no overlay (${before.n} -> ${mid.n} positioned, new full-size: ${newBig.join(',') || 'none'})`)
// (c) audio graph
await p.waitForTimeout(1200)
const on = await p.evaluate(() => ({ ...window.__driveEngine }))
console.log('engine', on)
ok(on.running === true && on.gain > 0, `engine graph runs (gain ${on.gain?.toFixed(4)}, rate ${on.rate?.toFixed(3)})`)
ok(on.rate >= 0.85 && on.rate <= 1.15 && on.gain < 0.13, 'rate and gain are in range at half volume')
await p.getByRole('button', { name: /Engine on/ }).click()
await p.waitForTimeout(300)
ok((await p.evaluate(() => window.__driveEngine.running)) === false, 'engine off stops it')
ok((await p.getByRole('button', { name: /^Engine$/ }).count()) === 1, 'button back to Engine')
// (d)
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '))
await b.close()
process.exit(fails ? 1 : 0)
