// Drive & Listen: switch Day -> Night (night city list and footage), turn the engine sound on/off.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'drive' }, version: 5 })) } })
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.waitForTimeout(2500)
await p.mouse.move(400, 300)
await p.getByRole('button', { name: /Night drives/ }).click()
await p.waitForTimeout(500)
const city = await p.locator('.dc-city b').textContent()
ok(['Tokyo', 'Seoul', 'Hong Kong', 'New York City', 'Dubai', 'Las Vegas'].includes(city), `night mode picks a night city (${city})`)
await p.waitForSelector('.drive.rolling', { timeout: 20000 }).catch(() => {})
ok((await p.locator('.drive.rolling').count()) > 0, 'night footage plays')
await p.mouse.move(400, 300)
await p.locator('.dc-city').click()
ok((await p.locator('.dp-list li').count()) === 6, 'the picker lists the 6 night cities')
await p.keyboard.press('Escape')
await p.getByRole('button', { name: /^Engine$/ }).click()
await p.waitForTimeout(1500)
ok((await p.getByRole('button', { name: /Engine on/ }).count()) === 1, 'engine sound switches on')
await p.screenshot({ path: 'reference/drive-night.png' })
await p.getByRole('button', { name: /Engine on/ }).click()
ok((await p.getByRole('button', { name: /^Engine$/ }).count()) === 1, 'and off again')
ok(JSON.parse(await p.evaluate(() => localStorage.getItem('hibiq.drive'))).night === true, 'night mode remembered')
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors')
await b.close()
process.exit(fails ? 1 : 0)
