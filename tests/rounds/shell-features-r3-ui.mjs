// Round 2 shell-features: re-test SHELLUI-1..9 in the running app (throwaway data dir, pretend everything)
import { demo } from '../_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-r2ui-'))
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir, env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 220))); w.on('pageerror', (e) => errs.push('PAGE ' + e.message.slice(0, 200)))
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v))
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1000)
const focusInfo = () => w.evaluate(() => { const a = document.activeElement; return { tag: a?.tagName, id: a?.id, label: a?.getAttribute('aria-label'), cls: String(a?.className).slice(0, 40), inMenu: !!a?.closest('#hibiq-menu') } })

// ---- SHELLUI-1 mini
await demo(w).click({ timeout: 30000 })
await sleep(3000)
await w.evaluate(() => window.hibiq.toggleMini(true))
const mini = await app.page((u) => u.endsWith('#mini'))
await mini.waitForLoadState('load'); await sleep(2500)
const miniState = () => mini.evaluate(() => ({ text: document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 90), play: document.querySelector('.mini-btn[aria-label="Play"],.mini-btn[aria-label="Pause"]')?.getAttribute('aria-label'), playDis: document.querySelector('.mini-btn[aria-label="Play"],.mini-btn[aria-label="Pause"]')?.disabled, likeDis: document.querySelector('.mini-btn[aria-label="Like"],.mini-btn[aria-label="Unlike"]')?.disabled }))
const mclick = async (sel) => { await mini.mouse.move(60, 48); await sleep(500); const r = await mini.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const x = b.x + b.width / 2, y = b.y + b.height / 2; const top = document.elementFromPoint(x, y); return { x, y, hit: !top ? 'NO-ELEMENT (outside viewport)' : top === e || e.contains(top) ? 'self' : String(top?.className).slice(0, 40), dis: e.disabled } }, sel); log('mclick ' + sel, r); if (!r) return; await mini.mouse.click(r.x, r.y) }
const mainPlaying = () => w.evaluate(() => { const b = [...document.querySelectorAll('button[aria-label^="Pause (Space"],button[aria-label^="Play (Space"]')].map((e) => e.getAttribute('aria-label')); return b.join('|') || document.querySelector('[data-yt-playing]')?.outerHTML.slice(0,40) || 'n/a' })
log('S1 demo mini', await miniState()); log('S1 main playing', await mainPlaying())
await mini.screenshot({ path: OUT + 'mini-demo.png' })
await mclick('.mini-btn[aria-label="Pause"]'); await sleep(1500)
log('S1 after mini Pause: main playing', await mainPlaying()); log('S1 mini', await miniState())
await mclick('.mini-btn[aria-label="Play"]'); await sleep(1500)
log('S1 after mini Play: main playing', await mainPlaying()); log('S1 mini', await miniState())
// like
await mclick('.mini-btn[aria-label="Like"]').catch((e) => log('S1 like click err', e.message.slice(0, 80))); await sleep(800)
log('S1 after like', await miniState())
// YouTube song
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
await sleep(7000)
log('S1 youtube mini', await miniState()); log('S1 yt on', await w.evaluate(() => document.body.dataset.ytOn))
await mini.screenshot({ path: OUT + 'mini-youtube.png' })
await mclick('.mini-btn[aria-label="Pause"]'); await sleep(1500)
log('S1 yt after mini toggle mini', await miniState())
log('S1 yt main button', await mainPlaying())
await mini.evaluate(() => window.hibiq.expand()).catch(() => {})
await sleep(2000)
log('pages', app.browser.contexts().flatMap((c) => c.pages().map((p) => p.url())))

