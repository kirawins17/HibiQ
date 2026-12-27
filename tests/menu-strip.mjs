// The menu's strip: one button with MENU over names that run without end; its panel takes part of the window, names fold out their
// parts, silver under the pointer and red for the open one.   node tests/menu-strip.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.19/menu-strip'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
for (const [w, h] of [[1440, 860], [1000, 640], [420, 800]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }), errs = []; p.on('pageerror', (e) => errs.push(String(e)))
  await p.route(/__nowplaying/, (r) => r.abort()); await p.addInitScript(() => localStorage.clear())
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await demo(p).click(); await p.waitForTimeout(2000); await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
  await p.screenshot({ path: `${out}/tucked-${w}.png` })
  const run = () => p.evaluate(() => { const r = document.querySelector('.ks-run'), one = r.children[0].getBoundingClientRect(), a = r.getBoundingClientRect(); return { top: a.top, bottom: a.bottom, one: one.height } })
  const r1 = await run(); await p.waitForTimeout(600); const r2 = await run()
  ok(r1.top !== r2.top, `${w}: the names behind MENU keep moving`)
  const loop = await p.evaluate(() => { const r = document.querySelector('.ks-run'), a = r.getAnimations()[0], full = a.effect.getComputedTiming().duration, at = (t) => { a.currentTime = t; const b = r.getBoundingClientRect(); return [b.top, b.bottom] }; a.pause(); const s = at(0), e = at(full - .01); const one = r.children[0].getBoundingClientRect().height; a.play(); return { seam: Math.abs(s[0] - e[0] - one), covers: e[1] >= innerHeight && s[0] <= 0 } })
  ok(loop.seam < 1.5 && loop.covers, `${w}: the loop has no seam and never runs out (${loop.seam.toFixed(2)} px)`)
  const s = await p.evaluate(() => { const st = document.querySelector('.ks-strip').getBoundingClientRect(), m = document.querySelector('.ks-menu').getBoundingClientRect(); return { in: m.left >= st.left && m.right <= st.right && m.top > 60, over: [...document.querySelectorAll('.mn-head *, .mn-top *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length, page: document.querySelector('.mn-stage').getBoundingClientRect().left >= st.right } })
  ok(s.in && s.page && !s.over, `${w}: MENU is whole on the strip and the page starts beside it (${JSON.stringify(s)})`)
  await p.mouse.click(20, h - 30); await p.waitForTimeout(620); ok(+(await p.locator('.ks-list > [data-on] .ks-fold').evaluate((e) => getComputedStyle(e).opacity)) < .05, `${w}: the parts wait for the last panel`); await p.screenshot({ path: `${out}/opening-${w}.png` }); await p.waitForTimeout(1500); await p.mouse.move(w - 5, 5); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/open-${w}.png` })
  const o = await p.evaluate(() => { const v = document.querySelector('.ks-over').getBoundingClientRect(), q = [...document.querySelectorAll('.ks-word')].map((e) => e.getBoundingClientRect()); return { share: v.right / innerWidth, cut: q.filter((r) => r.right > v.right - 8 || r.bottom > innerHeight).length, left: new Set(q.map((r) => Math.round(r.left))).size, red: getComputedStyle(document.querySelector('.ks-list > [data-on] .ks-link')).color, white: getComputedStyle(document.querySelector('.ks-list > :not([data-on]) .ks-link')).color, parts: [...document.querySelectorAll('.ks-list > [data-on] .ks-part')].map((e) => e.textContent), scroll: document.querySelector('.ks-list').scrollHeight <= innerHeight + 1 } })
  ok(w < 700 || (o.share > .3 && o.share < .5), `${w}: the panel takes part of the window (${(o.share * 100).toFixed(0)}%)`)
  ok(!o.cut && o.left === 1 && o.scroll, `${w}: every name is whole, on one left edge, no scrolling`); ok(o.red === 'rgb(255, 58, 66)' && o.white === 'rgb(251, 246, 241)', `${w}: red for the open one, white for the rest`); ok(o.parts.join() === 'Styles,Saved looks', `${w}: Look holds ${o.parts}`)
  const name = (n) => p.locator('.ks-link', { hasText: n })
  await name('Words').hover(); await p.waitForTimeout(300); ok(/gradient/.test(await name('Words').locator('.ks-word').evaluate((e) => getComputedStyle(e).backgroundImage)), `${w}: silver under the pointer`); await p.screenshot({ path: `${out}/hover-${w}.png` })
  await name('Light').click(); await p.waitForTimeout(1200); await p.locator('.ks-strip').click(); await p.waitForTimeout(1800); await p.mouse.move(w - 5, 5); await p.screenshot({ path: `${out}/light-${w}.png` })
  ok(await p.locator('.mn-title-w').textContent() === 'Light' && await p.locator('.ks[data-open]').count() === 1 && (await p.locator('.ks-list > [data-on] .ks-part').allTextContents()).join() === 'HibiQ,Edge,Weather', `${w}: Light opens its page and folds out HibiQ, Edge, Weather`)
  await p.locator('.ks-part', { hasText: 'Weather' }).click(); await p.waitForTimeout(1200)
  const at = await p.evaluate(() => { const c = document.querySelector('.mn-card[data-state="active"]').getBoundingClientRect(), n = document.querySelector('[data-part="air"]').getBoundingClientRect(); return n.top >= c.top - 2 && n.top < c.bottom - 60 })
  ok(at && await p.locator('.ks[data-open]').count() === 0, `${w}: Weather goes straight there and tucks the panel away`)
  await p.locator('.ks-strip').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(1800); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  ok(await p.locator('.mn-title-w').textContent() === 'Look', `${w}: Enter, arrow, Enter works from the keyboard`)
  await p.waitForTimeout(900); await p.keyboard.press('Enter'); await p.waitForTimeout(1500); await p.keyboard.press('Escape'); await p.waitForTimeout(900); ok(await p.locator('.ks[data-open]').count() === 0 && await p.locator('#hibiq-menu.open').count() === 1 && await p.evaluate(() => document.activeElement.className === 'ks-strip'), `${w}: Esc tucks the panel first`)
  if (w > 700) { await p.locator('.ks-strip').click(); await p.waitForTimeout(1600); await p.mouse.click(w - 60, h / 2); await p.waitForTimeout(900); ok(await p.locator('.ks[data-open]').count() === 0 && await p.locator('#hibiq-menu.open').count() === 1, `${w}: a click beside the panel tucks it away`) }
  ok(!errs.length, `${w}: no page errors ${errs.join(' | ')}`); await p.close()
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
