// 3.16 part 9: Get styles. A stand-in shelf (window.hibiq.packs) offers three styles; one downloads in the
// background, the restart banner comes, the style stays out of the picker, and after the reload it is
// there with Newly added, which goes once it is picked.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/store'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
// the app's own pack store (the module URL it was loaded with): three styles not on this PC, or on it after the "restart"
const seed = (have) => p.evaluate(async (have) => {
  const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/state/packs.ts'))
  const { usePacks } = await import(u)
  const all = Object.fromEntries(['neon', 'aurora', 'vinyl'].map((id) => [id, { size: 4e6, left: have.includes(id) ? 0 : 4e6, want: false, have: have.includes(id) }]))
  usePacks.setState({ all })
  // the shell's part: a download that takes half a second
  window.hibiq = { packs: { all, get: async (_, cb) => { for (let i = 1; i <= 5; i++) { await new Promise((r) => setTimeout(r, 100)); cb(i * 8e5) } }, drop: async () => {}, on: () => () => {} } }
}, have)
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2500)
await seed([])
// the menu opens again on the tab it was closed on, and a second press on Get styles goes back
const store = async () => { const g = p.getByRole('button', { name: /^Get styles/ }); if (await g.getAttribute('aria-pressed') !== 'true') await g.click() }
const picker = async () => { const g = p.getByRole('button', { name: /^Get styles/ }); if (await g.getAttribute('aria-pressed') === 'true') await g.click() }
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
await store(); await p.waitForTimeout(900)
ok(await p.locator('.st-item').count() === 3, `three styles to get (${await p.locator('.st-item').count()})`)
await p.screenshot({ path: `${OUT}/list.png` })
await p.getByRole('button', { name: /Download Neon/ }).click(); await p.waitForTimeout(500)
await p.keyboard.press('Escape'); await p.waitForTimeout(1800) // menu shut: it carries on
await p.keyboard.press('Escape'); await p.waitForTimeout(1200)
await store(); await p.waitForTimeout(700)
ok(await p.locator('.st-restart').count() === 1, 'restart banner after the download, menu closed meanwhile')
const left = await p.locator('.st-item b').allInnerTexts()
ok(left.length === 2 && !left.includes('Neon'), `Neon has left the list (${left.join(', ')})`)
ok(/^Neon is ready\. Restart HibiQ to add it to your styles\.$/.test((await p.locator('.st-restart p').innerText()).trim()), 'the banner names it')
await p.screenshot({ path: `${OUT}/ready.png` })
// the rest too, then only the banner is left
for (const n of [2, 3]) {
  await p.getByRole('button', { name: /^Download / }).first().click(); await p.waitForTimeout(700)
  console.log('     banner:', await p.locator('.st-restart p').innerText())
  if (n === 2) await p.screenshot({ path: `${OUT}/ready-two.png` })
}
ok(await p.locator('.st-item').count() === 0 && /nothing is left to download/.test(await p.locator('.st').innerText()), 'all here: only the banner and a line that says so')
await p.screenshot({ path: `${OUT}/ready-all.png` })
await picker(); await p.waitForTimeout(700)
ok(!(await p.locator('.sp-pick[aria-label^="Neon."]').count()), 'Neon is not in the picker before the restart')
await p.keyboard.press('Escape'); await p.waitForTimeout(1200); await p.keyboard.press('Escape'); await p.waitForTimeout(1300)
await store(); await p.waitForTimeout(600)
await p.getByRole('button', { name: 'Restart HibiQ' }).click(); await p.waitForTimeout(2500)
await demo(p).click().catch(() => {}); await p.waitForTimeout(2000)
await seed(['neon'])
await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
await picker(); await p.waitForTimeout(700)
const neon = p.locator('.sp-card', { has: p.locator('.sp-pick[aria-label^="Neon."]') }).first()
ok(await neon.locator('.sp-new').count() === 1, 'after restart: Neon is there, Newly added')
await neon.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/new.png` })
await neon.locator('.sp-pick').click(); await p.waitForTimeout(600)
ok(!(await neon.locator('.sp-new').count()), 'the badge goes once Neon is picked')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
