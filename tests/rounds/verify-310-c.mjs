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
// 5 loyal
const toasts = () => w.evaluate(() => [...document.querySelectorAll('[role=status],[class*=toast]')].map((e) => e.innerText.trim()).filter((t) => /loyal/i.test(t)))
await w.evaluate(() => window.__hibiqLoyalBridge(true))
const log = []
for (let i = 0; i < 14; i++) { await sleep(1000); log.push(`${i + 1}s:${(await toasts()).length}`); if (i === 3) await w.screenshot({ path: join(OUT, 'loyal-toast.png') }) }
console.log('loyal timeline', log.join(' '), JSON.stringify(await toasts()))
await w.evaluate(() => window.__hibiqLoyalBridge(false))
// 6 ascii
for (const [sw, sh] of [[1280, 800], [1920, 1080], [900, 600], [600, 900]]) {
  const got = await setSize(sw, sh)
  await w.evaluate(() => window.__hibiqSetStyle('ascii')); await sleep(3500)
  await w.mouse.move(8, sh / 2); await w.mouse.move(14, sh / 2 + 6); await sleep(400)
  await w.screenshot({ path: join(OUT, `ascii-${sw}x${sh}.png`) })
  const a = await w.evaluate(layoutAudit, {}).catch((e) => ({ error: String(e).slice(0, 100), issues: [] }))
  const fps = await w.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(n / 3) }; requestAnimationFrame(f) }))
  const m = await w.evaluate(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }; const c = document.querySelector('.style-wrap canvas, .ascii canvas'); return { canvas: c ? [c.getBoundingClientRect().left, c.getBoundingClientRect().top, c.getBoundingClientRect().right, c.getBoundingClientRect().bottom].map(Math.round) : null, transport: R('.transport'), nav: R('.dock-nav') } })
  console.log('ascii', sw, sh, 'got', got, 'fps', fps.toFixed(1), 'issues', JSON.stringify((a.issues ?? []).map((i) => i.kind ?? i.type ?? i).slice(0, 6)), JSON.stringify(m))
}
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
const samples = []
for (let i = 0; i < 40; i++) {
  samples.push(await w.evaluate(() => { const R = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)] }; const sc = document.querySelector('.ide-scroll'); return { tf: sc ? getComputedStyle(sc).transform : null, crumbs: R('.ide-crumbs'), status: R('.ide-status') } }))
  if (i === 6 || i === 20) await w.screenshot({ path: join(OUT, `code-zoom-on-${i}.png`) })
  await sleep(500)
}
const tfs = [...new Set(samples.map((s) => s.tf))]
console.log('code transforms distinct', tfs.length, JSON.stringify(tfs.slice(0, 6)))
console.log('crumbs stable', new Set(samples.map((s) => JSON.stringify(s.crumbs))).size === 1, 'status stable', new Set(samples.map((s) => JSON.stringify(s.status))).size === 1, JSON.stringify(samples[0].crumbs), JSON.stringify(samples[0].status))
// largest jump in tf translate
const num = (t) => { const m = /matrix\(([^)]+)\)/.exec(t ?? ''); if (!m) return null; const p = m[1].split(',').map(Number); return { s: p[0], x: p[4], y: p[5] } }
let jmp = 0; for (let i = 1; i < samples.length; i++) { const a = num(samples[i - 1].tf), b = num(samples[i].tf); if (a && b) jmp = Math.max(jmp, Math.abs(a.y - b.y), Math.abs(a.x - b.x)) }
console.log('max step per 500ms px', jmp.toFixed(1), 'scales', JSON.stringify([...new Set(samples.map((s) => num(s.tf)?.s?.toFixed(2)))]))
console.log('errors', JSON.stringify(errs))
await app.close()
