// Screenshots: the connect screen wordmark, the five on the top bar in the Circle and Retro looks, the hamster picker.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(BASE)
await p.waitForTimeout(800)
await p.screenshot({ path: 'reference/dock/connect.png' })
await demo(p).click()
await p.waitForTimeout(1500)
for (const look of ['circle', 'retro']) {
  await p.evaluate((l) => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: l, autoHide: false }, version: 5 })) }, look)
  await p.reload(); await demo(p).click({ timeout: 3000 }).catch(() => {})
  await p.waitForTimeout(2000); await p.mouse.move(683, 300)
  console.log(look, 'top nav', await p.locator('.dock-nav').count(), 'transport', await p.locator('.transport').count())
  await p.screenshot({ path: `reference/dock/${look}-1366.png` })
}
await p.getByRole('button', { name: 'Listen' }).click()
await p.waitForTimeout(900)
await p.getByRole('button', { name: 'Change hamster' }).click()
await p.waitForTimeout(500)
await p.getByRole('button', { name: 'Change hamster' }).or(p.getByRole('button', { name: 'Done' })).first().scrollIntoViewIfNeeded()
await p.locator('.av-grid').scrollIntoViewIfNeeded()
await p.screenshot({ path: 'reference/dock/hamster-picker.png' })
console.log('errors', errs)
await b.close()
