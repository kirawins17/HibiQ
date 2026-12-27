// Screenshots of the Re-check button states (harness page; the real mount is the player bar).
import { chromium } from 'playwright'
const PORT = process.env.PORT || 5181
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 420, height: 260 }, deviceScaleFactor: 2 })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://127.0.0.1:${PORT}/tests/fixtures/recheck.html`)
const btn = p.locator('.recheck').first()
await btn.waitFor()
await btn.hover()
await p.waitForTimeout(300)
await p.screenshot({ path: 'reference/recheck-hover.png' })
console.log('label', await btn.getAttribute('aria-label'))
// nothing is really playing here, so the lookup goes to the network for a made-up desktop track;
// catch the busy state, then the end state
await btn.click()
await p.waitForTimeout(150)
console.log('busy class', await btn.getAttribute('class'))
await p.screenshot({ path: 'reference/recheck-busy.png' })
await p.waitForFunction(() => !document.querySelector('.recheck.is-busy'), null, { timeout: 30000 })
console.log('end class', await btn.getAttribute('class'), 'status', await p.locator('[role=status]').first().textContent())
await p.screenshot({ path: 'reference/recheck-done.png' })
console.log('errors', errs)
await b.close()
