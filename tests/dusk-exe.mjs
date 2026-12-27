// F-67 Sim in the real app, under its real security rules. Throwaway data, muted.   node tests/dusk-exe.mjs [exe]
import { demo } from './_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-dusk-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []; w.on('pageerror', (e) => errs.push(String(e))); w.on('console', (m) => /Content Security|dusk/i.test(m.text() + m.location().url) && m.type() === 'error' && errs.push(m.text().slice(0, 200)))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await demo(w).click(); await sleep(3000)
await w.keyboard.press('g')
const t = Date.now()
await w.waitForFunction(() => document.querySelector('.game-frame')?.contentWindow?.dusk?.ready, null, { timeout: 60000 }).catch(() => {})
const see = () => w.evaluate(() => { const d = document.querySelector('.game-frame')?.contentWindow; return d && { ready: d.dusk?.ready, fonts: [...d.document.fonts].filter((f) => f.status === 'loaded').length, bg: d.getComputedStyle(d.document.body).backgroundColor, world: d.document.querySelector('#world').style.width } })
await sleep(1000); const s = await see()
ok(s?.ready && s.fonts === 2 && s.bg === 'rgb(42, 40, 80)' && s.world, `the world is made in ${((Date.now() - t - 1000) / 1000).toFixed(1)} s, with its own type and colours ${JSON.stringify(s)}`)
const fps = await w.evaluate(() => new Promise((r) => { const d = document.querySelector('.game-frame').contentWindow; let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 3000 ? d.requestAnimationFrame(f) : r(n / 3) }; f() }))
ok(fps > 50, `${fps.toFixed(0)} frames a second`)
await w.screenshot({ path: join(tmpdir(), 'dusk-exe.png') })
await w.keyboard.press('Escape'); await sleep(1300)
ok(await w.evaluate(() => document.querySelector('.game-layer').inert) && !await w.locator('.game-frame').isVisible(), 'Esc puts it away')
await w.keyboard.press('g'); await sleep(1300)
ok(await w.locator('.game-frame').isVisible(), 'G brings it back')
ok(!errs.length, `no errors, nothing blocked ${[...new Set(errs)].join(' | ')}`)
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
