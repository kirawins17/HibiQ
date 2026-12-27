// Round 3 shell-features: dropzone vs dock; Atmosphere row note in the menu list (no tile, then tile)
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 200)); await app.close(); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.evaluate(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 5 })))
await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v))
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
const end = Date.now() + 20000
while (Date.now() < end && !(await w.evaluate(() => document.body.dataset.ytOn === '1'))) await sleep(200)
await sleep(2500)
const box = (sel) => w.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }), sel)
for (const [W, H] of [[1280, 800], [900, 600]]) {
  await w.setViewportSize({ width: W, height: H }); await sleep(1800)
  await w.mouse.move(W / 2, 40); await sleep(500)
  await w.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.mp3', { type: 'audio/mpeg' })); window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })) }); await sleep(900)
  log(`dropzone ${W}x${H}`, { zone: await box('.dropzone'), label: await box('.dropzone p'), dock: await box('[class*=dock]'), win: [W, H] })
  await w.screenshot({ path: `${OUT}drop-${W}x${H}.png` })
  await w.evaluate(() => window.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }))); await sleep(500)
}
await w.setViewportSize({ width: 1280, height: 800 }); await sleep(1500)
await w.keyboard.press('p'); await sleep(1200)
log('menu rows', await w.evaluate(() => [...document.querySelectorAll('#hibiq-menu [role=tab]')].map((t) => { const r = t.getBoundingClientRect(); const kids = [...t.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => { const q = e.getBoundingClientRect(); return `${e.textContent.trim().slice(0, 14)}[${Math.round(q.x)},${Math.round(q.width)}${e.scrollWidth > e.clientWidth + 1 ? ' CLIP' : ''}]` }); return { r: [Math.round(r.x), Math.round(r.width)], kids } })))
await app.close()
