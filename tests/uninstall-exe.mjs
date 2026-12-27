// Uninstall in the real exe, on a throwaway data folder, with a stand-in uninstaller that only writes down
// how it was called. The real one is never run here.   node tests/uninstall-exe.mjs <exe>
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const exe = process.argv[2]
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(200)) if (await f()) return true; return false }
async function run(name, { standIn = true } = {}) {
  const data = mkdtempSync(join(tmpdir(), 'hibiq-un-')), said = join(data, '..', `${data.split(/[\\/]/).pop()}.txt`), fake = `${data}.cmd`
  writeFileSync(fake, `@echo off\r\n>"${said}" echo %* in %CD%\r\n`)
  mkdirSync(join(data, 'packs')); writeFileSync(join(data, 'packs', 'x.bin'), 'x')
  const app = await launch(exe, { dataDir: data, env: standIn ? { HIBIQ_TEST_UNINSTALLER: fake } : {} })
  const w = await app.page(isMain)
  await w.evaluate(() => { localStorage.setItem('hibiq.menuTab', '"app"'); localStorage.setItem('hibiq.likes', '[]'); location.reload() }); await sleep(1500)
  await demo(w).click(); await sleep(2500)
  await w.keyboard.press('p'); await sleep(1500)
  const box = w.locator('.un-box .un-red')
  if (!standIn) { ok(await box.count() === 0, `${name}: no uninstaller, no button`); await app.close(); return }
  ok(await box.count() === 1, `${name}: the button is there`)
  ok(await w.evaluate(() => window.hibiq.uninstall('go')) === false && !existsSync(said), `${name}: nothing goes without a yes first`)
  await box.evaluate((e) => e.click())
  await w.locator('.un .un-red').click()
  await w.waitForSelector('.un-work[data-done]'); ok(!existsSync(join(data, 'packs')), `${name}: the downloaded styles are gone`); ok(await w.evaluate(() => !localStorage.getItem('hibiq.achievements') && !localStorage.getItem('hibiq.likes')), `${name}: the saved profile is empty`); ok(!existsSync(said), `${name}: the program waits for Close`); await sleep(1500); await w.locator('.un-close').click().catch(() => {})
  ok(await until(() => existsSync(said)), `${name}: the uninstaller was started`)
  await sleep(300); const line = existsSync(said) ? readFileSync(said, 'utf8').trim() : ''
  ok(/^\/S \/DELETEAPPDATA in /i.test(line) && !line.includes(exe.replace(/[\\/][^\\/]*$/, '')), `${name}: silent, with the data, from outside the program folder (${line})`)
  await app.close().catch(() => {})
}
await run('to the end')
await run('no uninstaller', { standIn: false })
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
