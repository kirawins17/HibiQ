// 3.18 in the real app over a real YouTube song: the menu's strip, a song added from search flies into the queue, and the
// stay loyal line comes only with Spotify playing too. Throwaway data, muted, bridge off.   node tests/round-318-exe.mjs [exe] [outdir]
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
import { winSetRect } from './tauri-win32.mjs'
const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', out = process.argv[3] ?? 'reference/3.18/exe'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const app = await launch(exe, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-318-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errs = []; w.on('pageerror', (e) => /reading 'plugins'/.test(e.message) || errs.push(String(e)))
await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 40000 }).catch(() => {})
winSetRect(app.child.pid, 'HibiQ', 80, 60, 1296, 839)
const search = async (q) => { await w.mouse.move(700, 300); await w.keyboard.press('/'); await w.getByRole('combobox', { name: 'Search any song' }).fill(q); await w.locator('.sp-row .sp-acts').first().waitFor({ timeout: 20000 }); await sleep(900) }
await search('blinding lights'); await w.getByRole('option').first().click()
const ytTime = async () => { for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) return f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0); return 0 }
let t = 0; for (let i = 0; i < 50 && t < 2; i++) { await sleep(500); t = await ytTime() }
ok(t >= 2, `a YouTube song plays (t=${t.toFixed(1)} s)`)
await w.evaluate(() => { window.__fly = []; new MutationObserver((r) => r.forEach((m) => m.addedNodes.forEach((n) => n.classList?.contains('afx-x') && window.__fly.push([n.style.left, n.style.top, !!n.querySelector('img')])))).observe(document.querySelector('.afx'), { childList: true }) })
await search('save your tears')
const row = w.locator('.sp-row').first(); await row.hover(); await row.locator('button[title="Add to queue"]').click()
const landed = await w.waitForFunction(() => { const e = document.querySelector('.afx-tag'); return e && +getComputedStyle(e).opacity > .9 ? e.textContent : null }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null)
await w.screenshot({ path: join(out, 'queued.png') })
ok(landed === 'In the queue' && (await w.evaluate(() => window.__fly)).length === 1, `the song added from search flies to the queue once ("${landed}", ${JSON.stringify(await w.evaluate(() => window.__fly))})`)
ok(await w.locator('.toast').count() === 0, 'without a pop-up at the top')
await w.keyboard.press('Escape'); await sleep(700)
// stay loyal: the song in HibiQ alone never brings it; Spotify beside it does
const loyal = () => w.locator('.toast', { hasText: 'Stay loyal' }).count()
await sleep(4500); ok(await loyal() === 0, 'YouTube in HibiQ alone: no stay loyal line')
await w.evaluate(() => window.__hibiqLoyalBridge(true)); await sleep(3600); ok(await loyal() === 1, 'Spotify playing beside it: the line shows')
await w.evaluate(() => window.__hibiqLoyalBridge(false)); await sleep(6000)
// the menu
await w.mouse.click(700, 300); await w.keyboard.press('Escape'); await sleep(1400)
if (!(await w.locator('#hibiq-menu.open').count())) { await w.keyboard.press('Escape'); await sleep(1400) }
await w.screenshot({ path: join(out, 'menu.png') })
await w.locator('.ks-strip').click(); await sleep(1200); await w.screenshot({ path: join(out, 'names.png') })
ok(await w.locator('.ks[data-open]').count() === 1, 'the strip opens the names')
await sleep(900); await w.locator('.ks-link', { hasText: 'App' }).click(); await sleep(1200); await w.locator('.ks-strip').click(); await sleep(1500); await w.locator('.ks-part', { hasText: 'Player' }).click(); await sleep(1100)
ok(await w.locator('.mn-title-w').textContent() === 'App' && await w.locator('.ks[data-open]').count() === 0, 'and tucks back on a pick')
ok(await w.evaluate(async () => { await document.fonts.ready; return (document.fonts.check("40px 'Request'") || document.fonts.check("40px 'Pirata One'")) && document.querySelector('.ks-q').naturalWidth === 20 }), 'its fonts and the pixel Q are in the app')
const tile = await w.evaluate(() => { const y = document.querySelector('.yt-win'), r = y.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return y.contains(top) })
ok(tile, 'the YouTube player stays on top of the menu')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
await app.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
