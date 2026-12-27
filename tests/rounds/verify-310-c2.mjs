// 3.10 verify items 5 (loyal), 6 (ascii), 7 (code zoom)
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
import { layoutAudit } from './layout-audit.mjs'
const OUT = 'reference/3.10-verify'
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-v310c-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []
w.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)) })
w.on('pageerror', (e) => errs.push('pageerror ' + String(e?.message ?? e).slice(0, 160)))
await w.waitForLoadState('load'); await sleep(3000)
const DPR = await w.evaluate(() => devicePixelRatio)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR)); let got
  for (let i = 0; i < 3; i++) { await sleep(700); got = await w.evaluate(() => [innerWidth, innerHeight]); if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR)) }
  return got
}
await setSize(1280, 800)
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
await w.evaluate((a) => window.__hibiqSearch.playNow(a), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)); await sleep(8000)
// 7 code zoom
await setSize(1280, 800)
await w.evaluate(() => window.__hibiqSetStyle('code')); await sleep(3000)
await w.screenshot({ path: join(OUT, 'code-zoom-off.png') })
await w.mouse.move(8, 400); await w.mouse.move(14, 406); await w.keyboard.press('p'); await sleep(900)
await w.getByRole('tab', { name: 'Words', exact: true }).click(); await sleep(700)
const sw = w.getByRole('switch', { name: /Zoom and follow/i })
console.log('zoom switch count', await sw.count())
await w.screenshot({ path: join(OUT, 'code-menu-text.png') })
await sw.click().catch((e) => console.log('click fail', e.message.slice(0, 100))); await sleep(500)
console.log('zoom checked', await sw.getAttribute('aria-checked').catch(() => null))
await w.keyboard.press('Escape'); await sleep(900)
const r = await w.evaluate(() => new Promise((res) => { const out = []; const t0 = performance.now(); const f = () => { const sc = document.querySelector('.ide-scroll'); const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(sc).transform); const p = m ? m[1].split(',').map(Number) : [1,0,0,1,0,0]; out.push([performance.now() - t0, p[0], p[4], p[5]]); if (performance.now() - t0 < 25000) requestAnimationFrame(f); else res(out) }; requestAnimationFrame(f) }))
let dy = 0, dx = 0, ds = 0, tAt = 0; const big = []
for (let i = 1; i < r.length; i++) { const x = Math.abs(r[i][3] - r[i-1][3]); if (x > dy) { dy = x; tAt = r[i][0] } dx = Math.max(dx, Math.abs(r[i][2]-r[i-1][2])); ds = Math.max(ds, Math.abs(r[i][1]-r[i-1][1])); if (x > 40) big.push([Math.round(r[i][0]), Math.round(x)]) }
console.log('frames', r.length, 'max per-frame dy', dy.toFixed(1), 'dx', dx.toFixed(1), 'dscale', ds.toFixed(3), 'frames with dy>40', JSON.stringify(big.slice(0, 10)), 'scale range', Math.min(...r.map((q) => q[1])).toFixed(2), Math.max(...r.map((q) => q[1])).toFixed(2))
await w.screenshot({ path: join(OUT, 'code-zoom-on-end.png') })
console.log('errors', JSON.stringify(errs))
await app.close()
