// The films under unusual conditions: no lyrics, reduced motion, low power, a small and a tall window.
//   node tests/film-odd.mjs <dooron|wanna> [picture folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const [who, OUT = 'tests/shots/film-odd'] = process.argv.slice(2); mkdirSync(OUT, { recursive: true })
const song = who === 'dooron' ? { id: 'test:dooron', title: 'Dooron Dooron (feat. Harleen Sethi)', artist: 'Paresh Pahuja', album: 'Test', durationMs: 146_000 } : { id: 'test:wanna', title: 'Do I Wanna Know?', artist: 'Arctic Monkeys', album: 'Test', durationMs: 146_000 }
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const CASES = { 'no lyrics': { lyrics: 'none' }, reduced: { page: { reducedMotion: 'reduce' } }, 'low power': { set: { lowPower: 'on' } }, small: { page: { viewport: { width: 640, height: 400 } } }, tall: { page: { viewport: { width: 700, height: 1000 } } } }
for (const [n, c] of Object.entries(CASES)) { // one at a time: ten films at once starve each other
  const p = await b.newPage({ viewport: { width: 1440, height: 810 }, ...c.page }), errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, welcomed: true, ...s }, version: 6 })), c.set ?? {})
  await p.goto(process.env.URL ?? 'http://127.0.0.1:5341'); await p.waitForTimeout(3000); await boot(p); await play(p, song, 20, c.lyrics)
  ok(await p.waitForSelector('.film-cv', { timeout: 20000 }).then(() => true, () => false), `${who}, ${n}: the film plays`)
  const seen = new Set(); let dark = 0
  for (const at of [30, 55, 80, 105]) {
    await p.evaluate((a) => window.__k.clock.sync(a * 1000, true, performance.now(), true), at); await p.waitForTimeout(1500)
    const [avg, print] = await p.evaluate(() => { const s = document.createElement('canvas'); s.width = 32; s.height = 18; const g = s.getContext('2d'); g.drawImage(document.querySelector('.film-cv'), 0, 0, 32, 18); const d = [...g.getImageData(0, 0, 32, 18).data]; return [Math.max(...d.filter((_, i) => i % 4 < 3)), d.map((x) => x >> 4).join()] })
    seen.add(print); if (avg < 40) dark++
    if (at === 55) await p.screenshot({ path: `${OUT}/${who}-${n.replace(' ', '-')}.png` })
  }
  ok(seen.size === 4 && !dark, `${who}, ${n}: four moments, four pictures, none empty (${seen.size}, ${dark} dark)`)
  const fits = await p.evaluate(() => { const r = document.querySelector('.film-cv').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1 && document.documentElement.scrollWidth <= innerWidth })
  ok(fits, `${who}, ${n}: fills the window`); ok(!errs.length, `${who}, ${n}: no errors ${errs.slice(0, 2)}`)
  await p.close()
}
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
