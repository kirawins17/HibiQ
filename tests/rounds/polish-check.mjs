// 3.10 polish check: menu header, achievements, egg card @600x420; ascii; code zoom
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from './win32.mjs'
const OUT = 'reference/3.10-verify/polish'
const dd = mkdtempSync(join(tmpdir(), 'hibiq-polish-'))
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: dd, env: { HIBIQ_TEST_HOOKS: '1' } })
try {
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load'); await sleep(3000)
const DPR = await w.evaluate(() => devicePixelRatio)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR)); let got
  for (let i = 0; i < 3; i++) { await sleep(700); got = await w.evaluate(() => [innerWidth, innerHeight]); if (got[0] === width && got[1] === height) break
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR)) }
  console.log('size', width, height, 'got', got)
}
const rect = (s) => w.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) }, s)
const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
await setSize(1280, 800)
await w.evaluate((a) => window.__hibiqSearch.playNow(a), yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000)); await sleep(8000)
// 1 @600x420
await setSize(600, 420); await sleep(800)
console.log('tile', JSON.stringify(await rect('.yt-win')))
await w.mouse.move(8, 210); await w.mouse.move(14, 216); await w.keyboard.press('p'); await sleep(1000)
await w.screenshot({ path: join(OUT, 'menu-header-600x420.png') })
console.log('head', JSON.stringify(await w.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { r: [b.left, b.top, b.right, b.bottom].map(Math.round), disp: cs.display } }; return { head: r('.mn-head'), now: r('.mn-now'), close: r('.mn-close'), tile: r('.yt-win') } })))
await w.locator('#hibiq-menu .mn-tool[title="Achievements"]').click(); await sleep(900)
await w.screenshot({ path: join(OUT, 'achievements-600x420.png') })
console.log('ach', JSON.stringify(await w.evaluate(() => [...document.querySelectorAll('#hibiq-menu *')].filter((e) => e.children.length === 0 && /earned/i.test(e.textContent)).map((e) => ({ t: e.textContent, sw: e.scrollWidth, cw: e.clientWidth, r: (() => { const b = e.getBoundingClientRect(); return [b.left, b.right].map(Math.round) })(), pr: (() => { const b = e.closest('[role=tabpanel],#hibiq-menu').getBoundingClientRect(); return [b.left, b.right].map(Math.round) })() })))))
await w.keyboard.press('Escape'); await sleep(900)
await w.evaluate(() => window.__hibiqEgg('tokyo-drift')); await sleep(4500)
await w.screenshot({ path: join(OUT, 'egg-tokyo-drift-600x420.png') })
console.log('egg', JSON.stringify(await w.evaluate(() => { const e = document.querySelector('.egg-note'); const b = e?.getBoundingClientRect(); return { text: e?.innerText, r: b && [b.left, b.top, b.right, b.bottom].map(Math.round), tile: (() => { const t = document.querySelector('.yt-win')?.getBoundingClientRect(); return t && [t.left, t.top, t.right, t.bottom].map(Math.round) })() } })))
await sleep(500)
// 2 ascii
await w.evaluate(() => window.__hibiqSetStyle('ascii')); 
for (const [sw, sh] of [[900, 600], [600, 900]]) { await setSize(sw, sh); await sleep(2500); await w.screenshot({ path: join(OUT, `ascii-${sw}x${sh}.png`) }) }
// 3 code zoom
await setSize(900, 600)
await w.evaluate(() => window.__hibiqSetStyle('code')); await sleep(3000)
await w.mouse.move(8, 300); await w.mouse.move(14, 306); await w.keyboard.press('p'); await sleep(900)
await w.getByRole('tab', { name: 'Words', exact: true }).click(); await sleep(700)
const sw = w.getByRole('switch', { name: /Zoom and follow/i })
if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click()
console.log('zoom', await sw.getAttribute('aria-checked'))
await w.keyboard.press('Escape'); await sleep(900)
for (let i = 0; i < 5; i++) {
  await sleep(4000)
  await w.screenshot({ path: join(OUT, `code-zoom-900x600-${i}.png`) })
  const s = await w.evaluate(() => {
    const pane = document.querySelector('.ide-code').getBoundingClientRect()
    const rows = [...document.querySelectorAll('.code-row')].map((e) => { const b = e.getBoundingClientRect(); const t = e.querySelector('*')?.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), b: Math.round(b.bottom), txt: e.innerText.slice(0, 20) } }).filter((r) => r.b > pane.top && r.t < pane.bottom)
    const sc = document.querySelector('.ide-scroll'); 
    return { pane: [pane.left, pane.top, pane.right, pane.bottom].map(Math.round), tf: getComputedStyle(sc).transform, first: rows[0], n: rows.length, cur: (() => { const c = document.querySelector('.code-row.cur')?.getBoundingClientRect(); return c && [c.left, c.top, c.right, c.bottom].map(Math.round) })() }
  })
  console.log('code', i, JSON.stringify(s))
  // a row whose start sits left of the pane means line numbers or line starts are cropped
  if (s.first && s.first.l < s.pane[0] - 1) { console.log('FAIL code zoom crops the line start'); process.exitCode = 1 }
}
} finally { await app.close(); await sleep(1500); try { rmSync(dd, { recursive: true, force: true }) } catch (e) { console.log('rm fail', e.message) } }
