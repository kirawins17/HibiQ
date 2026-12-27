// 3.12 stage 8: the record crate in the Vinyl room, by pointer, keyboard, wheel and touch; empty; nothing overlapped.
//   PORT=5380 node tests/crate-312.mjs [out dir]     covers are drawn here; YouTube is blocked
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.14/vinyl'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const art = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl(${i * 47} 55% ${30 + (i % 4) * 12}%)"/><circle cx="${20 + (i * 17) % 60}" cy="${25 + (i * 29) % 50}" r="${12 + (i % 5) * 6}" fill="hsl(${i * 47 + 150} 60% 70%)"/><rect y="${60 + (i % 3) * 10}" width="100" height="6" fill="hsl(${i * 47 + 40} 70% 80%)"/></svg>`)
const recs = Array.from({ length: 14 }, (_, i) => ({ title: i === 2 ? 'A test title long enough that it has to be cut on the card' : `Test record ${i + 1}`, artist: `Test artist ${i + 1}`, art: art(i), t: 1e12 - i, ...(i === 3 ? {} : { video: 'AAAAAAAAAA' + String.fromCharCode(65 + i) }) }))
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function open(w, h, { player = 'bar', list = recs, ...o } = {}) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, ...o })).newPage()
  p.errs = []
  p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/^https:..[^/]*(youtube|ytimg|googlevideo)/, (r) => r.abort())
  await p.addInitScript(([player, list]) => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player, style: 'vinyl', autoHide: false }, version: 5 }))
    localStorage.setItem('hibiq.records', JSON.stringify(list))
  }, [player, list])
  await p.goto(BASE); await demo(p).click()
  await p.waitForSelector('.vc-box'); await p.waitForTimeout(3500)
  return p
}
const title = (p) => p.locator('.vc-card b').textContent()
for (const [w, h, player] of [[1280, 800, 'bar'], [900, 600, 'bar'], [600, 900, 'bar'], [1280, 800, 'circle'], [1280, 800, 'retro']]) {
  const n = `${w}x${h} ${player}`
  const p = await open(w, h, { player })
  const hits = await p.evaluate(() => {
    const r = document.querySelector('.vc-box').getBoundingClientRect(), out = []
    for (const q of ['.vt-line', '.vt-prev', '.vt-next', '.vt-deck', '.vt-can', '.vt-candle', '.transport', '.retro-deck', '.circle-player', '.dock-nav', '.q-tab', '.fan-tab']) for (const e of document.querySelectorAll(q)) {
      const c = e.getBoundingClientRect()
      if (c.width && r.left < c.right - 1 && c.left < r.right - 1 && r.top < c.bottom - 1 && c.top < r.bottom - 1) out.push(q)
    }
    if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || r.height < 44) out.push('window or size')
    return out
  })
  ok(!hits.length, `${n}: the crate covers nothing ${hits}`)
  await p.screenshot({ path: `${OUT}/table-${w}-${player}.png` })
  if (player === 'bar') {
    await p.locator('.vc-box').click(); await p.waitForTimeout(700)
    await p.mouse.move(w / 2, h / 2); await p.mouse.wheel(0, 100); await p.waitForTimeout(600)
    ok(await title(p) === 'Test record 2', `${n}: the wheel flips one`)
    const one = await p.evaluate(() => document.querySelector('.vc-rec').offsetWidth * .3), y = await p.evaluate(() => { const r = document.querySelector('.vc-stage').getBoundingClientRect(); return r.y + r.height / 2 })
    await p.mouse.move(w / 2, y); await p.mouse.down(); await p.mouse.move(w / 2 - one, y, { steps: 8 }); await p.mouse.move(w / 2 - 2 * one, y, { steps: 8 }); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(900)
    ok(await title(p) === 'Test record 4', `${n}: a pull moves the row by two (${await title(p)})`)
    const out = await p.evaluate(() => [...document.querySelectorAll('.vc button, .vc-card, .vc-title')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight }).length)
    ok(!out, `${n}: all of it is inside the window`)
    await p.screenshot({ path: `${OUT}/open-${w}.png` })
    ok(await p.evaluate(() => !document.querySelector('.vc').getAnimations({ subtree: true }).length), `${n}: still when left alone`)
  }
  ok(!p.errs.length, `${n}: no page errors ${p.errs.slice(0, 2)}`)
  await p.context().close()
}
{
  const p = await open(1280, 800)
  await p.locator('.vc-box').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(600)
  ok(await p.evaluate(() => document.activeElement?.className === 'vc-play'), 'keyboard: opens on Play')
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(100); await p.keyboard.press('ArrowUp')
  ok(await title(p) === 'Test record 2', 'keyboard: arrows flip')
  await p.keyboard.press('End'); ok(await title(p) === 'Test record 14', 'keyboard: End goes to the oldest')
  await p.keyboard.press('Escape'); await p.waitForTimeout(400)
  ok(await p.evaluate(() => !document.querySelector('.vc') && document.activeElement?.className === 'vc-box'), 'keyboard: Escape closes and gives the focus back')
  await p.keyboard.press('Enter'); await p.waitForTimeout(500)
  for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter'); await p.waitForTimeout(1200)
  const note = await p.locator('.vc-note').textContent()
  ok(note.length > 20, `a record from another app says why it cannot play here: "${note}"`)
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(450)
  await p.screenshot({ path: `${OUT}/out.png` }); await p.waitForTimeout(900)
  const q = await p.locator('.transport').textContent()
  ok(await p.locator('.vc').count() === 0, 'playing one closes the crate')
  ok(q.includes('Test record 5'), 'and it is the song in the player')
  await p.context().close()
  const s = await open(1280, 800)
  await s.locator('.vc-box').click(); await s.waitForTimeout(900)
  for (let i = 0; i < 3; i++) { await s.getByRole('button', { name: 'Add to a set' }).click({ timeout: 4000 }).catch(async (e) => { await s.screenshot({ path: `${OUT}/dbg.png` }); console.log(i, s.errs); throw e }); await s.keyboard.press('ArrowRight'); if (i === 2) break; await s.keyboard.press('ArrowRight') }
  await s.waitForTimeout(900); await s.screenshot({ path: `${OUT}/set.png` })
  ok(await s.getByRole('button', { name: 'Set is full' }).isDisabled(), 'a set holds three')
  const mid = await s.locator('.vc-rec.mid').getAttribute('data-i'); const b4 = await s.locator(`[data-i="${+mid + 2}"] .vc-face`).boundingBox()
  await s.mouse.click(b4.x + b4.width / 2, b4.y + b4.height / 2); await s.waitForTimeout(900); ok(+(await s.locator('.vc-rec.mid').getAttribute('data-i')) > +mid, 'pressing a record at the side brings it to the middle')
  // 9 in 10 frames. The first long glide draws every sleeve for the first time (about 22 ms alone, up to 33 in this run); after that it has to be smooth
  const glide = (key) => s.evaluate(async (key) => { const g = []; let l = performance.now(); document.querySelector('.vc-play').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); for (let i = 0; i < 70; i++) { await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); g.push(n - l); l = n } return g.sort((a, z) => a - z)[63] }, key)
  const first = await glide('Home'); await glide('End'); await s.waitForTimeout(400); const warm = await glide('Home')
  ok(first < 40, `the first long glide holds up (${first.toFixed(1)} ms)`)
  ok(warm < 22, `it glides smoothly (9 in 10 frames under ${warm.toFixed(1)} ms)`)
  await s.getByRole('button', { name: 'Play these 3 in order' }).click(); await s.waitForTimeout(1600)
  const order = await s.evaluate(() => { document.querySelector('[data-queue]').click(); return new Promise((r) => setTimeout(() => r([...document.querySelectorAll('.q-row.now b, .q-row.next b')].map((e) => e.textContent)), 1500)) })
  ok(order.slice(0, 3).join() === ['Test record 1', recs[2].title, 'Test record 5'].join(), `the set plays in order (${order.slice(0, 4)})`)
  ok(!s.errs.length, `no page errors ${s.errs}`); await s.context().close()
  const t = await open(600, 900, { hasTouch: true })
  await t.locator('.vc-box').tap(); await t.waitForTimeout(600)
  await t.getByRole('button', { name: 'Older record' }).tap(); ok(await title(t) === 'Test record 2', 'touch: the buttons flip')
  await t.context().close()
  const e = await open(1280, 800, { list: [], reducedMotion: 'reduce' })
  await e.locator('.vc-box').click(); await e.waitForTimeout(400)
  ok(await e.getByText('Nothing in the box yet').isVisible(), 'empty: says what fills it')
  await e.screenshot({ path: `${OUT}/empty.png` }); await e.context().close()
}
await b.close()
process.exit(bad ? 1 : 0)
