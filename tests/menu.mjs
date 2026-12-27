// The merged menu: one hamburger opens everything. Checks the reveal (a transform, from the click),
// hover bands, that hovering loads nothing, keyboard (P, /, Esc, G), search, favourites, recently used,
// the remembered section, click-outside, open time, and that every section is reachable and fully
// visible from 800x600 up to 4K and ultrawide.
//   BASE=http://127.0.0.1:5186 node tests/menu.mjs   (dev server; default 127.0.0.1:5173). Screenshots: reference/clips/s14-menu
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
mkdirSync('reference/screens/menu', { recursive: true })
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && !/favicon|ERR_|Failed to load resource/.test(m.text()) && errs.push(m.text()))
const js = []
p.on('request', (r) => /\.(tsx|ts|js)(\?|$)/.test(r.url()) && js.push(r.url()))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() } })
await p.route(/__nowplaying/, (r) => r.abort()) // never reach the real bridge: it can pause other players
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(2500)

// one menu button, nothing stray
ok(await p.locator('#menu-btn').count() === 1, 'one menu button')
ok(await p.locator('.panel-toggle, .source-menu, .panel-foot, .sm-card').count() === 0, 'old menus and the stray footer are gone')

// open from the hamburger: the disc grows from the click as a transform
const t = await p.locator('#menu-btn').boundingBox()
await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2)
await p.waitForTimeout(700)
await p.mouse.click(t.x + t.width / 2, t.y + t.height / 2)
await p.waitForTimeout(150)
const mid = await p.evaluate(() => { const w = document.querySelector('.menu-reveal'); return { mx: w.style.getPropertyValue('--mx'), tr: getComputedStyle(w.querySelector('.menu-disc')).transform, clip: getComputedStyle(w).clipPath } })
ok(Math.abs(parseFloat(mid.mx) - (t.x + t.width / 2)) < 2, `disc grows from the click point (${mid.mx})`)
ok(/matrix/.test(mid.tr) && mid.clip === 'none', 'the reveal animates transform, not clip-path')
await p.waitForTimeout(1100)
ok((await p.evaluate(() => getComputedStyle(document.querySelector('.menu-disc')).backgroundColor)) === 'rgb(242, 35, 44)', 'red disc')
ok((await p.locator('.menu-row').count()) === 5, 'five groups: Look, Light, Words, Listen, App')
ok(await p.evaluate(() => document.activeElement?.classList.contains('menu-row')), 'focus lands on the active row')
ok(await p.locator('.mn-now').textContent().then((x) => /Demo/.test(x)), 'now playing shows the source')
await p.screenshot({ path: 'reference/clips/s14-menu/open-1600.png' })

// hover band from above
const row = p.locator('.menu-row').nth(2)
const rb = await row.boundingBox()
const before = js.length
await p.mouse.move(rb.x + 200, rb.y - 30)
await p.mouse.move(rb.x + 200, rb.y + 6, { steps: 3 })
await p.waitForTimeout(700)
ok(await row.evaluate((a) => a.style.getPropertyValue('--from') === '-101%' && a.classList.contains('is-on')), 'band enters from the top edge and covers the row')
await p.mouse.move(rb.x + 200, rb.y + rb.height + 30, { steps: 3 })
await p.waitForTimeout(80)
ok(await row.evaluate((a) => a.style.getPropertyValue('--from') === '101%' && !a.classList.contains('is-on')), 'band leaves by the bottom edge')
for (let i = 0; i < 5; i++) { const r = await p.locator('.menu-row').nth(i).boundingBox(); await p.mouse.move(r.x + 100, r.y + r.height / 2, { steps: 2 }) }
await p.locator('.menu-row').first().click()
const tiles = p.locator('.sp-card')
for (let i = 0; i < await tiles.count(); i++) await tiles.nth(i).hover({ force: true }).catch(() => {})
await p.waitForTimeout(400)
ok(js.length === before, `hovering rows and tiles loaded nothing (${js.length - before} requests)`)

// favourites and recently used
await p.getByRole('button', { name: 'Add Neon to favourites' }).click()
ok(await p.locator('.sp-group[aria-label="Favourites"] .sp-card').count() === 1, 'starred style shows under Favourites')
await p.getByRole('button', { name: /^Neon\./ }).first().click()
await p.waitForTimeout(600)
await p.getByRole('button', { name: /^Aurora\./ }).first().click()
await p.waitForTimeout(600)
const rec = await p.locator('.sp-group[aria-label="Recently used"] .sp-name').allTextContents()
ok(rec[0] === 'Neon' && rec.length >= 2, 'recently used lists the previous styles: ' + rec.join(', '))

