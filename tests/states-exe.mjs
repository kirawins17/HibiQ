// CPU and memory of the whole HibiQ process tree in the states it spends the day in.
//   node tests/states-exe.mjs [exe] [--secs 8]
import { demo } from './_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { treeStats, winSetRect } from './tauri-win32.mjs'
const argv = process.argv.slice(2)
const exe = argv[0]?.endsWith('.exe') ? argv[0] : 'src-tauri/target/release/hibiq.exe'
const SECS = Number(argv.includes('--secs') ? argv[argv.indexOf('--secs') + 1] : 8)
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-st-')) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
await sleep(5000)
const out = {}
const note = async (label) => {
  await sleep(2500)
  const a = treeStats(app.child.pid); await sleep(SECS * 1000); const b = treeStats(app.child.pid)
  const r = { cpu: +(((b.cpuSec - a.cpuSec) / SECS) * 100).toFixed(1), mb: b.mb, vis: await Promise.race([w.evaluate(() => document.visibilityState + (document.hasFocus() ? ' focused' : ' unfocused')), sleep(1500).then(() => '?')]).catch(() => 'gone') }
  out[label] = r; console.log(label.padEnd(28), `${String(r.cpu).padStart(6)} % core  ${String(r.mb).padStart(5)} MB  page ${r.vis}`)
}
const ctl = (action) => w.evaluate((a) => window.__TAURI__.core.invoke('win_ctl', { action: a }), action)
const restore = () => winSetRect(app.child.pid, 'HibiQ', 80, 60, 1296, 839)
await note('start page')
await ctl('minimize'); await note('start page, minimized'); restore(); await sleep(1500)
await demo(w).click(); await sleep(6000)
await note('playing')
await ctl('minimize'); await note('playing, minimized'); restore(); await sleep(1500)
await note('playing again')
// another window focused caps frames at 30, as low power does: measured through the low power setting
await w.evaluate(() => { const k = 'hibiq.settings', v = JSON.parse(localStorage.getItem(k) ?? '{"state":{}}'); v.state.lowPower = 'on'; localStorage.setItem(k, JSON.stringify(v)) })
await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(3000)
await demo(w).click(); await sleep(6000)
await note('playing at 30 fps (unfocused)')
ctl('close').catch(() => {}); await note('playing, closed to tray')
console.log(JSON.stringify(out))
await app.close(); process.exit(0)
