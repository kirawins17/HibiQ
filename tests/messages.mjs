// Messages: double-click a bubble for a tapback, send your own message under your name.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.room-name', 'Robin'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'reel' }, version: 5 })) } })
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}`)
await demo(p).click()
await p.waitForTimeout(9000)
await p.keyboard.press('Space') // pause so the bubbles hold still
await p.locator('.imsg-bubble').first().dblclick()
ok(await p.locator('.imsg-picker').isVisible(), 'double-click opens the tapback picker')
await p.getByRole('menuitem', { name: 'React ❤️' }).click()
ok((await p.locator('.imsg-tapback').first().textContent()) === '❤️', 'tapback shows on the bubble')
await p.getByRole('textbox', { name: 'Send a message' }).fill('this part though')
await p.getByRole('button', { name: 'Send' }).click()
await p.waitForTimeout(600)
ok((await p.locator('.imsg-bubble.mine').textContent()).includes('this part though'), 'your message is sent')
ok((await p.locator('.imsg-from').last().textContent()) === 'Robin', 'under your name')
await p.screenshot({ path: 'reference/messages-interact.png' })
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors')
await b.close()
process.exit(fails ? 1 : 0)
