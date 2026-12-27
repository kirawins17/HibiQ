// Car edit: the translation and romanisation of a line sit in a caption of their own under the lyric,
// never on it. Loads tests/fixtures/tokyo-drift.lrc (Japanese plus same-time translation lines),
// checks the boxes of lyric, caption, chip and the shared subtitle for overlap at three window sizes,
// then the refresh button and the R key. Screenshots: reference/caredit/captions-*.png
//   URL=http://127.0.0.1:5180 node tests/caredit-captions.mjs
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
const URL = process.env.URL ?? 'http://127.0.0.1:5180'
mkdirSync('reference/caredit', { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
let fail = 0
const ok = (c, ...m) => { if (!c) fail++; console.log(c ? 'PASS' : 'FAIL', ...m) }
const hit = (a, c) => a && c && a.left < c.right && a.right > c.left && a.top < c.bottom && a.bottom > c.top
for (const [w, h] of [[1600, 900], [1366, 768], [1000, 700]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } })
  const p = await ctx.newPage()
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit', romanize: true, lyricLang: 'both' }, version: 5 })); localStorage.setItem('hibiq.caredit.mode', 'still') })
  await p.goto(URL)
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
  await ch.setFiles([resolve('tests/fixtures/tokyo-drift.lrc')])
  const boxes = () => p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const x = e.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom, text: e.textContent } }
    return { line: r('.ed-line:not(.out)'), caps: [...document.querySelectorAll('.ed-cap')].map((e) => { const x = e.getBoundingClientRect(); return { left: x.left, right: x.right, top: x.top, bottom: x.bottom, text: e.textContent } }), shared: r('.romanised p'), chip: r('.ce-chip'), dock: r('.transport'), lyrics: r('.ed-lyrics') }
  })
  for (const [at, want] of [[2500, 'The bread is still warm'], [7500, 'Tokyo at night'], [12500, null], [17500, 'Become the wind'], [22500, 'This is Tokyo']]) {
    await p.waitForFunction((t) => window.__hibiqProbe().position > t, at, { timeout: 40000 })
    await p.waitForTimeout(700)
    const x = await boxes()
    const tag = `${w}x${h} @${at}`
    ok(x.line, `${tag}: lyric "${x.line?.text.slice(0, 30)}"`)
    ok(!x.shared, `${tag}: shared subtitle stays out of Car edit`)
    if (want) ok(x.caps.some((c) => c.text.includes(want)), `${tag}: caption shows "${want}" (${x.caps.map((c) => c.text.slice(0, 24)).join(' | ')})`)
    else ok(x.caps.length === 0, `${tag}: a line with no translation has no caption`)
    for (const c of x.caps) {
      ok(c.top >= x.line.bottom - 1, `${tag}: caption below the lyric (gap ${Math.round(c.top - x.line.bottom)}px)`)
      ok(!hit(c, x.dock) && !hit(c, x.chip), `${tag}: caption clear of dock and chip`)
      ok(c.left >= 0 && c.right <= w && c.bottom <= h, `${tag}: caption on screen`)
    }
    ok(!hit(x.line, x.dock), `${tag}: lyric clear of the dock`)
    if (w === 1600 && [2500, 22500].includes(at)) await p.screenshot({ path: `reference/caredit/captions-${w}-${at}.png` })
    if (w !== 1600 && at === 22500) await p.screenshot({ path: `reference/caredit/captions-${w}-${at}.png` })
  }
  if (w === 1600) {
    // refresh button: next to the active mode only, deals another photo; R does the same
    const names = await p.locator('.ce-chip button').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label') || e.textContent.trim()))
    ok(names.join('|').startsWith('Edits|Still|Another photo'), `refresh sits beside Still only: ${names.join(' | ')}`)
    const title = await p.locator('.ce-refresh').getAttribute('title')
    ok(title === 'Another photo (R)', `tooltip: ${title}`)
    await p.mouse.move(700, 400); await p.mouse.move(60, 40)
    const photo = () => p.locator('.ce-tag').getAttribute('href')
    const seen = [await photo()]
    for (let i = 0; i < 4; i++) { await p.locator('.ce-refresh').click(); await p.waitForTimeout(500); seen.push(await photo()) }
    ok(seen.every((s, i) => i === 0 || s !== seen[i - 1]), `refresh deals a new photo each time: ${seen.join(' > ')}`)
    const before = await photo()
    await p.keyboard.press('r'); await p.waitForTimeout(500)
    const after = await photo()
    ok(after !== before, `R deals another photo (${before} > ${after})`)
    const rm = await p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.reducedMotion)
    ok(rm !== 'on', `R in Car edit did not toggle reduced motion (${rm})`)
    await p.screenshot({ path: 'reference/caredit/refresh-still.png', clip: { x: 0, y: 0, width: 520, height: 120 } })
  }
  await ctx.close()
}
await b.close()
process.exit(fail ? 1 : 0)
