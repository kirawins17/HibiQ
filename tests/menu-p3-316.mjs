// 3.16 part 3: the jump bar per tab (press glides to the part, scroll moves the drop), glass buttons,
// and the now-playing card going back to the player.  PORT=5341 node tests/menu-p3-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/p3'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
const fails = []
const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
const tabs = p.getByRole('tab')
for (let i = 0; i < await tabs.count(); i++) {
  const name = (await tabs.nth(i).innerText()).trim().split('\n').pop().toLowerCase()
  await tabs.nth(i).click(); await p.waitForTimeout(800)
  const chips = p.locator('.mn-jump > button')
  const n = await chips.count()
  await p.screenshot({ path: `${OUT}/${name}-top.png` })
  if (n < 2) { ok(true, `${name}: no jump bar (${n})`); continue }
  ok((await chips.first().getAttribute('aria-pressed')) === 'true', `${name}: first chip on at the top`)
  const last = chips.nth(n - 1), lbl = await last.innerText()
  await last.click(); await p.waitForTimeout(1100)
  const st = await p.evaluate(() => { const c = document.querySelector('#hibiq-menu .mn-card[data-state="active"]'); return { top: c.scrollTop, max: c.scrollHeight - c.clientHeight } })
  ok(st.top > 0, `${name}: pressing ${lbl} scrolled the pane (${st.top}/${st.max})`)
  ok((await last.getAttribute('aria-pressed')) === 'true', `${name}: ${lbl} chip on after the glide`)
  const d = await p.evaluate(() => { const d = document.querySelector('.mn-jump .lq-drop'), on = document.querySelector('.mn-jump > [aria-pressed="true"]'); const a = d.getBoundingClientRect(), c = on.getBoundingClientRect(); return Math.abs(a.left - c.left) + Math.abs(a.width - c.width) })
  ok(d < 3, `${name}: drop sits under the chip (off by ${d.toFixed(1)}px)`)
  await p.screenshot({ path: `${OUT}/${name}-jump.png` })
  // scroll back to the top by hand: the first chip lights again
  await p.evaluate(() => document.querySelector('#hibiq-menu .mn-card[data-state="active"]').scrollTo(0, 0)); await p.waitForTimeout(500)
  ok((await chips.first().getAttribute('aria-pressed')) === 'true', `${name}: scrolling to the top lights the first chip`)
}
// a glass button mid-fill, on hover
const reset = p.locator('.mn-tool').first()
const bx = await reset.boundingBox(); await p.mouse.move(bx.x + 8, bx.y + bx.height / 2); await p.waitForTimeout(140)
await p.screenshot({ path: `${OUT}/tool-hover.png`, clip: { x: bx.x - 300, y: bx.y - 20, width: 520, height: 90 } })
await reset.click(); await p.waitForTimeout(90); await p.screenshot({ path: `${OUT}/tool-fill-mid.png`, clip: { x: bx.x - 300, y: bx.y - 20, width: 520, height: 90 } })
await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/tool-on.png` })
// now playing: back to the player
const now = p.getByRole('button', { name: /Back to the player/ })
await now.hover(); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/now-hover.png`, clip: { x: 0, y: 0, width: 420, height: 120 } })
await now.click(); await p.waitForTimeout(1200)
ok(!(await p.locator('#hibiq-menu.open').count()), 'now playing closes the menu')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
