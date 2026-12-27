// Vinyl room: pick up the Diet Coke can, drag it across the table and let go; it moves, settles,
// keeps off the turntable, and stays where it was left after a reload.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
// the now-playing bridge can pause every other player on the PC: keep it out of reach
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'vinyl' }, version: 5 })) } })
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}`)
await demo(p).click()
await p.waitForTimeout(2500)
const can = p.locator('.vt-can')
const a = await can.boundingBox()
await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
await p.mouse.down()
ok(await can.evaluate((e) => e.classList.contains('lifted')), 'pressing lifts the can')
await p.mouse.move(a.x + a.width / 2 + 220, a.y + a.height / 2 + 160, { steps: 15 })
await p.mouse.up()
await p.waitForTimeout(1200)
const z = await can.boundingBox()
ok(Math.hypot(z.x - a.x, z.y - a.y) > 150, `the can moved (${Math.round(z.x - a.x)}, ${Math.round(z.y - a.y)})`)
// drop it right on the record: it must slide off the deck
const deck = await p.locator('.vt-deck').boundingBox()
const c2 = await can.boundingBox()
await p.mouse.move(c2.x + c2.width / 2, c2.y + c2.height / 2)
await p.mouse.down()
await p.mouse.move(deck.x + deck.width * 0.4, deck.y + deck.height * 0.45, { steps: 20 })
await p.waitForTimeout(150)
await p.mouse.up()
await p.waitForTimeout(2000)
const c3 = await can.boundingBox()
const onDeck = c3.x + c3.width > deck.x && c3.x < deck.x + deck.width && c3.y + c3.height > deck.y && c3.y < deck.y + deck.height
console.log('  deck', JSON.stringify(deck), 'can', JSON.stringify(c3), 'saved', await p.evaluate(() => localStorage.getItem('hibiq.prop.vinyl.can')))
ok(!onDeck, 'it slides off the turntable instead of resting on the record')
await p.screenshot({ path: 'reference/vinyl-props.png' })
await p.reload()
await demo(p).click().catch(() => {})
await p.waitForTimeout(2500)
const c4 = await p.locator('.vt-can').boundingBox()
ok(Math.hypot(c4.x - c3.x, c4.y - c3.y) < 40, 'and is still there after a reload')
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
process.exit(fails ? 1 : 0)
