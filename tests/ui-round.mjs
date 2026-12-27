// The interface bugs of the 3.19 swarm, checked in a browser: node tests/ui-round.mjs [url] [chromium|webkit] [picture folder]
import { demo as playDemo } from './_demo.mjs'
import * as pw from 'playwright'
const [url = 'http://127.0.0.1:5341', engine = 'chromium', pics] = process.argv.slice(2)
const b = await pw[engine].launch(engine === 'chromium' ? { args: ['--mute-audio'] } : {})
let bad = 0
const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'PASS' : 'FAIL', name, note) }
const errs = []
async function open(w, h, ctx) {
  const p = await (ctx ?? (await b.newContext({ viewport: { width: w, height: h } }))).newPage()
  await p.setViewportSize({ width: w, height: h })
  await p.route(/__nowplaying/, (r) => r.abort())
  // Playwright's WebKit has no Web Audio at all; a Mac does
  p.on('pageerror', (e) => (engine === 'webkit' && /AudioContext/.test(e)) || errs.push(String(e).slice(0, 200)))
  await p.goto(url)
  await p.waitForTimeout(8000)
  return p
}
const snap = (p, n) => pics && p.screenshot({ path: `${pics}/${engine}-${n}.png` })
const demo = async (p) => { await playDemo(p).click(); await p.waitForTimeout(3500) }
const fits = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')] : [false, 'missing'] }, sel)

const p = await open(1280, 800)
await snap(p, 'start')
await demo(p)
await snap(p, 'lyrics')
await p.mouse.move(640, 400)
await p.mouse.move(700, 30, { steps: 5 })
await p.waitForTimeout(600)
await p.click('#menu-btn', { timeout: 5000 })
await p.waitForTimeout(1500)
ok('opening the menu moves focus into it', await p.evaluate(() => !!document.activeElement?.closest('#hibiq-menu')))
ok('style cards keep their gap', await p.evaluate(() => { const g = [...document.querySelectorAll('.sp-grid')].find((x) => x.children.length > 1); const [a, b] = [...g.children].map((c) => c.querySelector('.sp-thumb').getBoundingClientRect()); return b.left - a.right > 8 }))
await snap(p, 'menu')
await p.keyboard.press('g')
await p.waitForTimeout(1500)
ok('G closes the menu and shows the game', await p.evaluate(() => !!document.querySelector('.game-layer') && !document.querySelector('#hibiq-menu[data-state="open"], #hibiq-menu.open')))
for (const [w, h] of [[1280, 800], [900, 600], [1366, 768]]) {
  await p.setViewportSize({ width: w, height: h })
  await p.waitForTimeout(500)
  const [good, at] = await fits(p, '.game-layer > *')
  ok(`the game fits at ${w}x${h}`, good, at)
}
await p.setViewportSize({ width: 1280, height: 800 })
await p.waitForTimeout(800)
await snap(p, 'game')
await p.keyboard.press('Escape')
await p.waitForTimeout(500)
await p.keyboard.press('Control+k')
await p.waitForTimeout(500)
await p.keyboard.type('together')
await p.waitForTimeout(300)
await p.keyboard.press('Enter')
await p.waitForTimeout(1500)
const top = await p.evaluate(() => Math.round(document.querySelector('#hibiq-menu [data-part="together"]')?.getBoundingClientRect().top ?? 9999))
ok('"Together" opens at Together', top < 400, `y ${top}`)
await snap(p, 'party-menu')

const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } })
await ctx.addInitScript(() => { window.__hibiqRoomNet = { latency: [5, 10], loss: 0 } })
const host = await open(1280, 800, ctx)
await demo(host)
const openRoom = async (q) => { await q.keyboard.press('Control+k'); await q.waitForTimeout(400); await q.keyboard.type('together'); await q.waitForTimeout(300); await q.keyboard.press('Enter'); await q.waitForTimeout(1200) }
await openRoom(host)
await host.getByRole('button', { name: /create a room/i }).click()
await host.waitForTimeout(1500)
const code = await host.textContent('.room-code')
const guest = await open(1280, 800, ctx)
await demo(guest)
await openRoom(guest)
await guest.getByLabel('Room code').fill(code ?? '')
await guest.getByRole('button', { name: 'Join' }).click()
await guest.waitForTimeout(2000)
const said = await guest.evaluate(() => document.body.innerText)
ok('a party names people Host and Guest', /Host/.test(said) && !/you's room/.test(said), `code ${code ? 'found' : 'missing'}`)
await snap(host, 'party')
await host.getByRole('switch', { name: /lock the room/i }).click()
await guest.getByRole('button', { name: /leave the room/i }).click()
await guest.waitForTimeout(500)
// someone else: this browser's own room id is what lets a member come back
await guest.evaluate(() => localStorage.removeItem('hibiq.room-id'))
const third = await open(1280, 800, ctx)
await demo(third)
await openRoom(third)
await third.getByLabel('Room code').fill(code ?? '')
await third.getByRole('button', { name: 'Join' }).click()
await third.waitForTimeout(1500)
ok('a locked room says so', /room is locked/i.test(await third.evaluate(() => document.body.innerText)))

ok('no page errors', !errs.length, errs[0] ?? '')
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
