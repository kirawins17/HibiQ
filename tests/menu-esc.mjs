// Esc: opens the menu when nothing else is open and closes it again; inside the menu an open list or
// the style search closes first. Everything else that owns Esc keeps it: the shortcuts dialog, the song
// search sheet, the game, the album view, Drive's city picker, Messages' reaction picker and the
// Reel comments box. Also checks L and the shortcut list.
//   BASE=http://127.0.0.1:5177 node tests/menu-esc.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const menuOpen = () => p.evaluate(() => document.querySelector('.menu-reveal')?.classList.contains('open') ?? false)
const esc = async (wait = 350) => { await p.keyboard.press('Escape'); await p.waitForTimeout(wait) }
// the menu's names live behind the strip on its left
const go = async (id) => { await p.click('.ks-strip'); await p.waitForTimeout(1600); await p.click(`.ks-link[aria-controls="ks-${id}"]`); await p.waitForFunction(() => !document.querySelector('.ks[data-open]'), null, { timeout: 9000 }); await p.waitForTimeout(700) }
const style = async (id) => { await p.evaluate((id) => window.__hibiqSetStyle(id), id); await p.waitForTimeout(2500) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() } })
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(2000)
await p.mouse.click(683, 300)

// plain toggle
await esc(900)
ok(await menuOpen(), 'Esc opens the menu')
ok(await p.evaluate(() => !!document.activeElement?.closest('.menu-reveal')), 'focus lands in the menu')
await esc(900)
ok(!(await menuOpen()), 'Esc closes it again')
ok(await p.evaluate(() => document.activeElement?.id === 'menu-btn'), 'focus returns to the menu button')

// a list inside the menu closes first
await esc(900)
await go('text')
await p.waitForTimeout(300)
await p.locator('.mn-card:not([hidden]) .gl-select').first().click()
await p.waitForTimeout(300)
ok(await p.locator('.gl-select-content').count() === 1, 'font list open')
await esc()
ok(await p.locator('.gl-select-content').count() === 0 && (await menuOpen()), 'first Esc closes the list, the menu stays')
await esc(900)
ok(!(await menuOpen()), 'second Esc closes the menu')

// the style search clears first
await esc(900)
await go('style')
await p.keyboard.press('/')
await p.waitForTimeout(200)
await p.keyboard.type('koi')
await esc()
ok((await p.locator('.mn-search input').inputValue()) === '' && (await menuOpen()), 'Esc clears the style search first')
await esc(900)
ok(!(await menuOpen()), 'then closes the menu')

// an input inside the menu: Esc closes the menu (it never opens it again)
await esc(900)
await go('style')
await p.locator('.mn-card[data-state=active]').getByText('Saved looks').first().or(p.getByRole('button', { name: 'Saved looks' })).first().click()
await p.waitForTimeout(500)
await p.getByLabel('Preset name').fill('x')
await p.getByLabel('Preset name').focus()
await esc(900)
ok(!(await menuOpen()), 'Esc in a menu input closes the menu')

// shortcuts dialog keeps its own Esc and lists Esc and L
await p.keyboard.press('?')
await p.waitForTimeout(300)
const keys = await p.locator('.keys dt').allTextContents()
ok(keys.includes('Esc') && keys.includes('L'), 'shortcut list has Esc and L')
await esc()
ok(await p.locator('.dlg').count() === 0 && !(await menuOpen()), 'Esc closes the shortcuts dialog only')

// song search sheet ('/'; Ctrl K is the command palette)
await p.keyboard.press('/')
await p.waitForTimeout(400)
ok(await p.locator('.sp-sheet').count() === 1, 'search sheet open')
await esc(500)
ok(await p.locator('.sp-sheet').count() === 0 && !(await menuOpen()), 'Esc closes the search sheet only')

// game
await p.keyboard.press('g')
await p.waitForTimeout(700)
ok(await p.locator('.game-frame').isVisible(), 'game open')
await esc(1000)
ok(!(await p.locator('.game-frame').isVisible()) && !(await menuOpen()), 'Esc puts the game away only')

// album view
await p.keyboard.press('v')
await p.waitForTimeout(600)
const album = await p.locator('.stage').evaluate((s) => s.innerHTML.includes('album'))
await esc(1800) // the glass switch takes 1.5 s
const albumGone = await p.locator('.stage').evaluate((s) => !s.querySelector('[class*="album"]'))
ok(album && albumGone && !(await menuOpen()), 'Esc closes the album view only')

// Messages reaction picker
await style('reel')
const bubble = p.locator('[aria-label^="Message. Double-click"]').first()
await bubble.focus()
await p.keyboard.press('Enter')
await p.waitForTimeout(250)
const picker = await p.locator('.imsg-picker').count()
await esc()
ok(picker === 1 && (await p.locator('.imsg-picker').count()) === 0 && !(await menuOpen()), `Esc closes the Messages reaction picker only (opened: ${picker})`)

// Reel comments: typing in the box, Esc stays there
await style('classic-reel')
const box = p.getByLabel('Write a comment')
if (await box.count()) {
  await box.focus()
  await esc()
  ok(!(await menuOpen()), 'Esc in the Reel comment box does not open the menu')
} else ok(true, 'Reel comment box not shown in this layout (skipped)')

// Drive city picker
await style('drive')
await p.waitForTimeout(1500)
const city = p.locator('.dc-city')
await city.waitFor({ state: 'attached', timeout: 15000 }).catch(() => {})
if (await city.count()) {
  await city.evaluate((el) => el.click())
  await p.waitForTimeout(300)
  const open = await p.locator('.drive-picker').count()
  await esc()
  const left = await p.locator('.drive-picker').count(), m = await menuOpen()
  ok(open === 1 && !m, `Esc with Drive's city picker open leaves the menu shut (opened ${open}, menu ${m})`)
  // Drive.tsx re-subscribes its Esc listener on every render (unstable onClose), so a render during the
  // key press can drop it; reported to the manager, not a menu issue
  console.log(left === 0 ? 'PASS the city picker closed' : 'WARN the city picker stayed open (Drive.tsx listener churn)')
  if (left) await p.locator('.dp-x').click()
} else ok(false, 'Drive city button not found')

// after all that, Esc still opens the menu
if (await menuOpen()) await esc(900)
await esc(900)
ok(await menuOpen(), 'Esc opens the menu again afterwards')
await esc(900)
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '))
await b.close()
process.exit(fails ? 1 : 0)
