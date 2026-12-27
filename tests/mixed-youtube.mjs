// A party across systems on HibiQ's own YouTube player: a Windows page (YouTube's player right in it) and a Mac app page (the
// shell's player page, src-tauri/src/os/macos/player.html), each hosting once; then Mac guests whose page (153) or videos (150) YouTube refuses.
// Real YouTube, songs under made-up names, made-up words, wrong clocks, the local stand-in for the network.
//   node tests/mixed-youtube.mjs http://localhost:5398 [picture folder]     (a dev server, asked as localhost: YouTube refuses numbers)
import { webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { loud, silent } from './_silent.mjs'
import { REFUSES, SONGS, macPlayer, macShell } from './_macplayer.mjs'
const [url = 'http://localhost:5398', pics] = process.argv.slice(2)
if (pics) mkdirSync(pics, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const BLOCKED = "That video can't be played here. Its words go on without sound."
const NO = 'This feature is not available on Mac yet'
const b = await webkit.launch()
const words = SONGS.map((s, k) => [`lrclib:v3:yt:${s.videoId}`, { at: 4e12, record: { id: 1, trackName: s.title, artistName: s.artist, albumName: '', duration: s.durationMs / 1000, instrumental: false, plainLyrics: null, syncedLyrics: Array.from({ length: 34 }, (_, i) => `[${String(Math.floor(i / 10)).padStart(2, '0')}:${String((i % 10) * 6).padStart(2, '0')}.00]${k ? 'Kettle' : 'Lantern'} ${i + 1} drifts over the yard`).join('\n') } }])
async function party(name, hostOs, guestOs, kind = 'good') {
  console.log(`--- ${name}`)
  const ctx = await b.newContext({ viewport: { width: 1100, height: 750 } }), player = await macPlayer(new URL(url).origin, kind === 'blocked' ? 'good' : kind), errs = [], T = (m) => `${name}: ${m}`; await silent(ctx)
  const open = async (os, who, skew) => {
    const p = await ctx.newPage(); p.on('pageerror', (e) => /AudioContext/.test(e.message) || errs.push(`${who}: ${e.message}`)); await p.route(/__nowplaying/, (r) => r.abort())
    if (os === 'mac' && kind === 'blocked') { await p.route(/youtube\.com\/iframe_api/, (r) => r.fulfill({ contentType: 'text/javascript', body: REFUSES })); await p.addInitScript(() => { window.__n = 0; addEventListener('message', (e) => { if (e.data?.asked) window.__n++ }) }) }
    if (os === 'mac') await p.addInitScript(macShell, { url: player.url, token: player.token })
    await p.addInitScript(([skew]) => {
      const real = Date.now.bind(Date); Date.now = () => real() + skew; window.__real = real // the whole computer is wrong, its frames too
      if (window.top !== window) return
      window.__hibiqRoomNet = { latency: [30, 120], loss: 0.02 }; Document.prototype.hasFocus = () => true
      localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 7 })); localStorage.setItem('hibiq.welcomed', '1')
      const mine = crypto.randomUUID(), get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'hibiq.room-id' ? mine : get.call(this, k) }
    }, [skew])
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 }); await p.waitForFunction(() => window.__room && window.__hibiqSearch, null, { timeout: 60000 })
    await p.evaluate((all) => new Promise((done) => { const o = indexedDB.open('keyval-store'); o.onupgradeneeded = () => o.result.createObjectStore('keyval'); o.onsuccess = () => { const t = o.result.transaction('keyval', 'readwrite'); for (const [k, v] of all) t.objectStore('keyval').put(v, k); t.oncomplete = () => done(o.result.close()) } }), words)
    return p
  }
  const room = (p, f, ...a) => p.evaluate(async ([f, a]) => { const r = await import('/src/core/room.ts'); await r[f](...a); return r.useRoom.getState().code }, [f, a])
  const me = (n) => ({ name: n, hamster: 'blank', backdrop: 'sunny' })
  const st = (p) => p.evaluate(() => { const r = window.__room.getState(), q = window.__hibiqProbe(), s = window.__hibiqSearchPlayer.getState(); return { room: r.status, n: r.members.length, mode: q.mode, title: q.title, playing: q.playing, lyrics: q.lyrics, at: q.position, now: window.__real(), drift: r.driftMs, offer: r.mismatch?.title ?? null, queue: r.queue.map((x) => x.title), err: s.error, comments: r.feed.comments.map((c) => `${c.author}: ${c.text}`), requests: r.requests.map((x) => x.title), reacts: r.reactions.map((x) => x.emoji), names: r.members.map((m) => `${m.name}/${m.role}`) } })
  const until = async (p, f, ms = 25000) => { const end = Date.now() + ms; for (;;) { const s = await st(p); if (f(s)) return s; if (Date.now() > end) return null; await p.waitForTimeout(200) } }
  const apart = async (a, z) => { const r = []; for (let i = 0; i < 16; i++) { const [x, y] = await Promise.all([a, z].map((p) => p.evaluate(() => [window.__hibiqProbe().position, window.__real()]))); r.push(Math.abs(x[0] - x[1] - (y[0] - y[1]))); await a.waitForTimeout(200) } return r.sort((x, y) => x - y)[8] }
  // what each player says of itself, and whether every frame has the clock of its computer
  const inside = async (p) => JSON.stringify([await p.evaluate(() => { const v = window.__hibiqSearch.active(), r = window.__room.getState(), s = window.__hibiqSearchPlayer.getState(), y = window.__room.sync(); return { pos: Math.round(window.__hibiqProbe().position), raw: v.getCurrentTime() * 1000, age: v.now && performance.now() - v.now.at, state: v.getPlayerState(), speed: v.getPlaybackRate(), loading: s.loading, playing: s.playing, drift: r.driftMs, rate: y.rate, stats: y.stats, tl: y.tl, offset: y.offset } }), await Promise.all(p.frames().map((f) => f.evaluate(() => [location.host, window.__real ? Date.now() - window.__real() : 'none', document.querySelector('video')?.currentTime]).catch(() => 'gone')))])
  // YouTube takes speeds of 0.95, 1 and 1.05 only, so two players close in slowly: how far apart once settled, and after how long
  const settle = async (a, z, limit, ms = 45000) => { const t = Date.now(); let best = Infinity; while (Date.now() - t < ms) { const d = await apart(a, z); best = Math.min(best, d); if (d < limit) return { ok: true, say: `${d.toFixed(0)} ms, ${((Date.now() - t) / 1000).toFixed(0)} s on` } } return { ok: false, say: `never under ${limit} ms, best ${best.toFixed(0)}; host ${await inside(a)}; guest ${await inside(z)}` } }
  const LIMIT = 150
  const shot = (p, n) => pics && p.screenshot({ path: `${pics}/room-${name.replace(/\W+/g, '-')}-${n}.png` })
  try {
    const host = await open(hostOs, 'host', 7 * 60_000), guest = await open(guestOs, 'guest', -4 * 60_000)
    await host.evaluate((s) => { window.__hibiqSearch.playNow(s[0]); window.__hibiqSearch.addToQueue(s[1]) }, SONGS)
    const heard = setInterval(() => void loud(...ctx.pages()).then((n) => n && ok(false, T(`${n} could be heard`))), 500); ctx.on('close', () => clearInterval(heard))
    ok(await until(host, (s) => s.playing && s.at > 1000), T('the host plays a YouTube song'))
    const code = await room(host, 'createRoom', 'Hoster', me('Hoster')); await room(guest, 'joinRoom', code, 'Guesty', me('Guesty'))
    ok(await until(guest, (s) => s.room === 'live' && s.n === 2), T('the guest is in, late'))
    const offer = await guest.getByRole('button', { name: 'Play here, in sync' }).waitFor({ timeout: 6000 }).then(() => true, () => false); await shot(guest, 'joined')
    if (guestOs === 'mac') ok(offer, T('a guest with nothing playing is offered the song'))
    if (offer) await guest.getByRole('button', { name: 'Play here, in sync' }).click(); else await room(guest, 'followHere')
    const told = kind === 'refused' ? NO : BLOCKED, quiet = kind !== 'good'
    if (quiet) {
      ok(await guest.getByText(told).first().waitFor({ timeout: 25000 }).then(() => true, () => false), T('the guest is told in plain words'))
      const s = await until(guest, (s) => s.mode === 'mix' && s.playing && s.title === SONGS[0].title && s.lyrics === 'ready')
      ok(s && !s.err && (kind === 'blocked' || !(await guest.locator('.yt-screen iframe').count())), T(`and follows the words without sound ${JSON.stringify(s ?? await st(guest))}`))
    } else ok(await until(guest, (s) => s.playing && s.title === SONGS[0].title && s.at > 1000), T(`the guest plays it too ${JSON.stringify(await st(guest))}`))
    let d = await settle(host, guest, LIMIT); await shot(guest, 'plays'); ok(d.ok, T(`in time (${d.say})`))
    await room(host, 'roomControl', { cmd: 'pause' }); await guest.waitForTimeout(2500); let [h, g] = await Promise.all([st(host), st(guest)])
    ok(!h.playing && !g.playing && Math.abs(h.at - g.at) < 300, T(`the host pauses both (${(g.at - h.at).toFixed(0)} ms)`))
    await room(host, 'setOpen', true); await guest.waitForTimeout(500); await room(guest, 'roomControl', { cmd: 'seek', ms: 90000 }); await room(guest, 'roomControl', { cmd: 'play' }); const jumped = await until(host, (s) => s.playing && s.at > 91000 && s.at < 110000, 15000); d = await settle(host, guest, LIMIT)
    ok(jumped && d.ok, T(`the guest jumps to 90 s and plays, for both (${d.say})`))
    await room(guest, 'roomComment', 'a|b', 0, '', 'hello from the guest', 1); await room(host, 'roomComment', 'a|b', 0, '', 'hello from the host', 1); await room(guest, 'requestSong', 'Pell Quarrow', 'Nobbin Tweezle'); await room(guest, 'react', '🔥'); await room(guest, 'roomRename', 'Renamed')
    const both = ['hello from the guest', 'hello from the host'] // (the guest's name may have changed already)
    ok(await until(host, (s) => s.reacts.includes('🔥'), 3500), T('a reaction arrives'))
    for (const [p, w] of [[host, 'host'], [guest, 'guest']]) { const s = await until(p, (s) => both.every((c) => s.comments.some((x) => x.endsWith(c))) && s.requests.includes('Pell Quarrow') && s.names.includes('Renamed/member') && s.queue[0] === SONGS[1].title, 8000); ok(s, T(`${w}: comments, the request, the new name and the queue ${s ? '' : JSON.stringify(await st(p))}`)) }
    await guest.evaluate(() => { window.__hibiqRoomNet.down = true }); await room(host, 'roomControl', { cmd: 'seek', ms: 30000 }); await host.waitForTimeout(6000); await guest.evaluate(() => { window.__hibiqRoomNet.down = false }); const back = await until(guest, (s) => s.room === 'live', 20000); d = await settle(host, guest, LIMIT); ok(back && d.ok, T(`back in time after a dropped line (${d.say})`))
    await room(host, 'roomControl', { cmd: 'next' }); const nx = await until(guest, (s) => s.title === SONGS[1].title && s.playing && s.at > 1000); d = await settle(host, guest, LIMIT); h = await st(host)
    ok(nx && h.title === SONGS[1].title && d.ok, T(`the next song starts for both (${d.say})`)); await shot(guest, 'next')
    if (kind === 'blocked') { const n = await guest.evaluate(() => window.__n), e = (await st(guest)).err; ok(n >= 2 && n <= 4 && !e, T(`YouTube is asked again for the next song, and not over and over (${n}, ${e})`)) }
    await room(guest, 'leaveRoom'); await guest.waitForTimeout(800); g = await st(guest); ok(g.room === 'idle' && (!quiet || g.mode === 'none'), T(`the guest leaves cleanly (${g.mode})`))
    ok(!errs.length, T(`no page errors ${errs.slice(0, 3).join(' | ')}`))
  } catch (e) { ok(false, T(e.message.split('\n').slice(0, 3).join(' '))) }
  await ctx.close(); player.close()
}
const only = process.env.ONLY
if (!only || only === '1') await party('Windows host, Mac guest', 'win', 'mac')
if (!only || only === '2') await party('Mac host, Windows guest', 'mac', 'win')
if (!only || only === '3') await party('Windows host, refused Mac guest', 'win', 'mac', 'refused')
if (!only || only === '4') await party('Windows host, Mac guest whose videos are refused', 'win', 'mac', 'blocked')
// for the numbers only: how the same goes without a Mac
if (only === '0') await party('Windows host, Windows guest', 'win', 'win')
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
