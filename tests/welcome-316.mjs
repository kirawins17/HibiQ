// 3.16 part 10: the first-run welcome. A fresh profile sees it (name, pet, background, send-off) and the
// choices are saved; a returning profile (saved settings) never does.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/welcome'; mkdirSync(OUT, { recursive: true })
const URL = `http://127.0.0.1:${process.env.PORT ?? 5341}`
const b = await chromium.launch({ args: ['--mute-audio'] })
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
for (const [w, h] of [[1440, 900], [700, 820]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.force-welcome', '1'))
  await p.goto(URL); await p.waitForTimeout(2500)
  const dlg = p.getByRole('dialog', { name: 'What should we call you?' })
  ok(await dlg.count() === 1, `${w}: fresh profile sees the welcome`)
  ok(await p.evaluate(() => document.activeElement?.id === 'welcome-name'), `${w}: name field has focus`)
  await p.keyboard.type('Sam'); await p.screenshot({ path: `${OUT}/${w}-1.png` })
  await p.keyboard.press('Enter'); await p.waitForTimeout(700)
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500)
  await p.screenshot({ path: `${OUT}/${w}-2.png` })
  await p.getByRole('button', { name: /^Go with/ }).click(); await p.waitForTimeout(700)
  await p.getByRole('radio', { name: /Night sky/ }).click(); await p.waitForTimeout(600)
  await p.screenshot({ path: `${OUT}/${w}-3.png` })
  await p.getByRole('button', { name: 'Start listening' }).click(); await p.waitForTimeout(500)
  await p.screenshot({ path: `${OUT}/${w}-4-leaving.png` }); await p.waitForTimeout(1200)
  ok(!(await p.locator('.welcome').count()), `${w}: gone after Start listening`)
  const saved = await p.evaluate(() => [localStorage.getItem('hibiq.room-name'), JSON.parse(localStorage.getItem('hibiq.avatar') ?? '{}').backdrop])
  ok(saved[0] === 'Sam' && saved[1] === 'night', `${w}: saved name and background (${saved})`)
  const sx = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  ok(sx, `${w}: nothing scrolls sideways`)
  await p.reload(); await p.waitForTimeout(2500)
  ok(!(await p.locator('.welcome').count()), `${w}: not shown again after reload`)
  ok(!errs.length, `${w}: no page errors ${errs.join(' | ')}`)
  await p.context().close()
}
// a returning listener (saved settings already there, as after an update) never sees it
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { localStorage.setItem('hibiq.force-welcome', '1'); if (!sessionStorage.getItem('x')) { localStorage.setItem('hibiq.settings', '{"state":{},"version":0}'); sessionStorage.setItem('x', '1') } })
await p.goto(URL); await p.waitForTimeout(2500)
ok(!(await p.locator('.welcome').count()), 'returning listener: no welcome')
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