// picker: thumbnails are static images, the grid works by keyboard, categories filter
ok(await p.evaluate(() => [...document.querySelectorAll('.sp-thumb img')].every((i) => /\/thumbs\/.+\.webp$/.test(i.getAttribute('src')))), 'every card shows a pre-rendered thumbnail')
await p.locator('.sp-group[aria-label="Social"] .sp-pick').first().focus()
const f0 = await p.evaluate(() => document.activeElement.getAttribute('aria-label'))
await p.keyboard.press('ArrowRight')
const f1 = await p.evaluate(() => document.activeElement.getAttribute('aria-label'))
await p.keyboard.press('ArrowDown')
const f2 = await p.evaluate(() => document.activeElement.getAttribute('aria-label'))
ok(f0 !== f1 && f1 !== f2 && /^Notifications/.test(f1), `arrow keys move through the grid (${f0?.split('.')[0]} > ${f1?.split('.')[0]} > ${f2?.split('.')[0]})`)
await p.keyboard.press('Enter')
await p.waitForTimeout(700)
const picked = await p.evaluate(() => document.querySelector('.app').dataset.style)
ok(picked !== 'aurora', `Enter picks the focused card (${picked})`)
await p.keyboard.press('f')
ok(await p.evaluate(() => document.activeElement.closest('.sp-card')?.querySelector('.sp-fav')?.getAttribute('aria-pressed') === 'true'), 'F stars the focused card')
await p.getByRole('radio', { name: 'Cinematic' }).click()
const worlds = await p.locator('.mn-card:not([hidden]) .sp-body .sp-name').allTextContents()
ok(worlds.length >= 5 && worlds.includes('Spiral') && !worlds.includes('Messages'), 'Cinematic chip filters: ' + worlds.join(', '))
// every style sits in exactly one family, and the family counts add up
const fam = await p.evaluate(() => [...document.querySelectorAll('.sp-chip')].map((c) => [c.dataset.k, Number(c.querySelector('small')?.textContent)]))
const total = fam.find(([k]) => k === 'all')[1]
ok(fam.filter(([k]) => k !== 'all' && k !== 'fav').reduce((a, [, n]) => a + n, 0) === total, 'family counts add up to all ' + total + ': ' + fam.map(([k, n]) => k + ' ' + n).join(', '))
await p.getByRole('radio', { name: 'All', exact: false }).first().click()
await p.screenshot({ path: 'reference/clips/s14-menu/picker.png' })

// close: Esc; focus returns to the button
await p.keyboard.press('Escape')
await p.waitForTimeout(100)
ok(await p.evaluate(() => document.querySelector('.menu-reveal').classList.contains('closing')), 'closing keeps it visible while the disc shrinks')
await p.waitForTimeout(900)
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.menu-reveal')).visibility === 'hidden'), 'hidden after the shrink')
ok(await p.evaluate(() => document.activeElement?.id === 'menu-btn'), 'focus returns to the menu button')

