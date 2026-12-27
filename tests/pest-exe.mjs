// Pest control in the real app, built with VITE_PEST_URL of a test project. Two runs on one data folder:
//   node tests/pest-exe.mjs <exe> <data folder> send      sends a bug with the log
//   (set that report to 'fixed' in the test project)
//   node tests/pest-exe.mjs <exe> <data folder> badge     the badge is there right after the start
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, dataDir, step] = process.argv.slice(2); let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir }), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
if (step === 'send') {
  await demo(w).click(); await sleep(2500); await w.mouse.move(600, 400); await w.mouse.move(640, 410, { steps: 3 }); await sleep(400); await w.click('#menu-btn'); await sleep(1400); await w.getByRole('button', { name: /pest control/i }).or(w.getByRole('tab', { name: /pest control/i })).first().click(); await sleep(1200)
  const F = w.locator('.pest'); await F.locator('summary').click(); await sleep(800); const log = await F.locator('pre').innerText(); ok(/create_main built/.test(log) && log.split('\n').length <= 50 && !/users[\\/](?!~)/i.test(log), `the log is shown as it will be sent, at most 50 lines, no user names (${log.split('\n').length} lines)`)
  await F.locator('.pest-field input').first().fill('Test: from the real app'); await F.locator('textarea').first().fill('Sent by tests/pest-exe.mjs'); await F.getByRole('button', { name: 'Send it' }).click(); await F.locator('.pest-stamp').waitFor({ timeout: 30000 }); ok(true, 'the real app sends it'); await F.locator('.pest-mine li').first().waitFor({ timeout: 15000 })
  await w.evaluate(() => { const m = JSON.parse(localStorage.getItem('hibiq.pest.mine')); m.at = 0; localStorage.setItem('hibiq.pest.mine', JSON.stringify(m)) }); await sleep(2500)
} else { await sleep(5000); ok(await w.evaluate(() => /pest-control/.test(localStorage.getItem('hibiq.achievements') ?? '')), 'fixed: the badge is there right after the start, the menu never opened') }
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
