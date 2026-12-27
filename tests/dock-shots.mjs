// The three-button top bar: screenshots at phone to desktop widths, press state, keyboard and console.
// PORT=5320 node tests/dock-shots.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const widths = [[360, 760], [390, 844], [768, 1024], [1366, 768], [1600, 900]]
const b = await chromium.launch({ args: ['--mute-audio'] })
let fail = 0
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fail++ }
for (const [w, h] of widths) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(2000)
  await p.mouse.move(w / 2, h / 3)
  await p.screenshot({ path: `reference/dock/dock-${w}.png` })
  const dock = await p.locator('.transport').boundingBox()
  ok(dock && dock.x >= 0 && dock.x + dock.width <= w, `${w}: dock fits (${dock && Math.round(dock.width)} px)`)
  // every dock button is at least 44 x 44
  const small = await p.evaluate(() => [...document.querySelectorAll('.transport button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0 && (r.width < 44 || r.height < 44)).length)
  ok(small === 0, `${w}: all dock targets at least 44 px (${small} smaller)`)
  const play = await p.locator('.transport .tbtn.main').boundingBox()
  ok(play.width >= 44, `${w}: play button is big (${Math.round(play.width)} px)`)
  // press state: hold the pointer on Search and look at the scale
  const s = p.getByRole('button', { name: 'Search' })
  const bb = await s.boundingBox()
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await p.mouse.down()
  let scale = 1
  for (let i = 0; i < 10 && scale > 0.97; i++) {
    await p.waitForTimeout(50)
    scale = await s.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)
  }
  await p.screenshot({ path: `reference/dock/press-${w}.png`, clip: { x: Math.max(0, bb.x - 40), y: bb.y - 40, width: Math.min(w, bb.width + 80), height: bb.height + 80 } })
  await p.mouse.up()
  ok(scale < 0.97, `${w}: pressed button scales down (${scale.toFixed(3)})`)
  await p.waitForTimeout(400)
  ok(await p.locator('.sp-sheet').count() === 1, `${w}: Search opens the search`)
  await p.screenshot({ path: `reference/dock/search-${w}.png` })
  await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Listen' }).click()
  await p.waitForTimeout(900)
  ok(await p.locator('.menu-reveal.open [role=tab][aria-selected=true]').getAttribute('aria-label') === 'Listen', `${w}: Listen opens the menu on Listen`)
  await p.screenshot({ path: `reference/dock/listen-${w}.png` })
  await p.keyboard.press('Escape')
  await p.waitForTimeout(700)
  await p.getByRole('button', { name: 'More (Esc)' }).click()
  await p.waitForTimeout(900)
  ok(await p.locator('.menu-reveal.open [role=tab][aria-selected=true]').getAttribute('aria-label') !== null, `${w}: More opens the menu`)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(700)
  // keyboard: tab reaches the dock buttons with a visible focus ring
  await p.getByRole('button', { name: 'Search' }).focus()
  await p.keyboard.press('Tab')
  const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)
  ok(ring !== 'none', `${w}: focus ring on keyboard focus`)
  ok(errs.length === 0, `${w}: no console errors ${errs.join(' | ')}`)
  await p.close()
}
await b.close()
process.exit(fail ? 1 : 0)