// ---- SHELLUI-2: menu focus trap, from button, palette, p
const trap = async (label) => {
  const seen = []
  let outside = 0
  for (let i = 0; i < 45; i++) { await w.keyboard.press('Tab'); const f = await focusInfo(); seen.push(f); if (!f.inMenu) outside++ }
  log(`S2 ${label} Tab x45 outside menu`, outside)
  const ob = seen.filter((f) => !f.inMenu).slice(0, 3); if (ob.length) log('S2 outside sample', ob)
  await w.keyboard.press('Shift+Tab'); const sf = await focusInfo(); log(`S2 ${label} after shift+tab inMenu`, sf.inMenu)
}
await w.setViewportSize({ width: 1280, height: 800 }); await sleep(500)
// from the button (keyboard focus then click)
await w.locator('#menu-btn').focus(); await w.keyboard.press('Enter'); await sleep(900)
log('S2 button open: menu open?', await w.evaluate(() => document.querySelector('#hibiq-menu')?.classList.contains('open')))
await trap('button')
await w.keyboard.press('Escape'); await sleep(900)
log('S2 button close focus', await focusInfo())
// via p
await w.mouse.click(640, 300); await sleep(200)
await w.keyboard.press('p'); await sleep(900)
await trap('p')
await w.keyboard.press('Escape'); await sleep(900)
log('S2 p close focus', await focusInfo())
// via palette
await w.keyboard.press('Control+k'); await sleep(700)
await w.keyboard.type('menu'); await sleep(500)
log('S2 palette items', await w.evaluate(() => [...document.querySelectorAll('[cmdk-item]')].slice(0, 5).map((e) => e.textContent.slice(0, 30))))
await w.keyboard.press('Enter'); await sleep(1200)
log('S2 palette open: menu open?', await w.evaluate(() => document.querySelector('#hibiq-menu')?.classList.contains('open')))
if (await w.evaluate(() => document.querySelector('#hibiq-menu')?.classList.contains('open'))) { await trap('palette'); await w.keyboard.press('Escape'); await sleep(900); log('S2 palette close focus', await focusInfo()) }
else log('S2 palette: menu did not open via palette entry "menu"', '')
await w.mouse.click(640, 300); await sleep(200)

// ---- SHELLUI-3 palette fits at 900x600
await w.setViewportSize({ width: 900, height: 600 }); await sleep(600)
await w.keyboard.press('Control+k'); await sleep(900)
log('S3 palette 900x600', await w.evaluate(() => { const r = document.querySelector('[cmdk-root]')?.getBoundingClientRect(); const l = document.querySelector('[cmdk-list]'); const items = [...document.querySelectorAll('[cmdk-item]')]; const lr = l?.getBoundingClientRect(); return { root: r && [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.bottom)], list: l && { bottom: Math.round(lr.bottom), sh: l.scrollHeight, ch: l.clientHeight }, ih: innerHeight, itemsPastBottom: items.filter((e) => { const b = e.getBoundingClientRect(); return b.bottom > innerHeight && b.top < innerHeight }).length } }))
await w.screenshot({ path: OUT + 'palette-900x600.png' })
await w.keyboard.press('Escape'); await sleep(600)