// "/" in the open menu jumps to the search; Enter picks the first match; Esc clears then closes
await p.keyboard.press('p')
await p.waitForTimeout(900)
await p.keyboard.press('/')
await p.waitForTimeout(400)
ok(await p.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Search styles'), '/ with the menu open focuses the style search')
ok(await p.locator('.sp-scrim').count() === 0, 'and does not also open the global search sheet')
await p.keyboard.type('vinyl')
ok(await p.locator('.mn-card:not([hidden]) .sp-card').count() === 1, 'search narrows to one style')
await p.keyboard.press('Enter')
await p.waitForTimeout(800)
ok((await p.evaluate(() => document.querySelector('.app').dataset.style)) === 'vinyl', 'Enter picks the match')
await p.keyboard.type('zzzz')
ok(await p.locator('.mn-card:not([hidden]) .panel-note').first().textContent().then((x) => /No style matches/.test(x)), 'empty search explains itself')
await p.keyboard.press('Escape')
ok((await p.locator('.mn-search input').inputValue()) === '' && (await p.evaluate(() => document.querySelector('.menu-reveal').classList.contains('open'))), 'first Esc clears the search')
await p.keyboard.press('Escape')
await p.waitForTimeout(300)
ok(!(await p.evaluate(() => document.querySelector('.menu-reveal').classList.contains('open'))), 'second Esc closes')

// P toggles; remembers the last section across a reload; click outside closes
await p.keyboard.press('p')
await p.waitForTimeout(500)
await p.getByRole('tab', { name: 'App' }).click()
await p.reload()
await demo(p).click()
await p.waitForTimeout(1500)
await p.keyboard.press('p')
await p.waitForTimeout(900)
ok((await p.getByRole('tab', { name: 'App' }).getAttribute('data-state')) === 'active', 'reopens on the last group (App)')
await p.mouse.click(800, 900 - 6)
await p.waitForTimeout(300)
ok(!(await p.evaluate(() => document.querySelector('.menu-reveal').classList.contains('open'))), 'clicking empty red space closes')

// open time: key press to the first painted frame of the open menu, and no long task
const timing = await p.evaluate(async () => {
  const long = []
  const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(e.duration)))
  po.observe({ type: 'longtask', buffered: false })
  const runs = []
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }))
    await new Promise((r) => { const f = () => document.querySelector('.menu-reveal.open') ? requestAnimationFrame(() => r()) : requestAnimationFrame(f); f() })
    runs.push(performance.now() - t0)
    await new Promise((r) => setTimeout(r, 900))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await new Promise((r) => setTimeout(r, 900))
  }
  po.disconnect()
  return { runs, long }
})
const worst = Math.max(...timing.runs)
ok(worst < 100, `menu opens in ${timing.runs.map((x) => x.toFixed(0)).join('/')} ms (worst ${worst.toFixed(0)})`)
ok(timing.long.every((d) => d < 50), `no long tasks while opening (${timing.long.map((d) => d.toFixed(0)).join(',') || 'none'})`)

// G opens the game, Esc puts it away
await p.keyboard.press('g')
await p.waitForTimeout(700)
ok(await p.locator('.game-canvas').isVisible(), 'G opens Ridgeline')
await p.keyboard.press('Escape')
await p.waitForTimeout(900)
ok(await p.locator('.game-canvas').count() === 0, 'Esc puts it away')

// every section reachable and fully visible at every size
const sizes = [[800, 600], [1024, 640], [1280, 720], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440], [3840, 2160], [600, 800], [420, 800]]
for (const [w, h] of sizes) {
  await p.setViewportSize({ width: w, height: h })
  await p.keyboard.press('p')
  await p.waitForTimeout(1000)
  const bad = []
  for (let i = 0; i < 5; i++) {
    const r = p.locator('.menu-row').nth(i)
    await r.click()
    await p.waitForTimeout(120)
    const res = await r.evaluate((el) => {
      const b = el.getBoundingClientRect()
      const card = document.querySelector('.mn-card:not([hidden])').getBoundingClientRect()
      const hit = document.elementFromPoint(b.left + Math.min(b.width - 4, 30), b.top + b.height / 2)
      const inside = (x) => x.left >= -0.5 && x.top >= -0.5 && x.right <= innerWidth + 0.5 && x.bottom <= innerHeight + 0.5
      return { row: inside(b), covered: !el.contains(hit), card: inside(card) && card.height > 120, name: el.getAttribute('aria-label') }
    })
    if (!res.row || res.covered || !res.card) bad.push(`${res.name}${res.row ? '' : ' row-out'}${res.covered ? ' covered' : ''}${res.card ? '' : ' card'}`)
  }
  // nothing overlaps: the head stays above the rows and card
  const lay = await p.evaluate(() => {
    const h = document.querySelector('.mn-head').getBoundingClientRect()
    const m = document.querySelector('.mn-main').getBoundingClientRect()
    return h.bottom <= m.top + 0.5
  })
  ok(bad.length === 0 && lay, `${w}x${h}: all 5 groups reachable, visible, uncovered${bad.length ? ' : ' + bad.join(', ') : ''}${lay ? '' : ' (head overlaps)'}`)
  await p.locator('.menu-row').first().click()
  await p.waitForTimeout(200)
  await p.screenshot({ path: `reference/clips/s14-menu/sweep-${w}x${h}.png` })
  await p.keyboard.press('Escape')
  await p.waitForTimeout(900)
}
ok(errs.length === 0, 'no console errors ' + errs.slice(0, 2).join(' | '))
await b.close()
process.exit(fails ? 1 : 0)
