// The owner's list of 25 December, walked through like a user in the real app: loading times, notices, the album, a real YouTube song
// with Space, a style per loader, Vespera from the iPod, F-67 Sim, and the bar that hides.   node tests/walk-exe.mjs <exe> [normal|low] [a|b] [pictures]
import { demo } from './_demo.mjs'
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, mode = 'normal', half = 'a', pics] = process.argv.slice(2); let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', `${mode}: ${m}`) }
if (pics) mkdirSync(pics, { recursive: true })
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-walk-')); cpSync('release/packs', join(dataDir, 'packs'), { recursive: true })
const app = await launch(exe, { dataDir }), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)), errs = []
w.on('pageerror', (e) => /reading 'plugins'/.test(e.message) || errs.push(e.message))
const shot = async (n) => { if (pics) await w.screenshot({ path: `${pics}/${mode}-${n}.png` }).catch(() => {}) }
const stir = async () => { await w.mouse.move(600, 300); await w.mouse.move(660, 320, { steps: 4 }); await sleep(500) }
const fps = (q = '') => w.evaluate((q) => new Promise((r) => { const v = q ? document.querySelector(q).contentWindow : window; let n = 0; const t = performance.now(), f = () => { n++; performance.now() - t < 2500 ? v.requestAnimationFrame(f) : r(Math.round(n / 2.5)) }; v.requestAnimationFrame(f) }), q)
try {
  await (await w.context().newCDPSession(w)).send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await w.evaluate((low) => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, autoHide: true, lowPower: low ? 'on' : 'off' }, version: 7 })); localStorage.setItem('vespera.gfx', 'medium') }, mode === 'low')
  await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 }); await sleep(2500)
  await demo(w).click(); await sleep(3000)
  if (half === 'a') {
    for (const id of ['neon', 'drive', 'ascii']) {
      const ms = await w.evaluate((id) => new Promise((res) => { let on = 0; const t0 = performance.now(), i = setInterval(() => { const up = !!document.querySelector('.sl[data-on]'); if (up && !on) on = performance.now(); if ((on && !up) || performance.now() - t0 > 20000) { clearInterval(i); res(on ? Math.round(performance.now() - on) : -1) } }, 16); window.__hibiqSetStyle(id) }), id)
      ok(ms > 1900 && ms < 4500, `${id}: its loading screen stays ${ms} ms`)
      await sleep(1500); const f = await fps(); ok(f >= (mode === 'low' ? 27 : 50), `${id}: ${f} frames a second`); await shot(id)
    }
    await w.keyboard.press('v'); await sleep(2500); await stir()
    await w.mouse.click(300, 650); await sleep(900); ok(await w.locator('.album-view').count() === 1, 'album: a press outside the cover leaves it open'); await shot('album')
    const words = () => w.evaluate(() => document.querySelector('.album-view').innerText), was = await words(); await sleep(9000); ok(await words() !== was, 'album: the words go on')
    ok(await w.evaluate(() => { const t = document.querySelector('.transport'); return !t || +getComputedStyle(t).opacity < .1 || getComputedStyle(t).visibility === 'hidden' || !!t.closest('[data-away], .away, [inert]') }), 'album: the bar hides when the mouse rests'); await shot('album-rest')
    await w.locator('.av-cover').click(); await sleep(1800); ok(await w.locator('.album-view').count() === 0, 'album: the cover closes it')
    // a real song, muted, in the visible player
    await stir(); await w.keyboard.press('/'); await w.locator('.sp-sheet input[role=combobox]').waitFor({ timeout: 8000 }); await w.getByRole('combobox', { name: 'Search any song' }).pressSequentially('blinding lights', { delay: 40 }); await sleep(2500); await w.getByRole('option').first().click()
    const video = async () => { for (const f of w.frames()) if (/youtube/.test(f.url())) { const r = await f.evaluate(() => { const v = document.querySelector('video'); return v && { t: v.currentTime, paused: v.paused } }).catch(() => null); if (r) return r } return null }
    await sleep(14000); const v1 = await video(); ok(v1 && !v1.paused && v1.t > 1, `song: it plays ${JSON.stringify(v1)}`); await shot('song')
    await w.evaluate(() => document.activeElement?.blur?.()); await w.keyboard.press('Space'); await sleep(1500); ok((await video())?.paused, 'song: Space pauses it'); await w.keyboard.press('Space'); await sleep(1500); ok(!(await video())?.paused, 'song: Space plays it again')
  } else {
    await w.evaluate(() => window.__hibiqSetStyle('ipod')); await w.waitForSelector('.ipod-lcd', { timeout: 60000 }); await sleep(3500)
    let t = Date.now(); await w.locator('.ipod-menu').click(); await w.waitForSelector('.world', { timeout: 5000 }); await sleep(350); await shot('vespera-way-in')
    await w.waitForFunction(() => { const x = document.querySelector('.world iframe')?.contentWindow; return x?.vespera?.on && x.document.querySelector('#start').classList.contains('off') }, null, { timeout: 60000 }); ok(true, `Vespera: in after ${((Date.now() - t) / 1000).toFixed(1)} s`)
    await sleep(3000); await shot('vespera'); const f = await fps('.world iframe'); ok(f >= (mode === 'low' ? 27 : 45), `Vespera: ${f} frames a second`)
    ok(await w.evaluate(() => { const d = document.querySelector('.world iframe').contentDocument; return !d.querySelector('#help') && !d.querySelector('#toast').classList.contains('on') }), 'Vespera: no key panel, and the tip has gone')
    await w.keyboard.press('Tab'); await sleep(700); ok(await w.evaluate(() => !document.querySelector('.world iframe').contentDocument.querySelector('#sheet').hidden), 'Vespera: Tab opens the menu'); await shot('vespera-menu')
    await w.keyboard.press('Escape'); await sleep(2500); await w.keyboard.press('Escape'); await sleep(400); await w.keyboard.press('Escape'); ok(await w.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 10000 }).then(() => true, () => false), 'Vespera: Esc twice goes back')
    await sleep(2500); await w.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(5500); await stir()
    t = Date.now(); await w.keyboard.press('g'); await w.waitForFunction(() => document.querySelector('.game-frame')?.contentWindow?.dusk?.ready, null, { timeout: 60000 }); const s = (Date.now() - t) / 1000; ok(s > 2.2 && s < 12, `F-67 Sim: ready after ${s.toFixed(1)} s`); await sleep(1500); await shot('sim')
    const g = await fps('.game-frame'); ok(g >= (mode === 'low' ? 27 : 50), `F-67 Sim: ${g} frames a second`)
  }
  ok(!errs.length, `no errors ${[...new Set(errs)].join(' | ').slice(0, 300)}`)
} catch (e) { ok(false, String(e).split('\n').slice(0, 3).join(' ').slice(0, 300)); await shot('stopped') } finally { await app.close() }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
