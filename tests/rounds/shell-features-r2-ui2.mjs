// Round 2 shell-features: coin sticker drawn with the press-art tones, menu vs video tile overlap, Atmosphere note
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = 'reference/3.9-rounds/round-2/shell-features/'
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r2ui2-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 220))); w.on('pageerror', (e) => errs.push('PAGE ' + e.message.slice(0, 200)))
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v))
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1000)
const draw = async (file, x) => w.evaluate(async ([f, x]) => {
  const t = await (await fetch('/stickers/' + f + '.svg')).text()
  const m = /viewBox="([-\d. ]+)"[^>]*>([\s\S]*)<\/svg>/.exec(t)
  const d = document.createElement('div'); d.className = 'tst'
  d.style.cssText = `position:fixed;left:${x}px;top:60px;width:260px;height:260px;z-index:99999;background:#f4efe3;--k:#1a1a1a;--sh:#9a7b12;--sp:#e0a800;--ti:#f6d86b;--pa:#fff4c2`
  d.innerHTML = `<svg viewBox="${m[1]}" class="press-art" style="width:100%;height:100%;display:block"><style>.press-art .a{fill:var(--k)}.press-art .b{fill:var(--sh)}.press-art .c{fill:var(--sp)}.press-art .d{fill:var(--ti)}.press-art .e{fill:var(--pa)}</style>${m[2]}</svg>`
  document.body.appendChild(d)
}, [file, x])
await draw('1fa99', 20); await draw('1f0cf', 300)
await sleep(600)
await w.screenshot({ path: OUT + 'sticker-coin.png', clip: { x: 0, y: 40, width: 860, height: 300 } })
log('S5 errors', [...new Set(errs)])
// menu + video tile overlap
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
await w.evaluate(() => document.querySelectorAll('.tst').forEach((e) => e.remove()))
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG); await sleep(7000)
for (const [W, H] of [[1280, 800], [900, 600]]) {
  await w.setViewportSize({ width: W, height: H }); await sleep(600)
  await w.keyboard.press('p'); await sleep(1000)
  await w.getByRole('tab', { name: 'App' }).click(); await sleep(600)
  log(`TILE ${W}x${H}`, await w.evaluate(() => { const t = document.querySelector('.yt-win').getBoundingClientRect(); const m = document.querySelector('#hibiq-menu'); const p = document.querySelector('.panel-body').getBoundingClientRect(); const cs = (e) => getComputedStyle(e).zIndex; const ox = Math.max(0, Math.min(p.right, t.right) - Math.max(p.left, t.left)), oy = Math.max(0, Math.min(p.bottom, t.bottom) - Math.max(p.top, t.top)); const hit = document.elementFromPoint(t.x + 40, t.y + 120); const ctr = [...document.querySelectorAll('#hibiq-menu button,#hibiq-menu [role=switch],#hibiq-menu [role=radio]')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.right > t.left && r.left < t.right && r.bottom > t.top && r.top < t.bottom }).length; return { tile: [t.x, t.y, t.width, t.height].map(Math.round), tileZ: cs(document.querySelector('.yt-win')), menuZ: cs(m), panel: [p.x, p.y, p.width, p.height].map(Math.round), overlap: Math.round(ox) + 'x' + Math.round(oy), controlsUnderTile: ctr, tileHit: hit?.closest('.yt-win') ? 'tile' : hit?.className?.toString().slice(0, 30), pe: getComputedStyle(document.querySelector('.yt-win')).pointerEvents } }))
  await w.screenshot({ path: OUT + `menu-tile-${W}x${H}.png` })
  await w.keyboard.press('Escape'); await sleep(900)
}
log('errors', [...new Set(errs)])
await app.close()