// ---- SHELLUI-4/8/9 menu header at 900x600 and App note at 1280x800
await w.keyboard.press('p'); await sleep(1000)
const hdr = () => w.evaluate(() => { const rows = document.querySelector('.menu-rows')?.getBoundingClientRect(); const panel = document.querySelector('.mn-card, .mn-panel, [role=tabpanel]'); const pr = panel?.getBoundingClientRect(); return { rowsBottom: rows && Math.round(rows.bottom), panelTop: pr && Math.round(pr.top), panelH: pr && Math.round(pr.height), ih: innerHeight, cls: panel?.className?.slice(0, 40) } })
log('S4 900x600 header', await hdr())
await w.screenshot({ path: OUT + 'menu-900x600-first.png' })
await w.getByRole('tab', { name: 'App' }).click(); await sleep(800)
log('S9 app tab 900x600', await w.evaluate(() => { const t = document.querySelector('[role=tab][aria-label="App"]'); const s = document.querySelector('.menu-rows'); const tr = t.getBoundingClientRect(), sr = s.getBoundingClientRect(); return { tabRight: Math.round(tr.right), stripRight: Math.round(sr.right), clearPx: Math.round(sr.right - tr.right), tabLeft: Math.round(tr.left), stripLeft: Math.round(sr.left), mask: getComputedStyle(s).maskImage.slice(0, 80), spi: getComputedStyle(s).scrollPaddingInline } }))
await w.screenshot({ path: OUT + 'menu-900x600-app.png' })
await w.keyboard.press('Escape'); await sleep(900)
await w.setViewportSize({ width: 1280, height: 800 }); await sleep(600)
await w.keyboard.press('p'); await sleep(1000)
await w.getByRole('tab', { name: 'Light' }).click().catch(() => {}); await sleep(600)
// find the note
log('S8 notes', await w.evaluate(() => [...document.querySelectorAll('.menu-row .note')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.slice(0, 50), w: Math.round(r.width), h: Math.round(r.height), sw: e.scrollWidth, cw: e.clientWidth, ws: getComputedStyle(e).whiteSpace } })))
await w.screenshot({ path: OUT + 'menu-1280x800-app.png' })
// walk all tabs on 1280 for the notes
for (const n of ['Look', 'Light', 'Words', 'App', 'Listen']) { await w.getByRole('tab', { name: n }).click().catch(() => {}); await sleep(350) }
await w.getByRole('tab', { name: 'App' }).click().catch(() => {}); await sleep(500)
log('S8 app tab notes', await w.evaluate(() => [...document.querySelectorAll('.note')].filter((e) => e.getBoundingClientRect().width).map((e) => ({ t: e.textContent.slice(0, 60), sw: e.scrollWidth, cw: e.clientWidth, h: Math.round(e.getBoundingClientRect().height), ws: getComputedStyle(e).whiteSpace }))))
await w.screenshot({ path: OUT + 'menu-1280x800-app-tab.png' })
await w.keyboard.press('Escape'); await sleep(900)

// ---- SHELLUI-5: sticker
const st = await w.evaluate(async () => { const r = await fetch('/stickers/1fa99.svg'); const t = await r.text(); const d = new DOMParser().parseFromString(t, 'image/svg+xml'); return { status: r.status, len: t.length, parseError: !!d.querySelector('parsererror') } })
log('S5 sticker file', st)
await w.setContent ? 0 : 0
await w.evaluate(() => { const i = document.createElement('img'); i.id = 'coin-test'; i.src = '/stickers/1fa99.svg'; i.style.cssText = 'position:fixed;left:40px;top:60px;width:240px;height:240px;z-index:99999;background:#fff'; document.body.appendChild(i) })
await sleep(800)
await w.screenshot({ path: OUT + 'sticker-coin.png', clip: { x: 20, y: 40, width: 300, height: 280 } })
log('S5 coin img loaded', await w.evaluate(() => { const i = document.getElementById('coin-test'); const ok = i.complete && i.naturalWidth > 0; i.remove(); return ok }))
log('S5 console errors so far', [...new Set(errs)].filter((e) => /path|svg|attribute/i.test(e)))

// ---- SHELLUI-6 dropzone
await w.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'a.mp3', { type: 'audio/mpeg' })); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })); window.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true })); document.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true })) })
await sleep(700)
log('S6 dropzone', await w.evaluate(() => { const d = document.querySelector('.dropzone'); if (!d) return null; const r = d.getBoundingClientRect(); const p = d.querySelector('p').getBoundingClientRect(); return { box: [r.x, r.y, r.width, r.height].map(Math.round), text: [Math.round(p.x), Math.round(p.y), Math.round(p.width), Math.round(p.height)], cs: getComputedStyle(d).inset } }))
await w.screenshot({ path: OUT + 'dropzone-1280x800.png' })
log('ALL console errors', [...new Set(errs)])
await app.close()
