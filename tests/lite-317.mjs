// 3.16 lighter: the frame rate drops to 30 while another window has focus and comes back on return;
// the slow loops draw on shared frames; the menu still opens. Dev server, muted, bridge blocked.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
let fails = 0
const ok = (c, m) => { console.log(c ? 'PASS' : 'FAIL', m); if (!c) fails++ }
await p.addInitScript(() => {
  let focus = true
  Document.prototype.hasFocus = function () { return focus }
  window.__setFocus = (v) => { focus = v; window.dispatchEvent(new Event(v ? 'focus' : 'blur')) }
})
await p.goto('http://127.0.0.1:5341'); await p.waitForTimeout(3000)
await demo(p).click(); await p.waitForTimeout(3000)
const cap = () => p.evaluate(async () => (await import('/src/core/frames.ts')).frameCap())
const before = await cap()
await p.evaluate(() => window.__setFocus(false)); await p.waitForTimeout(300)
const away = await cap()
await p.evaluate(() => window.__setFocus(true)); await p.waitForTimeout(300)
const back = await cap()
ok(before === 60 && away === 30 && back === 60, `frame cap: focused ${before}, another window focused ${away}, back ${back}`)
const due = await p.evaluate(async () => { const { frameDue } = await import('/src/core/loops.ts'); return [frameDue(16.7, 0, 30), frameDue(33.4, 0, 30), frameDue(50, 34, 30), frameDue(66.7, 50, 30)] })
ok(JSON.stringify(due) === '[false,true,false,true]', `slow loops share frames: ${due}`)
await p.keyboard.press('Escape'); await p.waitForTimeout(1500); await p.getByRole('tab').nth(2).click(); await p.waitForTimeout(900)
ok(await p.locator('.mn-card:not([hidden])').first().isVisible(), 'the menu opens')
await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0)
