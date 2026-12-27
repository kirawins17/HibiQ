// The lyric tag under the song: hover or Tab shows the refresh on top of it, a press opens Lyrics and Cover in glass,
// the tag says how it went; plain for the demo.   node tests/recheck-chip.mjs http://127.0.0.1:5341 [outdir]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.17/recheck'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off', startupIntro: false }, version: 6 })) })
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
await demo(p).click()
await p.waitForTimeout(2500)
ok(await p.locator('.tp-lyr').count() === 1 && await p.locator('.rc-tag').count() === 0, 'the demo has nothing to re-check: a plain tag')
// pretend a real song is playing (the bar only needs a track that is not the demo)
await p.route(/lrclib|itunes|musicbrainz|coverart/, (r) => r.abort()) // nothing out there answers
await p.evaluate(async () => {
  const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/core\/session\.ts/.test(n)).pop() ?? '/src/core/session.ts'
  const t0 = performance.now()
  ;(await import(u)).startExternal({ track: { id: 'desktop:test-song', title: 'Test Song', artist: 'Test Artist', durationMs: 200000 }, position: () => performance.now() - t0, playing: () => true, toggle: () => {}, seek: () => {} })
})
await p.waitForTimeout(4000)
await p.mouse.move(683, 740); await p.waitForTimeout(600)
const tag = p.locator('.rc-tag'), see = (q) => p.locator(q).evaluate((e) => +getComputedStyle(e).opacity)
const clip = { x: 100, y: 560, width: 600, height: 208 }
ok(await tag.count() === 1 && await see('.rc-over') === 0 && await see('.rc-face') === 1, `at rest only the tag shows (${(await p.locator('.rc-face').textContent()).trim()})`)
await p.screenshot({ path: `${out}/rest.png`, clip })
const box = JSON.stringify(await tag.boundingBox())
await tag.hover(); await p.waitForTimeout(500)
ok(await see('.rc-over') === 1 && await see('.rc-face') === 0, 'hover puts the refresh on top of it')
ok(JSON.stringify(await tag.boundingBox()) === box, 'and nothing moves')
await p.screenshot({ path: `${out}/hover.png`, clip })
await tag.click(); await p.waitForTimeout(700)
ok((await p.locator('.rc-pop button').allTextContents()).map((x) => x.trim()).join() === 'Lyrics,Cover', 'a press opens Lyrics and Cover')
ok(/blur/.test(await p.locator('.rc-pop').evaluate((e) => getComputedStyle(e).backdropFilter)) || await p.evaluate(() => document.documentElement.hasAttribute('data-lite')), 'in glass (plain in low power mode)')
await p.screenshot({ path: `${out}/open.png`, clip })
await p.keyboard.press('Escape'); await p.waitForTimeout(400)
ok(await p.locator('.rc-pop').count() === 0 && await p.evaluate(() => document.activeElement?.classList.contains('rc-tag') && !document.querySelector('#hibiq-menu.open')), 'Esc closes it, gives the focus back and opens no menu')
await p.mouse.move(683, 300)
await p.keyboard.press('Enter'); await p.waitForTimeout(500)
ok(await p.evaluate(() => document.activeElement?.textContent.trim()) === 'Lyrics', 'Enter opens it with the focus on Lyrics')
// the result, with the network cut: honest about nothing found
await p.keyboard.press('Enter'); await p.waitForFunction(() => /found|checked/i.test(document.querySelector('.rc-face')?.textContent ?? ''), null, { timeout: 30000 }).catch(() => {})
const said = (await p.locator('.rc-face').textContent()).trim()
ok(said === 'No lyrics found', `nothing found is said plainly ("${said}")`)
await p.screenshot({ path: `${out}/result.png`, clip })
await p.waitForTimeout(2800)
ok(await tag.evaluate((e) => e.classList.contains('is-idle')), 'then the tag is itself again')
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
