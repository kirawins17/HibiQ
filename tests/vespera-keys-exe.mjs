// The real app: keys pressed while Vespera is still loading must not leave it deaf, nor stop Esc from leaving.
// Throwaway data with the style packs already in it, muted.   node tests/vespera-keys-exe.mjs [exe]
import { demo } from './_demo.mjs'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-key-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', { dataDir })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []; w.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await w.evaluate(() => localStorage.setItem('vespera.gfx', 'low'))
await demo(w).click(); await sleep(2500)
for (const early of [false, true]) {
  await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(1500)
  await w.locator('.ipod-menu').click(); const t = Date.now()
  await w.waitForFunction(() => document.querySelector('.world iframe'), null, { timeout: 30000 })
  if (early) for (let i = 0; i < 24; i++) { await w.keyboard.press('a'); await sleep(250) }
  await w.waitForFunction(() => { const c = document.querySelector('.world iframe')?.contentWindow; return c?.vespera?.on && c.document.querySelector('#start').classList.contains('off') }, null, { timeout: 90000 }); const took = ((Date.now() - t) / 1000).toFixed(1); await sleep(1500)
  const look = () => w.evaluate(() => { const l = document.querySelector('.world iframe').contentWindow.vespera.look(); return [l.x, l.z] })
  const a = await look(); await w.keyboard.down('w'); await sleep(900); await w.keyboard.up('w'); const c = await look(), far = Math.hypot(a[0] - c[0], a[1] - c[1])
  ok(far > 1, `${early ? 'keys tapped while it loads' : 'left alone while it loads'}: ready in ${took} s, W walks ${far.toFixed(2)}`)
  await w.keyboard.press('Escape'); await sleep(400); await w.keyboard.press('Escape')
  ok(await w.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 8000 }).then(() => true, () => false), 'and Esc twice leaves'); await sleep(1200)
}
ok(!errs.length, `no errors ${errs.join(' | ')}`)
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
