// The two films drawn for whole songs: over every player, in step with the song, badge on top, gone with the song.
//   node tests/film.mjs [bar|circle|retro|...]      URL=http://127.0.0.1:5341
import { chromium } from 'playwright'
import { boot, play, OTHER } from './kulosa-lib.mjs'
const U = process.env.URL ?? 'http://127.0.0.1:5341'
const players = process.argv[2] ? [process.argv[2]] : ['bar', 'circle', 'retro']
const SONGS = {
  'dooron-dooron': { id: 'test:dooron', title: 'Dooron Dooron (feat. Harleen Sethi)', artist: 'Paresh Pahuja', album: 'Test', durationMs: 146_000 },
  'do-i-wanna-know': { id: 'test:wanna', title: 'Do I Wanna Know?', artist: 'Arctic Monkeys', album: 'Test', durationMs: 146_000 },
}
const SAYS = { 'dooron-dooron': 'Watching from afar, always.', 'do-i-wanna-know': 'the whole screen went red' }
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const open = async (player, more = {}) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, ...s }, version: 6 })), { player, ...more })
  await p.goto(U); await p.waitForTimeout(2500); await boot(p); return p
}
/** a fingerprint of the picture, to tell whether it moves */
const look = (p) => p.evaluate(() => { const c = document.querySelector('.film-cv'); if (!c) return null; const s = document.createElement('canvas'); s.width = 48; s.height = 27; const g = s.getContext('2d'); g.drawImage(c, 0, 0, 48, 27); return [...g.getImageData(0, 0, 48, 27).data].join() })
const fps = (p, ms = 4000) => p.evaluate((ms) => new Promise((r) => { let n = 0; const a = performance.now(); const f = () => { n++; const d = performance.now() - a; d < ms ? requestAnimationFrame(f) : r(Math.round((n * 1000) / d)) }; f() }), ms)
// the limiter and the screen's own clock set the top speed, so a film is held to what the app does without one
const q = await open(players[0]); await play(q, OTHER, 5); await q.waitForTimeout(2500); const top60 = await fps(q); await q.close()
for (const player of players) for (const [egg, song] of Object.entries(SONGS)) {
  const p = await open(player); await play(p, song, 20); const n = `${player}, ${egg}:`
  await p.waitForSelector('.film-cv', { timeout: 20_000 }).catch(() => {}); await p.waitForTimeout(1800)
  const top = await p.evaluate(() => [[720, 400], [720, 770], [60, 760], [1380, 740], [720, 300]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('.egg-film, .ach-badge')))
  ok(top, `${n} over the player and the controls`)
  ok((await p.locator('.ach-badge').innerText().catch(() => '')).includes(SAYS[egg]), `${n} the badge says its line, over the film`)
  const [a] = [await look(p)]; await p.waitForTimeout(400); ok(a && a !== (await look(p)), `${n} it moves with the song`)
  if (player === players[0]) {
    await p.evaluate(() => window.__k.clock.sync(40_000, false, performance.now(), true)); await p.waitForTimeout(500)
    const s1 = await look(p); await p.waitForTimeout(500); ok(s1 === (await look(p)), `${n} a pause holds the picture`)
    await p.evaluate(() => window.__k.clock.sync(70_000, false, performance.now(), true)); await p.waitForTimeout(400); const s2 = await look(p)
    await p.evaluate(() => window.__k.clock.sync(40_000, false, performance.now(), true)); await p.waitForTimeout(400)
    ok(s2 !== s1 && (await look(p)) === s1, `${n} a seek changes it, and the same second gives the same picture`)
    await p.mouse.move(600, 300); await p.waitForTimeout(500); ok(await p.locator('.film-keys').evaluate((e) => +getComputedStyle(e).opacity > 0.9), `${n} moving the mouse shows pause and close`)
    await p.evaluate(() => window.__k.clock.sync(40_000, true, performance.now(), true)); const f = await fps(p)
    const c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); const slow = await fps(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    ok(f >= Math.min(55, top60 - 3) && slow >= 30, `${n} frames a second ${f} (${top60} without a film), with a 4 times slower processor ${slow}`)
    await play(p, OTHER, 5); await p.waitForTimeout(2600); ok(!(await p.locator('.egg-film').count()), `${n} the next song takes it away`)
    await play(p, song, 5); await p.waitForTimeout(2600); ok((await p.locator('.egg-film').count()) === 1 && !(await p.locator('.ach-badge').count()), `${n} played again: the film, no second badge`)
    await p.keyboard.press('Escape'); await p.waitForTimeout(1500); ok(!(await p.locator('.egg-film').count()) && (await p.locator('.style-wrap').count()) > 0, `${n} Escape gives the lyrics back`)
    await play(p, OTHER, 5); await p.waitForTimeout(900); await play(p, song, 5, 'none'); await p.waitForTimeout(2600); ok((await p.locator('.film-cv').count()) === 1, `${n} without lyrics the film still plays`)
  }
  ok(!p.errs.length, `${n} no errors ${p.errs.slice(0, 2)}`); await p.close()
}
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
