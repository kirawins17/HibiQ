// Checks for the 3.4 audit fixes: idle hiding obeys "Hide controls when idle" and spares a pointer resting
// on the controls, the toast clears the player, the keyboard list fits the window, key labels say what
// the keys do, per-style sections name their style, and Drive's top bar keeps clear of the search button.
//   node tests/audit-checks.mjs http://127.0.0.1:5196
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'

let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []
const b = await chromium.launch({ args: ['--mute-audio'] })
const start = async (w, h, state = {}) => {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.addInitScript((st) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke', ...st }, version: 5 }))
  }, state)
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForSelector('.transport, .retro-deck', { timeout: 20000 })
  return p
}
const box = (p, sel) => p.locator(sel).first().boundingBox()
const overlap = (a, c) => a && c && a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height

// idle with the setting on: controls hide; with the pointer resting on the bar they stay
let p = await start(1600, 900)
await p.mouse.move(800, 300); await p.mouse.move(810, 310)
await p.waitForTimeout(3600)
ok(await p.locator('.app.idle').count() === 1, 'controls hide after 3 s when the pointer is away')
const bar = await box(p, '.transport')
await p.mouse.move(bar.x + bar.width / 2, bar.y + 10); await p.mouse.move(bar.x + bar.width / 2 + 4, bar.y + 12)
await p.waitForTimeout(3800)
ok(await p.locator('.app.idle').count() === 0, 'a pointer resting on the bar keeps it awake')
// toast clears the bar
await p.mouse.move(800, 300)
await p.keyboard.press(']')
await p.waitForTimeout(250)
const toast = await box(p, '.toast'), bar2 = await box(p, '.transport')
ok(toast && bar2 && toast.y + toast.height <= bar2.y, `the toast sits above the bar (toast bottom ${toast && Math.round(toast.y + toast.height)}, bar top ${bar2 && Math.round(bar2.y)})`)
await p.keyboard.press('[')
// key labels
ok((await p.locator('.dock-nav').getByRole('button', { name: /^Search/ }).getAttribute('aria-keyshortcuts')) === '/', 'the search button names / as its key')
await p.keyboard.press('Control+k')
await p.waitForTimeout(400)
ok(await p.getByText('Ahead 10 seconds').count() === 1, 'the palette names Shift+Right by what it does in the demo')
await p.keyboard.press('Escape')
await p.waitForTimeout(300)
// per-style scope line and reset
await p.mouse.move(40, 40); await p.locator('#menu-btn').click()
await p.waitForTimeout(1200)
await p.getByRole('tab', { name: 'Words', exact: true }).click()
await p.waitForTimeout(300)
const scope = p.locator('.mn-card:not([hidden]) .mn-scope')
ok((await scope.innerText()).includes('Karaoke'), 'Text says whose settings these are: ' + (await scope.innerText()).replace(/\s+/g, ' '))
ok(await scope.getByRole('button').isDisabled(), 'reset is off while the style has no changes')
await p.getByRole('tab', { name: 'Words', exact: true }).click()
await p.waitForTimeout(300)
ok(await p.getByRole('switch', { name: /English letters/ }).count() === 1, 'English letters lives with the lyrics settings')
await p.keyboard.press('Escape')
await p.waitForTimeout(900)
await p.close()

// the setting off: nothing hides
p = await start(1600, 900, { autoHide: false })
await p.mouse.move(800, 300); await p.mouse.move(810, 310)
await p.waitForTimeout(3800)
ok(await p.locator('.app.idle').count() === 0 && (await p.locator('.transport').evaluate((e) => getComputedStyle(e).opacity)) === '1', 'with Hide controls when idle off, the bar stays')
ok(await p.locator('.app.rest').count() === 1, 'the cursor still rests')
await p.close()

// keyboard list fits a laptop screen, Done in view
p = await start(1366, 768)
await p.keyboard.press('Shift+?')
await p.waitForTimeout(400)
const done = await box(p, '.dlg-close'), dlg = await box(p, '.dlg')
ok(done && done.y + done.height <= 768 && dlg.y >= 0, `the keyboard list fits 1366x768 with Done in view (Done bottom ${done && Math.round(done.y + done.height)})`)
await p.keyboard.press('Escape')
await p.close()

// Drive at phone width: chip clear of the search button, credit clear of the chip
for (const [w, h] of [[420, 800], [1600, 900]]) {
  p = await start(w, h, { style: 'drive' })
  await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2 + 3, h / 2 + 3)
  await p.waitForSelector('.drive-chip', { timeout: 20000 })
  await p.waitForTimeout(1500)
  const chip = await box(p, '.drive-chip'), search = await box(p, '.dock-nav button[aria-label="Search"]'), credit = await box(p, '.drive-credit')
  ok(!overlap(chip, search), `${w}: Drive's chip keeps clear of the search button`)
  ok(!overlap(credit, search) && !overlap(credit, chip), `${w}: the credit keeps clear of the chip and the search button`)
  ok(chip.x + chip.width <= w, `${w}: the chip fits the window`)
  await p.screenshot({ path: `reference/audit/after/drive-layout-${w}.png` })
  await p.close()
}
ok(!errs.length, 'no page errors ' + (errs[0] ?? ''))
await b.close()
process.exit(fails ? 1 : 0)
