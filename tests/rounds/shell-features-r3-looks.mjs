// Round 3 shell-features: screenshots of the overlays beside the tile (menu 1280x800 br, palette + Cast 600x420, 600x900 Cast top, dropzone, atmosphere note)
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 200)); await app.close(); process.exit(1) })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('pageerror', (e) => errs.push(e.message.slice(0, 150))); w.on('console', (m) => m.type() === 'error' && errs.push('C ' + m.text().slice(0, 150)))
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v))
await w.evaluate(() => { localStorage.setItem('hibiq.yt-corner', 'br'); localStorage.removeItem('hibiq.yt-tile'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 5 })) })
await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
const end = Date.now() + 20000
while (Date.now() < end && !(await w.evaluate(() => document.body.dataset.ytOn === '1'))) await sleep(200)
await sleep(3000)
const box = (sel) => w.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }, sel)
// menu 1280x800 and 900x600
for (const [W, H] of [[1280, 800], [900, 600]]) {
  await w.setViewportSize({ width: W, height: H }); await sleep(1800)
  await w.mouse.move(W / 2, H / 2)
  await w.keyboard.press('p'); await sleep(1200)
  const tabs = await w.locator('#hibiq-menu [role=tab]').count()
  for (const i of [0, tabs - 1]) { await w.locator('#hibiq-menu [role=tab]').nth(i).evaluate((e) => e.click()); await sleep(600); await w.screenshot({ path: `${OUT}looks-menu-${W}x${H}-tab${i}.png` }) }
  await w.getByRole('tab', { name: 'App' }).click(); await sleep(600)
  log(`menu ${W}x${H} app tab`, { menu: await box('#hibiq-menu'), card: await box('.mn-card'), tile: await box('.yt-win') })
  await w.screenshot({ path: `${OUT}looks-menu-${W}x${H}-app.png` })
  // atmosphere note
  log(`atmo note ${W}x${H}`, await w.evaluate(() => { const rows = [...document.querySelectorAll('#hibiq-menu *')].filter((e) => e.children.length === 0 && /weather/i.test(e.textContent ?? '')); return rows.map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, box: [r.x, r.y, r.width, r.height].map(Math.round), clipped: e.scrollWidth > e.clientWidth } }) }))
  await w.keyboard.press('Escape'); await sleep(900)
}
// 600x420 palette and Cast; 600x900 Cast
for (const [W, H] of [[600, 420], [600, 900], [900, 600]]) {
  await w.setViewportSize({ width: W, height: H }); await sleep(1800)
  await w.keyboard.press('Control+k'); await sleep(900)
  log(`palette ${W}x${H}`, { cp: await box('.cp'), input: await box('.cp input'), tile: await box('.yt-win') })
  await w.screenshot({ path: `${OUT}looks-palette-${W}x${H}.png` })
  await w.keyboard.press('Escape'); await sleep(500)
  await w.mouse.move(W / 2, H - 100)
  await w.evaluate(() => document.querySelector('button[aria-label="More controls"]')?.click()); await sleep(700)
  await w.evaluate(() => [...document.querySelectorAll('.fan-item')].find((e) => /Cast/i.test(e.textContent ?? ''))?.click()); await sleep(1200)
  log(`cast ${W}x${H}`, { dlg: await box('.dlg.cast'), tile: await box('.yt-win'), scroll: await w.evaluate(() => { const d = document.querySelector('.dlg.cast'); return d ? [d.scrollWidth, d.clientWidth, d.scrollHeight, d.clientHeight] : null }) })
  await w.screenshot({ path: `${OUT}looks-cast-${W}x${H}.png` })
  await w.keyboard.press('Escape'); await sleep(500); await w.evaluate(() => document.querySelector('.dlg-close')?.click()); await sleep(400)
}
// dropzone: fire a dragenter
await w.setViewportSize({ width: 1280, height: 800 }); await sleep(1500)
await w.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.mp3', { type: 'audio/mpeg' })); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })) }); await sleep(800)
log('dropzone', { zone: await box('.dropzone'), dock: await box('.dock') })
await w.screenshot({ path: `${OUT}looks-dropzone-1280x800.png` })
log('errors', [...new Set(errs)])
await app.close()
