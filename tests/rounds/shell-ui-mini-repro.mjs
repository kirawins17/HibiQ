import { demo } from '../_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winInfo } from './tauri-win32.mjs'
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-miniR-'))
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir, env: { HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_HOTKEY_MODS: 'CommandOrControl+Alt+Shift' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await demo(w).click({ timeout: 30000 })
await sleep(3000)
const variant = process.argv[2] ?? 'plain'
if (variant === 'prefs') await w.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'medium', opacity: 0.9, snap: true } }))
await w.evaluate(() => window.hibiq.toggleMini(true))
const mini = await app.page((u) => u.endsWith('#mini'))
await mini.waitForLoadState('load'); await sleep(2500)
for (let i=0;i<8;i++){ console.log('mini text', i, (await mini.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim())).slice(0, 60)); await sleep(1500) }
console.log('main before', JSON.stringify(winInfo(app.child.pid, 'HibiQ')), 'exit', app.child.exitCode)
const gone = mini.waitForEvent('close', { timeout: 8000 }).then(() => true, () => mini.isClosed())
void mini.evaluate(() => window.hibiq.expand()).catch(() => {})
console.log('closed', await gone); await sleep(1500)
console.log('main after', JSON.stringify(winInfo(app.child.pid, 'HibiQ')), 'exit', app.child.exitCode)
console.log('pages', app.browser.contexts().flatMap((c) => c.pages().map((p) => p.url())))
await app.close()
