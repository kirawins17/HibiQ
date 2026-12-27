// The style wheel: turning it changes nothing, a click locks the name in.      node tests/wheel-click.mjs [url]
import { chromium } from 'playwright'
const url = process.argv[2] ?? 'http://127.0.0.1:5341'; let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', (e) => ok(false, e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke', startupIntro: false }, version: 6 })))
await p.goto(url); await p.waitForFunction(() => window.__playback); await p.waitForTimeout(900); await p.evaluate(() => dispatchEvent(new Event('hibiq-demo'))); await p.waitForTimeout(1500)
const style = () => p.evaluate(() => JSON.parse(localStorage.getItem('hibiq.settings')).state.style)
const mid = () => p.evaluate(() => document.querySelector('.sw-list')?.getAttribute('aria-activedescendant')?.slice(3)), wait = (ms) => p.waitForTimeout(ms)
const open = async () => { await p.evaluate(async () => (await import('/src/state/intents.ts')).setWheelOpen(true)); await wait(900) }
const shut = () => p.locator('.style-wheel').waitFor({ state: 'detached', timeout: 1500 }).then(() => true, () => false)
const over = () => p.mouse.move(1150, 330), scroll = async (n) => { for (let i = 0; i < n; i++) { await p.mouse.wheel(0, 70); await wait(20) } }
/** what a click on the centred name hits */
const box = async (id) => { const r = await p.locator(`#sw-${id}`).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
await open(); await over(); await scroll(3); await wait(3000)
let c = await mid(); ok(c !== 'karaoke' && await style() === 'karaoke', `scrolled to ${c} and left for 3 s: still karaoke`)
ok(await p.locator('.sw-name[aria-selected=true]').textContent() === 'Karaoke', 'the locked name is the one marked as chosen')
await p.mouse.click(...await box(c)); await wait(420); ok(await style() === c, `a click locks ${c} in at once`); ok(await p.locator('.style-wheel[data-locked]').count() === 1, 'the notch lights')
await over(); await scroll(2); await p.mouse.down(); await p.mouse.up(); await wait(900); c = await mid(); ok(await style() !== 'karaoke' && await style() === c, `a click right after a scroll counts: ${c}`)
const next = await p.evaluate(() => { const a = [...document.querySelectorAll('.sw-name')], i = a.findIndex((x) => x.getAttribute('aria-selected') === 'true'); return a[(i + 2) % a.length].id.slice(3) })
await p.mouse.click(...await box(next)); await wait(900); ok(await mid() === next && await style() === next, `a click on another name rolls there and locks: ${next}`)
await p.mouse.move(1150, 300); await p.mouse.down(); await p.mouse.move(1150, 200, { steps: 6 }); await p.mouse.up(); await wait(1200); ok(await mid() !== next && await style() === next, 'dragging only turns it')
await p.keyboard.press('ArrowDown'); await wait(900); ok(await style() === next, 'the arrows only turn it')
await p.mouse.click(300, 300); ok(await shut() && await style() === next, 'a click away closes it on the locked style')
await open(); await p.keyboard.press('ArrowDown'); await wait(700); c = await mid(); await p.mouse.click(...await box(c)); await over(); await p.mouse.wheel(0, 70); await wait(60); await p.mouse.click(300, 300); ok(await shut() && await style() === c, `a click, a scroll and a click away at once: still ${c}`)
await open(); await p.keyboard.press('ArrowDown'); await wait(600); c = await mid(); await p.keyboard.press('Enter'); ok(await shut() && await style() === c && c !== next, `Enter locks ${c} and closes`)
await open(); await over(); await scroll(2); await wait(400); await p.mouse.click(...await box(await mid())); await wait(400); ok(await style() !== c, 'locked another'); await p.keyboard.press('Escape'); ok(await shut() && await style() === c, 'Esc puts back the one you came with')
ok(await p.locator('.wheel-jelly').count() === 0, 'the jelly leaves with the wheel')
await open(); ok(await p.locator('.wheel-jelly:not([data-plain]) canvas').count() === 1, 'the jelly is drawn'); await p.keyboard.press('Escape'); await shut()
for (let i = 0; i < 12; i++) { await p.evaluate(async () => (await import('/src/state/intents.ts')).setWheelOpen(true)); await wait(180); await p.keyboard.press('Escape'); await wait(350) }
ok(await p.locator('canvas').count() > 0 && await p.locator('.wheel-jelly').count() === 0, 'opened and closed 12 times without a leftover')
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
