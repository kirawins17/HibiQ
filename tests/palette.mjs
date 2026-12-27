// Command palette: opens on Ctrl+K, filters, Enter switches style, Esc closes it before the menu, focus returns, layouts 420px..4K.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio'] })
import { BASE as url } from './url.mjs'
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
const p = await ctx.newPage()
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke' }, version: 5 })) } })
await p.goto(url)
await demo(p).click()
await p.waitForTimeout(3500)
const pal = p.locator('.cp')
const style = () => p.evaluate(() => document.querySelector('.app').dataset.style)

// open / focus
await p.locator('#menu-btn').focus()
await p.keyboard.press('Control+k')
await pal.waitFor({ state: 'visible' })
ok(await p.evaluate(() => document.activeElement?.matches('[cmdk-input]')), 'Ctrl+K opens, input focused')
ok(!(await p.locator('.sp-sheet').count()), 'search sheet did not open too')
await p.screenshot({ path: 'reference/palette/open-1440.png' })
// filter
await p.keyboard.type('vinyl')
await p.waitForTimeout(150)
const first = (await p.locator('.cp [cmdk-item][data-selected="true"] .cp-name').first().textContent())
ok(/vinyl/i.test(first ?? ''), `filter selects "${first}"`)
await p.screenshot({ path: 'reference/palette/filter-1440.png' })
await p.keyboard.press('Enter')
await p.waitForTimeout(500)
ok((await style()) === 'vinyl', `Enter switches style (${await style()})`)
ok(!(await pal.count()), 'palette closed after Enter')
const ae = await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName + '.' + document.activeElement?.className)
ok(ae === 'menu-btn', 'focus returns to the opener (' + ae + ')')

// toggle with Ctrl+K again
await p.keyboard.press('Control+k'); await pal.waitFor({ state: 'visible' })
await p.keyboard.press('Control+k'); await pal.waitFor({ state: 'detached' })
ok(true, 'Ctrl+K toggles')

// action: lyric offset, shortcut shown
await p.keyboard.press('Control+k'); await pal.waitFor()
await p.keyboard.type('later')
await p.waitForTimeout(100)
ok((await p.locator('.cp [cmdk-item][data-selected="true"] kbd').first().textContent()) === ']', 'action shows its shortcut')
await p.keyboard.press('Enter')
await p.waitForTimeout(300)
ok(/Offset \+50/.test(await p.locator('.toast').textContent().catch(() => '')), 'offset action runs the shared function')

// settings section opens the menu at that section
await p.keyboard.press('Control+k'); await pal.waitFor()
await p.keyboard.type('atmosphere')
await p.keyboard.press('Enter')
await p.waitForTimeout(900)
ok(await p.evaluate(() => document.querySelector('#hibiq-menu').classList.contains('open')), 'settings entry opens the menu')
ok(await p.evaluate(() => document.querySelector('#hibiq-menu [role=tab][aria-label=Light]')?.getAttribute('data-state') === 'active' && document.querySelector('#hibiq-menu [data-part=air]').getBoundingClientRect().top < innerHeight), 'menu is on the Light group with Atmosphere in view')

// Esc order: palette first, then menu
await p.keyboard.press('Control+k'); await pal.waitFor()
await p.keyboard.press('Escape'); await pal.waitFor({ state: 'detached' })
ok(await p.evaluate(() => document.querySelector('#hibiq-menu').classList.contains('open')), 'Esc closes the palette first, menu stays open')
await p.keyboard.press('Escape'); await p.waitForTimeout(500)
ok(!(await p.evaluate(() => document.querySelector('#hibiq-menu').classList.contains('open'))), 'second Esc closes the menu')

// not stolen inside a text field: search sheet input keeps its Ctrl+K (no palette)
await p.keyboard.press('/'); await p.locator('.sp-sheet input[role=combobox]').waitFor()
await p.keyboard.press('Control+k'); await p.waitForTimeout(300)
ok(!(await pal.count()), 'Ctrl+K inside a text field does not open the palette')
await p.keyboard.press('Escape'); await p.waitForTimeout(400)

// empty state
await p.keyboard.press('Control+k'); await pal.waitFor()
await p.keyboard.type('zzzqqq'); await p.waitForTimeout(150)
ok(await p.locator('.cp [cmdk-empty]').isVisible(), 'empty state shows')
await p.keyboard.press('Escape')

// layouts
for (const [w, h, n] of [[420, 800, '420'], [768, 1024, '768'], [1366, 768, '1366'], [1920, 1080, '1080p'], [3840, 2160, '4k']]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300)
  await p.keyboard.press('Control+k'); await pal.waitFor()
  await p.waitForTimeout(350)
  const r = await pal.boundingBox()
  ok(r.x >= 0 && r.x + r.width <= w && r.y >= 0 && r.y + r.height <= h, `${n}: palette fits (${Math.round(r.width)}x${Math.round(r.height)})`)
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${n}: no horizontal overflow`)
  await p.screenshot({ path: `reference/palette/layout-${n}.png` })
  await p.keyboard.press('Escape'); await pal.waitFor({ state: 'detached' })
}
// reduced motion: still works
await p.emulateMedia({ reducedMotion: 'reduce' })
await p.keyboard.press('Control+k'); await pal.waitFor(); await p.keyboard.press('Escape')
ok(true, 'reduced motion opens and closes')

console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no console errors')
if (errs.length) fails++
await b.close()
process.exit(fails ? 1 : 0)
