// 3.12 rounds: the new features, each at least once in the real exe, and the upgrade from older settings.
//   node tests/rounds/r312-features.mjs [--exe path] [--old path to the 3.11.0 exe] [--out dir] [--only intro,...]
import { demo as playDemo } from '../_demo.mjs'
import { mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const EXE = arg('exe', 'src-tauri/target/release/hibiq.exe'), OLD = arg('old', 'src-tauri/target/backup-3.11.0-54b42fc/hibiq.exe'), OUT = arg('out', 'reference/3.12/rounds/features')
const only = arg('only', 'intro,shell,edge,language,styles,crate,mix,upgrade').split(',')
mkdirSync(OUT, { recursive: true })
let bad = 0, n = 0
const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const KEY = 'hibiq.settings'
let app, p, errs = []
async function start(o = {}) {
  app = await launch(o.exe ?? EXE, { dataDir: o.dataDir, env: { HIBIQ_TEST_HOOKS: '1' } })
  p = await app.page(isMain)
  p.on('pageerror', (e) => errs.push(e.message)); p.on('crash', () => errs.push('PAGE CRASHED'))
}
const shot = (f) => p.screenshot({ path: join(OUT, f + '.png') }).catch((e) => console.log('NOTE', f, e.message.slice(0, 80)))
const size = async (w, h) => { const d = await p.evaluate(() => devicePixelRatio); winSetRect(app.child.pid, 'HibiQ', 0, 0, w * d, h * d); await sleep(900) }
const demo = async () => { await p.locator('.startup-intro').waitFor({ state: 'detached', timeout: 20000 }).catch(() => {}); await playDemo(p).click({ timeout: 30000 }); await sleep(2500) }
const set = (patch) => p.evaluate(([k, patch]) => { const s = JSON.parse(localStorage.getItem(k) ?? '{"state":{},"version":6}'); s.state = { ...s.state, ...patch }; localStorage.setItem(k, JSON.stringify(s)) }, [KEY, patch])
const saved = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.state, KEY)
const wake = async () => { const [w, h] = await p.evaluate(() => [innerWidth, innerHeight]); await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2 + 8, h / 2 + 5); await sleep(400) }
const part = async (name, f) => { if (!only.includes(name)) return; errs = []; try { await f() } catch (e) { await shot(name + '-failed').catch(() => {}); console.log(String(e.message).split('\n').slice(0, 12).join(' | ').slice(0, 900)); ok(false, `${name} ran to the end: ${e.message.split('\n')[0]}`) } ok(!errs.length, `${name}: no page errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`); await app?.close().catch(() => {}); app = null }
const intro = () => p.locator('.startup-intro')
const art = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="hsl(${i * 47} 60% 45%)"/><circle cx="5" cy="5" r="3" fill="hsl(${i * 47 + 150} 60% 70%)"/></svg>`)
const RECS = Array.from({ length: 12 }, (_, i) => ({ title: `Test record ${i + 1}`, artist: `Test artist ${i + 1}`, art: art(i), t: 1e12 - i, video: 'AAAAAAAAAA' + String.fromCharCode(65 + i) }))

await part('intro', async () => {
  await start()
  const dataDir = app.dataDir
  ok(await intro().waitFor({ timeout: 8000 }).then(() => true, () => false), 'first start: the intro plays for a new listener')
  await sleep(2200); await shot('intro-first')
  await intro().waitFor({ state: 'detached', timeout: 12000 })
  ok(await demo(p).isVisible(), 'first start: it ends on the start page by itself')
  await p.evaluate((r) => localStorage.setItem('hibiq.records', JSON.stringify(r)), RECS); await sleep(1500)
  await app.close()
  await start({ dataDir })
  ok(await intro().waitFor({ timeout: 8000 }).then(() => true, () => false), 'second start, with history: the intro plays')
  await sleep(1500); await shot('intro-history')
  const t = Date.now(); await p.keyboard.press('Space')
  await intro().waitFor({ state: 'detached', timeout: 12000 })
  ok(Date.now() - t < 2000, `a key skips it (${Date.now() - t} ms)`)
  await set({ reducedMotion: 'on' }); await sleep(1500); await app.close()
  await start({ dataDir })
  const still = await intro().waitFor({ timeout: 8000 }).then(() => true, () => false)
  await sleep(350); await shot('intro-reduced')
  ok(still, 'reduced motion: a still picture'); const t1 = Date.now()
  await intro().waitFor({ state: 'detached', timeout: 12000 })
  ok(Date.now() - t1 < 4000, `reduced motion: and it goes by itself (${Date.now() - t1} ms after it was seen)`)
})

await part('shell', async () => {
  await start(); await demo(); await size(1280, 800)
  await p.evaluate(() => window.__hibiqSetStyle('karaoke')); await wake()
  await p.keyboard.press(']'); await sleep(900); await shot('notice')
  ok(await p.locator('.toast').count() === 1, 'a notice shows')
  let strands = 0
  for (let i = 0; i < 160 && await p.locator('.toast').count(); i++) { if (i % 8 === 0) await p.mouse.move(700 + (i % 16), 480); if (await p.locator('.swallow').count()) { if (!strands) await shot('swallow'); strands++ } await sleep(50) }
  ok(strands > 0 && !(await p.locator('.swallow, .toast').count()), `the menu bubble swallows it and nothing is left (${strands} samples)`)
  await p.keyboard.press('['); await wake()
  const vol = p.getByRole('slider', { name: 'Volume' }), v0 = Number(await vol.getAttribute('aria-valuenow'))
  const b = await vol.boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.wheel(0, 300); await sleep(700)
  const v1 = Number(await vol.getAttribute('aria-valuenow')); await shot('volume')
  ok(v1 < v0, `the volume pill follows the wheel (${v0} to ${v1})`)
  await p.getByRole('button', { name: 'More controls' }).click(); await sleep(900); await shot('plus-menu')
  const fan = await p.evaluate(() => [...document.querySelectorAll('.fan[data-state="open"] button, .fan[data-state="open"] [role="menuitem"]')].map((e) => { const r = e.getBoundingClientRect(); return [e.innerText.trim() || e.ariaLabel, r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, Math.round(Math.min(r.width, r.height))] }))
  ok(fan.length >= 3 && fan.every((f) => f[1]), `the + menu opens with ${fan.length} items inside the window (${fan.map((f) => f[0]).join(', ')})`)
  await p.keyboard.press('Escape'); await sleep(500)
  for (const g of ['Look', 'Light', 'Words', 'Listen', 'App']) {
    if (!(await p.locator('#hibiq-menu.open').count())) { await p.keyboard.press('p'); await sleep(900) }
    await p.getByRole('tab', { name: g, exact: true }).click(); await sleep(600)
    ok(await p.getByRole('tab', { name: g, exact: true }).getAttribute('aria-selected') === 'true', `menu group ${g} opens`)
  }
  await p.keyboard.press('Escape'); await sleep(800)
})

await part('edge', async () => {
  await start(); await demo(); await size(1280, 800)
  await p.evaluate(() => window.__hibiqSetStyle('karaoke')); await sleep(600)
  const t = await p.evaluate(() => { const c = document.querySelector('canvas.topo'); if (!c) return null; const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return { px: n, op: +getComputedStyle(c).opacity } })
  ok(t?.px > 1000 && t.op > 0.03, `contour lines are drawn (${JSON.stringify(t)})`)
  await p.evaluate(() => window.__hibiqEdge({ enabled: true, animation: 'chase' })); await sleep(2500); await shot('snake-a')
  await sleep(1300); await shot('snake-b')
  ok((await saved()).overrides?.karaoke?.border?.animation === 'chase', 'the edge snake is on')
  await p.keyboard.press('v'); await sleep(450)
  ok(await p.locator('.glass-sweep').count() === 1, 'album switch: the glass runs'); await shot('album-switch')
  await sleep(1800); ok(await p.locator('.album-view').count() === 1 && !(await p.locator('.glass-sweep').count()), 'album switch: and settles on the album'); await shot('album')
})

await part('language', async () => {
  await start(); await intro().waitFor({ timeout: 4000 }).catch(() => {}) // its first key is the one that skips it
  await intro().waitFor({ state: 'detached', timeout: 20000 }).catch(() => {}); await sleep(600); await size(1280, 800)
  let asked = 0
  // HIBIQ_REAL_TRANSLATION=1 asks the real service for this song's two short lines, to prove the path works
  const live = process.env.HIBIQ_REAL_TRANSLATION === '1'
  if (live) p.on('request', (r) => { if (/mymemory/.test(r.url())) asked++ })
  else await p.route(/mymemory\.translated\.net/, (r) => { asked++; return r.fulfill({ status: 200, json: { responseData: { translatedText: 'We walk together under the night sky' }, quotaFinished: false, responseStatus: 200, matches: [] }, headers: { 'access-control-allow-origin': '*' } }) })
  const wav = Buffer.alloc(44 + 480000, 128); wav.write('RIFF', 0); wav.writeUInt32LE(480036, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(480000, 40)
  await p.locator('input[type=file][accept*=".lrc"]').first().setInputFiles([{ name: 'Test - Language.wav', mimeType: 'audio/wav', buffer: wav }, { name: 'Test - Language.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:01.00]밤하늘 아래 우리 둘이 걸어가\n[00:50.00]끝') }])
  await sleep(2500); await p.evaluate(() => window.__hibiqSetStyle('kinetic'))
  const text = () => p.evaluate(() => ({ live: document.querySelector('.sr-only[aria-live]')?.textContent ?? '', cap: document.querySelector('.cap')?.innerText ?? '' }))
  for (const [label, want] of [['Original', (t) => /밤하늘/.test(t.live) && !/night|sky|walk/i.test(t.cap)], ['With English', (t) => /밤하늘/.test(t.live) && /night|sky|walk/i.test(t.cap)], ['English only', (t) => /night|sky|walk/i.test(t.live) && !t.cap]]) {
    await p.keyboard.press('p'); await sleep(900); await p.getByRole('tab', { name: 'Words', exact: true }).click(); await sleep(500)
    await p.locator('#hibiq-menu').getByRole('radio', { name: label, exact: true }).first().click(); await sleep(400); await p.keyboard.press('Escape'); await sleep(3200)
    const t = await text(); await wake(); await shot('language-' + label.toLowerCase().replace(' ', '-'))
    ok(want(t), `${label}: line "${t.live}" caption "${t.cap}"`)
  }
  ok(asked > 0 && asked <= 2, `each line was asked once (${asked}, ${live ? 'real service' : 'all answered by the test'})`)
})

await part('styles', async () => {
  await start(); await demo(); await size(1280, 800)
  await p.evaluate(() => window.__hibiqSetStyle('code')); await sleep(1500); await wake()
  const cam = p.locator('.code-cam button')
  ok(await cam.first().getAttribute('aria-pressed') === 'true' && !(await p.locator('.code.zoom').count()), 'Code: Regular is the default')
  await cam.nth(1).click(); await sleep(1800); await shot('code-zoom'); ok(await p.locator('.code.zoom').count() === 1, 'Code: Zoom turns on from the switch on screen')
  await cam.first().click(); await sleep(400)
  await p.evaluate(() => window.__hibiqSetStyle('caredit'))
  ok(await p.locator('.ci').waitFor({ state: 'attached', timeout: 8000 }).then(() => true, () => false), 'Car edit: the opening credits start')
  await sleep(2300); await shot('caredit-credits')
  ok(await p.locator('.ci').waitFor({ state: 'detached', timeout: 9000 }).then(() => true, () => false), 'Car edit: and end by themselves')
})

await part('crate', async () => {
  await start(); await p.evaluate((r) => localStorage.setItem('hibiq.records', JSON.stringify(r)), RECS); await p.reload(); await demo(); await size(1280, 800)
  await p.evaluate(() => window.__hibiqSetStyle('vinyl')); await p.locator('.vc-box').waitFor({ timeout: 10000 }); await sleep(1500); await wake()
  await p.locator('.vc-box').click(); await sleep(900)
  const t = () => p.locator('.vc-card b').textContent()
  const a = await t(); await p.keyboard.press('ArrowDown'); await sleep(500); const b = await t(); await shot('crate')
  ok(a === 'Test record 1' && b === 'Test record 2', `the crate opens on the newest record and flips (${a}, ${b})`)
  await p.keyboard.press('Escape'); await sleep(500); ok(!(await p.locator('.vc').count()), 'Escape closes it')
})

await part('mix', async () => {
  // DJ mix off: one song ends and the next starts with no blend (mix on is tests/tauri-mix.mjs). Official player, muted.
  await start(); await set({ djMix: false, startupIntro: false }); await p.reload(); await sleep(3000)
  const yt = (videoId, title, artist, durationMs) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs })
  await p.evaluate(([a, b]) => { window.__hibiqSearch.playNow(a); window.__hibiqSearch.addToQueue(b) }, [yt('OiC1rgCPmUQ', 'Dance The Night', 'Dua Lipa', 177000), yt('TUVcZfQe-Kw', 'Levitating', 'Dua Lipa', 230000)])
  const st = () => p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(), y = window.__hibiqSearch.active(); return { i: s.index, phase: s.blend.phase, s: y?.getPlayerState?.(), t: y?.getCurrentTime?.(), d: y?.getDuration?.(), v: y?.getVolume?.() } })
  let s; for (let k = 0; k < 100 && !((s = await st()).s === 1 && s.t > 2); k++) await sleep(400)
  ok(s.s === 1, 'mix off: the song plays'); const d = s.d
  await p.evaluate((t) => window.__hibiqSearch.seek(t), (d - 14) * 1000)
  const seen = new Set(), vols = []; for (let k = 0; k < 120; k++) { s = await st(); seen.add(s.phase); if (s.i === 0 && s.s === 1) vols.push(s.v); if (s.i === 1 && s.s === 1 && s.t > 2) break; await sleep(300) }
  ok(s.i === 1 && s.s === 1 && ![...seen].some((x) => /blend/.test(x)) && Math.min(...vols) === Math.max(...vols), `mix off: the next song starts after the end, no blend, no fade (phases ${[...seen]}, volume ${Math.min(...vols)} to ${Math.max(...vols)})`)
})

await part('upgrade', async () => {
  // the older app itself writes the data; it keeps settings the way 3.10.1 did (store version 5)
  await start({ exe: OLD }); const dataDir = app.dataDir
  await demo(); await p.evaluate(() => window.__hibiqSetStyle('boombox')); await sleep(1500)
  await p.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k)); const look = s.state.overrides
    s.state = { ...s.state, favourites: ['boombox', 'neon', 'koi'], player: 'retro', offsets: { 'song-a': 250 }, weatherCity: 'Toronto', autoHide: false, saved: [{ name: 'Old boombox', preset: { v: 1, style: 'boombox', settings: { size: 1.2 } } }, { name: 'Big karaoke', preset: { v: 1, style: 'karaoke', settings: { size: 1.6, glow: 0.2 } } }], overrides: { ...look, boombox: { size: 1.4 }, karaoke: { size: 1.5, lines: 4 } } }
    localStorage.setItem(k, JSON.stringify(s)); localStorage.setItem('hibiq.menuTab', JSON.stringify('edge'))
  }, KEY)
  const before = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY)
  ok(before.state.style === 'boombox' && before.version === 5, `the older app saved Boombox (store version ${before.version})`)
  await p.reload(); await sleep(2500); await app.close()
  await start({ dataDir }); await demo(); await size(1280, 800)
  const s = await saved()
  ok(s.style === 'ipod' && await p.evaluate(() => document.querySelector('.app')?.dataset.style) === 'ipod', `Boombox opens as Click Wheel (${s.style})`)
  ok(s.player === 'retro' && await p.locator('.retro-deck').count() === 1 && s.weatherCity === 'Toronto' && s.offsets['song-a'] === 250 && s.autoHide === false, 'player, weather city, offsets and auto hide are kept')
  ok(s.favourites.join() === 'ipod,neon,koi' && s.overrides.karaoke.size === 1.5 && s.overrides.karaoke.lines === 4 && !s.overrides.boombox, `favourites and looks are kept (${s.favourites.join()})`)
  ok(s.saved.length === 2 && s.saved[0].preset.style === 'ipod' && s.saved[1].preset.settings.size === 1.6, 'both presets are kept, the Boombox one on Click Wheel')
  await shot('upgrade'); await p.keyboard.press('p'); await sleep(1200); await shot('upgrade-menu')
  ok(await p.getByRole('tab', { name: 'Light', exact: true }).getAttribute('aria-selected') === 'true', 'the old menu tab Edge opens on Light')
  await p.getByRole('tab', { name: 'Look', exact: true }).click(); await sleep(700)
  const pre = p.locator('#hibiq-menu').getByText('Big karaoke').first(); await pre.scrollIntoViewIfNeeded(); await pre.click(); await sleep(1200)
  const z = await saved(); ok(z.style === 'karaoke' && z.overrides.karaoke.size === 1.6, 'an old preset still applies')
})
console.log(bad ? `${bad} of ${n} FAILED` : `ALL ${n} PASSED`)
process.exit(bad ? 1 : 0)
