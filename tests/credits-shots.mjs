// The menu's Credits: the thank-you, a card for every style, then the other three pages from the keyboard.
//   node tests/credits-shots.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.17/credits'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
for (const [w, h] of [[1366, 768], [420, 800]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.clear())
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await demo(p).click()
  await p.waitForTimeout(2000)
  await p.keyboard.press('Escape'); await p.waitForTimeout(1400)
  await p.locator('.ks-strip').click(); await p.waitForTimeout(900); await p.waitForTimeout(700); await p.locator('.ks-link', { hasText: 'App' }).click(); await p.waitForTimeout(1200); await p.locator('.ks-strip').click(); await p.waitForTimeout(1600); await p.locator('.ks-part', { hasText: 'Credits' }).click(); await p.waitForTimeout(1100)
  const thanks = p.locator('.cr-thanks')
  await thanks.scrollIntoViewIfNeeded(); await p.waitForTimeout(400)
  ok(await thanks.isVisible(), `${w}: the thank-you is there`)
  ok(await p.locator('.cr-card').count() === 29, `${w}: a card for every style`)
  ok(await p.evaluate(() => [...document.querySelectorAll('.cr-card img')].every((i) => i.loading === 'lazy' || i.naturalWidth > 0)), `${w}: with its picture`)
  ok(await p.locator('.cr-card[data-id="typegarden"] a').count() >= 1, `${w}: with its links`)
  await p.screenshot({ path: `${out}/styles-${w}.png` })
  let n = 29
  for (const page of ['Songs and art', 'Sounds', 'Type and code']) {
    const b = p.getByRole('button', { name: page }); await b.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
    ok(await b.getAttribute('aria-pressed') === 'true', `${w}: Enter opens ${page}`); n += await p.locator('.cr-card').count()
    await p.screenshot({ path: `${out}/${page.split(' ')[0].toLowerCase()}-${w}.png` })
    ok(await p.evaluate(() => { const c = document.querySelector('.cr').getBoundingClientRect(); return [...document.querySelectorAll('.cr-card, .cr-card *')].every((r) => r.getBoundingClientRect().right <= c.right + 1) }), `${w}: nothing spills sideways in ${page}`)
  }
  ok(n >= 29 + 13, `${w}: everyone is on a page (${n})`)
  ok(errs.length === 0, `${w}: no page errors ${errs.join(' | ')}`)
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
