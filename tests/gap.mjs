// Between two songs HibiQ's own page must not flash up: every frame is watched through a silent gap, an ad and a YouTube skip. Also
// the queue as someone in another person's room sees it.      node tests/gap.mjs [url] [pictures]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:5341', pics = 'reference/gap'] = process.argv.slice(2); mkdirSync(pics, { recursive: true }); let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', (e) => ok(false, e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => {
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke', startupIntro: false }, version: 6 })); localStorage.setItem('hibiq.lastSource', 'desktop')
  if (parent !== window) return
  const Real = window.EventSource, all = []
  window.EventSource = function (u) { if (!String(u).includes('__nowplaying')) return new Real(u); const es = { close() {} }; all.push(es); return es }
  window.__say = (m) => all.forEach((es) => es.onmessage?.({ data: JSON.stringify(m) }))
})
await p.goto(url); await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 }); await p.waitForTimeout(800)
ok(await p.locator('main.start').count() === 1, 'the start page stands while nothing plays')
const media = (title, more) => ({ ok: true, app: true, appId: 'Spotify.exe', appName: 'Spotify', title, artist: 'Somebody', album: 'Album', playing: true, positionMs: 1000, durationMs: 200000, updatedAt: Date.now(), controls: { next: true }, ...more })
const say = (m) => p.evaluate((m) => window.__say(m), m)
const watch = () => p.evaluate(() => { window.__seen = 0; window.__n = 0; window.__on = true; const f = () => { window.__n++; if (document.querySelector('main.start')) window.__seen++; if (window.__on) requestAnimationFrame(f) }; f() })
const seen = async (what) => { if (await p.getByText('ran into a problem').count()) return ok(false, `${what}: the app crashed`); const r = await p.evaluate(() => { window.__on = false; return [window.__seen, window.__n] }); ok(r[0] === 0 && r[1] > 20, `${what}: the page never showed (${r[1]} frames)`) }
await say(media('Song One')); await p.waitForTimeout(900); ok(await p.locator('main.start').count() === 0 && await p.locator('.transport').count() === 1, 'a song replaces it')
await watch(); await say({ ok: true, app: true, idle: true }); await p.waitForTimeout(1200); await say(media('Song Two')); await p.waitForTimeout(900); await seen('a silent gap')
await watch(); await say(media('Song Two', { playing: false })); await p.waitForTimeout(500); await say(media('Song Two')); await p.waitForTimeout(500); await seen('pause and play')
await watch(); await say(media('Advertisement', { artist: '', album: '', controls: { next: false } })); await p.waitForTimeout(900); await say(media('Song Three')); await p.waitForTimeout(700); await seen('an ad')
await p.evaluate(() => { const S = (id, title, artist) => ({ videoId: id, title, artist, rawTitle: title, channel: artist, durationMs: 200000, thumb: '' }), s = window.__hibiqSearch; window.__S = S; s.playNow(S('60ItHLz5WEA', 'Faded', 'Alan Walker')); s.addToQueue(S('fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen')) }); await p.waitForTimeout(3000)
await watch(); await p.evaluate(() => window.__hibiqSearch.playNow(window.__S('kXYiU_JCYtU', 'Numb', 'Linkin Park'))); await p.waitForTimeout(3000); await seen('from one YouTube song to another')
await p.evaluate(async () => { const m = await import(performance.getEntriesByType('resource').map((e) => e.name).find((n) => /src\/core\/room\.ts/.test(n)) ?? '/src/core/room.ts'); m.useRoom.setState({ status: 'live', role: 'member', queue: [{ title: 'Paper boats', artist: 'Someone', mix: true }, { title: 'Quiet street', artist: 'Another' }], votes: [] }) })
await p.mouse.move(600, 400); await p.waitForTimeout(500); await p.keyboard.press('q'); await p.waitForTimeout(1900); await p.screenshot({ path: `${pics}/member.png`, clip: { x: 640, y: 200, width: 640, height: 600 } })
ok(await p.locator('.sp-queue').getByRole('button', { name: /Vote to skip/ }).count() === 1 && await p.locator('.q-mix').count() === 0, 'a member can vote and has no Mix button')
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
