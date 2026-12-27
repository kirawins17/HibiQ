// Both films in the real exe, over a made-up now-playing line with invented words: they open, play their clips, keep the
// frame rate, hold at most a few videos, and leave nothing behind.   node tests/films-exe.mjs <exe> [picture folder]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, out = 'tests/shots/films-exe'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m, d = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, d) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const feed = () => {
  window.__song = null
  const line = () => { const s = window.__song; return JSON.stringify(s ? { ok: true, app: true, appId: 'test.player', appName: 'Test Player', title: s.title, artist: s.artist, album: 'Test', playing: true, positionMs: Date.now() - s.t0, durationMs: s.dur, updatedAt: Date.now(), now: Date.now(), playingApps: 1, controls: { playPause: true } } : { ok: false }) }
  // the app's own video elements are never in the page, so they are counted as they are made
  const live = (window.__videos = new Set()), make = document.createElement.bind(document)
  document.createElement = (n, o) => { const e = make(n, o); if (String(n).toLowerCase() === 'video') live.add(e); return e }
  const patch = (h) => { h.onNowPlaying = (cb) => { cb(line()); const iv = setInterval(() => cb(line()), 1000); return () => clearInterval(iv) }; return h }
  if (window.hibiq) patch(window.hibiq)
  else { let v; Object.defineProperty(window, 'hibiq', { configurable: true, get: () => v, set: (h) => { v = patch(h) } }) }
}
const sheet = Array.from({ length: 34 }, (_, i) => { const s = 24 + i * 5; return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}]paper boats go by ${i}` }).join('\n')
const SONGS = [['dooron', 'Dooron Dooron (feat. Harleen Sethi)', 'Paresh Pahuja', 200_000], ['wanna', 'Do I Wanna Know?', 'Arctic Monkeys', 272_000]]
const app = await launch(exe, { env: { HIBIQ_TEST_HOOKS: '1' } })
const errs = []
try {
  const p = await app.page(isMain); await sleep(3000)
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
  await p.route(/lrclib\.net/, (r) => { const row = { id: 1, trackName: 'x', artistName: 'x', albumName: 'Test', duration: 200, instrumental: false, plainLyrics: 'x', syncedLyrics: sheet }; r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(/\/search/.test(r.request().url()) ? [row] : row) }) })
  await p.addInitScript(feed); await p.reload(); await sleep(1500)
  const play = (s, at) => p.evaluate(([s, at]) => { window.__song = s && { title: s[1], artist: s[2], dur: s[3], t0: Date.now() - at * 1000 } }, [s, at])
  const fps = () => p.evaluate(() => new Promise((r) => { let n = 0; const a = performance.now(); const f = () => { n++; const d = performance.now() - a; d < 5000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / d)) }; f() }))
  await play(['', 'A quiet song', 'Nobody', 200_000], 5)
  await p.getByRole('button', { name: 'Follow this PC' }).click(); await sleep(6000)
  const base = await fps()
  for (const s of SONGS) {
    await play(s, 2)
    ok(await p.locator('.film-cv').waitFor({ timeout: 12000 }).then(() => true, () => false), `${s[0]}: the film opens`)
    let most = 0
    for (const at of [8, 16, 40, 75, 110, 150, s[3] / 1000 - 12]) {
      await play(s, at); await sleep(3500); await p.screenshot({ path: join(out, `${s[0]}-${Math.round(at)}.png`) })
      most = Math.max(most, await p.evaluate(() => [...window.__videos].filter((v) => v.src).length))
    }
    await play(s, 60); await sleep(2500); const f = await fps()
    ok(f >= Math.min(55, base - 3), `${s[0]}: ${f} frames a second, ${base} without a film`)
    ok(s[0] === 'wanna' ? most === 0 : most > 0 && most <= 4, // Do I Wanna Know? is drawn, it has no clips
      `${s[0]}: at most ${most} clips held at once`)
    await play(['', 'A quiet song', 'Nobody', 200_000], 5); await sleep(5000)
    const left = await p.evaluate(() => [document.querySelectorAll('.film-cv').length, [...window.__videos].filter((v) => v.src).length])
    ok(left[0] === 0 && left[1] === 0, `${s[0]}: gone with its song, no clip kept`, left.join())
  }
  ok(!errs.length, 'no page errors', errs.join(' | '))
} finally { await app.close() }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
