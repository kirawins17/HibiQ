// ascii CPU: demo song (no YouTube), visible vs hidden window; baseline style 'classic'-like for comparison
import { demo } from '../_demo.mjs'
import { execFileSync } from 'node:child_process'
import { start, sleep, join, mkdtempSync, rmSync, tmpdir } from './final-310-lib.mjs'
import { treeStats } from './win32.mjs'
const show = (pid, c) => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-File', 'tests/rounds/final-310-show.ps1', String(pid), String(c)], { encoding: 'utf8' }).trim()
const dd = mkdtempSync(join(tmpdir(), 'hibiq-f310e-'))
const S = await start(dd)
try {
  const { w, setSize, app } = S; const pid = app.child.pid
  await setSize(1280, 800)
  await demo(w).click(); await sleep(4000)
  const cpu = async () => { const a = treeStats(pid), ta = Date.now(); await sleep(8000); const b = treeStats(pid); return (((b.cpuSec - a.cpuSec) / ((Date.now() - ta) / 1000)) * 100).toFixed(1) }
  const raf = () => w.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r(n / 2) }; requestAnimationFrame(f) }))
  for (const st of ['ascii', 'karaoke']) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), st); await sleep(3000)
    const v = await cpu()
    await w.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) }); await sleep(2500)
    const hid = await w.evaluate(() => document.hidden); const h = await cpu()
    await w.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) }); await sleep(2000)
    console.log(st, 'CPU% visible', v, '| simulated hidden (document.hidden + visibilitychange; WebView2 does not flip it on SW_HIDE or minimise here) document.hidden', hid, 'CPU%', h, '| rAF after restore', (await raf()).toFixed(1), 'hidden now', await w.evaluate(() => document.hidden))
  }
} finally { await S.close(); try { rmSync(dd, { recursive: true, force: true }) } catch {} }
