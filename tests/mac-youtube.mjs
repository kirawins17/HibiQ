// HibiQ's own YouTube player in the Mac app: the real player.html and YouTube's real player, in a page that says it is the Mac
// app. Plays, pauses, jumps, changes song on the spare player; and when YouTube refuses the page (153) or the page never comes,
// it says so and goes back to the player that was followed. Not shown here: that a tauri:// page may hold the frame.
//   node tests/mac-youtube.mjs [url] [picture folder]
import { webkit } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { loud, silent } from './_silent.mjs'
import { SONGS, macPlayer, macRules, macShell } from './_macplayer.mjs'
const [url = 'http://127.0.0.1:5399', pics] = process.argv.slice(2)
if (pics) mkdirSync(pics, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const NO = 'This feature is not available on Mac yet'
const b = await webkit.launch()
async function open(kind) {
  const player = await macPlayer(new URL(url).origin, kind), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; await silent(p)
  p.on('pageerror', (e) => !/AudioContext/.test(e.message) && errs.push(e.message)); await p.route(/__nowplaying/, (r) => r.abort())
  await p.route((u) => u.href.replace(/\/$/, '') === url.replace(/\/$/, ''), async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, headers: { ...a.headers(), 'content-security-policy': macRules() } }) })
  p.on('console', (m) => /Content Security Policy/.test(m.text()) && errs.push(m.text()))
  await p.addInitScript(macShell, { url: player.url, token: player.token })
  await p.addInitScript(() => window.top === window && localStorage.setItem('hibiq.lastSource', 'desktop'))
  await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.__say && window.__hibiqSearch)
  await p.evaluate(() => window.__say(JSON.stringify({ ok: true, app: true, appId: 'com.apple.Music', appName: 'Apple Music', title: 'Tumble Fenwick', artist: 'Oddly Marrow', album: '', rate: 1, playing: true, positionMs: 5000, durationMs: 180000, updatedAt: Date.now(), now: Date.now(), controls: {} })))
  return { p, errs, player }
}
const see = (p) => p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(), q = window.__hibiqProbe(); return { ...window.__hibiqYouTube, mode: q.mode, title: q.title, playing: q.playing, at: q.position, queue: s.queue.length, index: s.index, active: s.active, loading: s.loading, err: s.error, frames: document.querySelectorAll('.yt-screen iframe').length, hushed: window.__asked.includes('hush'), log: window.__log.filter((x) => /youtube/.test(x)) } })
const until = (p, f, ms = 25000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false)
const plays = () => { const q = window.__hibiqProbe(); return q.mode === 'mix' && q.playing && q.position > 1500 }
const shot = (p, n) => pics && p.screenshot({ path: `${pics}/yt-${n}.png` })
{
  const { p, errs, player } = await open('good')
  await p.evaluate((s) => { window.__hibiqSearch.playNow(s[0]); window.__hibiqSearch.addToQueue(s[1]) }, SONGS)
  ok(!(await see(p)).hushed, 'the other player goes on until this one is known to work')
  const heard = setInterval(() => void loud(p).then((n) => n && ok(false, `${n} could be heard`)), 500)
  ok(await until(p, plays), `a YouTube song plays: ${JSON.stringify(await see(p))}`); await shot(p, 'plays')
  let s = await see(p); ok(s.hushed, 'then the other player is asked to stop')
  const speed = await p.evaluate(async () => { const at = () => [window.__hibiqSearch.active().getCurrentTime(), performance.now() / 1000], a = at(); let back = 0, last = a[0]; const t = setInterval(() => { const n = at()[0]; if (n < last - .02) back++; last = n }, 30); await new Promise((r) => setTimeout(r, 4000)); clearInterval(t); const z = at(); return [(z[0] - a[0]) / (z[1] - a[1]), back] })
  ok(speed[0] > .9 && speed[0] < 1.1 && speed[1] < 3, `its time runs evenly (${speed[0].toFixed(2)} of real time, ${speed[1]} steps back)`)
  await p.evaluate(() => window.__hibiqSearch.toggle()); await p.waitForTimeout(1200); s = await see(p); await p.waitForTimeout(1500); const s2 = await see(p)
  ok(!s.playing && Math.abs(s2.at - s.at) < 60, `a pause holds it (${Math.round(s.at)}, ${Math.round(s2.at)})`)
  await p.evaluate(() => { window.__hibiqSearch.seek(100000); window.__hibiqSearch.toggle() }); await p.waitForTimeout(4000); s = await see(p)
  ok(s.playing && s.at > 100500 && s.at < 105500, `a jump to 100 s is followed (${Math.round(s.at)})`)
  ok(await until(p, () => window.__hibiqSearch.spare()?.getPlayerState() === 2, 20000), 'the next song is ready on the spare player')
  const t0 = Date.now(); await p.evaluate(() => window.__hibiqSearch.next()); ok(await until(p, () => window.__hibiqProbe().title === 'Mossel Wimbry' && window.__hibiqSearch.active().getPlayerState() === 1 && window.__hibiqSearch.active().getVideoData().video_id === '60ItHLz5WEA', 15000), `next plays the next song (${Date.now() - t0} ms)`)
  clearInterval(heard); ok(!(await loud(p)), 'all of it without a sound'); await shot(p, 'next'); s = await see(p); ok(s.frames === 2 && !s.log.length, `two players in the tile, nothing refused (${s.frames})`); ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`)
  await p.close(); player.close()
}
{ // what the runner asks of it (tools/mac-follow.py, watch.js): a street film under a made-up name, with made-up words
  const { p, errs, player } = await open('good'), video = /VIDEO = "([\w-]{11})"/.exec(readFileSync('tools/mac-follow.py', 'utf8'))[1]
  const song = { video, title: 'Quibbory Lanternook', artist: 'Nobbin Tweezle', album: '', duration: 3600, words: Array.from({ length: 30 }, (_, i) => `[${String(Math.floor(i / 10)).padStart(2, '0')}:${String((i % 10) * 6).padStart(2, '0')}.00]Lantern ${i + 1} drifts over the yard`).join('\n') }
  const look = () => p.evaluate(`(${readFileSync('src-tauri/src/os/macos/watch.js', 'utf8')})(${JSON.stringify(song)})`).then(JSON.parse)
  let r; for (let i = 0; i < 60; i++) { r = await look(); if (r.mode === 'mix' && r.playing && r.position > 8000) break; await p.waitForTimeout(500) }
  ok(r.youtube.step === 'state 1' && r.youtube.error === null && r.position > 8000, `the runner's film plays ${JSON.stringify([r.youtube, r.position])}`)
  ok(/Lantern\s*2\s*drifts/.test(r.shown) && !/Lantern\s*20\s*drifts/.test(r.shown), `with the made-up line that belongs there: ${JSON.stringify(r.shown.slice(0, 120))}`)
  await shot(p, 'runner'); ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`); await p.close(); player.close()
}
for (const kind of ['refused', 'dead']) {
  const { p, errs, player } = await open(kind)
  await p.evaluate((s) => { window.__hibiqSearch.playNow(s[0]); window.__hibiqSearch.addToQueue(s[1]) }, SONGS)
  const said = await p.getByText(NO).first().waitFor({ timeout: 25000 }).then(() => true, () => false); await shot(p, kind); const s = await see(p)
  ok(said, `${kind}: it says so ${JSON.stringify(s.log)}`)
  ok(!s.queue && s.index === -1 && !s.active && !s.loading && !s.err && !s.frames && !s.hushed && s.mode === 'desktop', `${kind}: nothing is left of it, and the other player was not stopped ${JSON.stringify(s)}`)
  await p.evaluate(() => window.__say(JSON.stringify({ ok: true, app: true, appId: 'com.apple.Music', appName: 'Apple Music', title: 'Tumble Fenwick', artist: 'Oddly Marrow', album: '', rate: 1, playing: true, positionMs: 9000, durationMs: 180000, updatedAt: Date.now(), now: Date.now(), controls: {} }))); await p.waitForTimeout(800)
  ok((await see(p)).title === 'Tumble Fenwick', `${kind}: the other player is followed again`)
  await p.waitForFunction((t) => !document.body.innerText.includes(t), NO, { timeout: 15000 }); await p.evaluate((s) => window.__hibiqSearch.playNow(s[0]), SONGS); ok(await p.getByText(NO).first().waitFor({ timeout: 3000 }).then(() => true, () => false) && !(await see(p)).frames, `${kind}: asked again, it says so at once`)
  ok(!errs.length, `${kind}: no page errors ${errs.slice(0, 3).join(' | ')}`); await p.close(); player.close()
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
