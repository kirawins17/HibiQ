// 3.8: the style wheel (keys, scroll, put back, video out of the way) and the start page's metal button.
//   URL=http://localhost:5341 node tests/wheel-metal.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const URL = process.env.URL ?? 'http://localhost:5341'
const errors = []
{
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 2 })
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(URL); await p.waitForSelector('.metal')
  await p.waitForTimeout(2500)
  ok(await p.evaluate(() => 'live' in document.querySelector('.metal-rim').dataset), 'the metal is running')
  await p.screenshot({ path: `${OUT}/metal-page.png` })
  const r = await p.locator('.metal').boundingBox()
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}/metal-${i}.png`, clip: { x: r.x - 16, y: r.y - 14, width: r.width + 210, height: r.height + 28 } }) }
  await p.close()
}
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
p.on('pageerror', (e) => errors.push(e.message))
await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
await p.goto(URL)
await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
await p.evaluate(() => window.__hibiqSearch.playNow({ videoId: 'OiC1rgCPmUQ', title: 'Dance The Night', artist: 'Dua Lipa', rawTitle: 'Dance The Night', channel: 'Dua Lipa', thumb: 'https://i.ytimg.com/vi/OiC1rgCPmUQ/mqdefault.jpg', durationMs: 177000 }))
await p.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() === 1, null, { timeout: 30000 })
const style = () => p.evaluate(async () => (await import('/src/state/settings.ts')).useSettings.getState().style)
const sel = () => p.locator('.sw-name[aria-selected="true"]').textContent()
const was = await style()
await p.mouse.move(683, 720); await p.waitForTimeout(600)
await p.getByRole('button', { name: 'More controls' }).click(); await p.waitForTimeout(600)
await p.getByRole('menuitem', { name: 'Change style' }).click(); await p.waitForTimeout(900)
const name0 = await sel()
await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown')
await p.waitForTimeout(100)
ok((await style()) === was, 'nothing changes while it is still turning')
await p.waitForTimeout(1500)
const tried = await style()
ok(tried !== was && (await sel()) !== name0, `it tries on the style it rests on (${was} to ${tried})`)
await p.screenshot({ path: `${OUT}/wheel.png` })
const hit = await p.evaluate(() => { const w = document.querySelector('.yt-win'), l = document.querySelector('.style-wheel').getBoundingClientRect(), r = w.getBoundingClientRect(); return getComputedStyle(w).opacity !== '0' && r.right > l.left + l.width * .14 + 1 && r.left < l.right })
ok(!hit, 'the video stepped aside')
await p.keyboard.press('Escape'); await p.waitForTimeout(700)
ok((await style()) === was && !(await p.locator('.style-wheel').count()), 'Esc puts the old style back')
await p.mouse.move(683, 720); await p.getByRole('button', { name: 'More controls' }).click(); await p.waitForTimeout(600)
await p.getByRole('menuitem', { name: 'Change style' }).click(); await p.waitForTimeout(900)
await p.mouse.move(1200, 380)
for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, 70); await p.waitForTimeout(60) }
await p.waitForTimeout(1200)
const scrolled = await style()
await p.mouse.click(400, 300); await p.waitForTimeout(700)
ok(scrolled !== was && (await style()) === scrolled && !(await p.locator('.style-wheel').count()), `scrolling picks ${scrolled}; a click outside keeps it`)
ok(!errors.length, `no page errors ${errors.slice(0, 2).join(' | ')}`)
await b.close()
process.exit(bad ? 1 : 0)
