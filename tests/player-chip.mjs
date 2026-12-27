// The source tag beside the lyric tag ("YouTube", "Spotify") is a button: hover or Tab shows the refresh on top of
// it, a press looks again at which player is playing and follows it. The Windows media controls are a fake
// window.hibiq here (a replayed old line, then a 2 s heartbeat), so no real player is ever read or touched.
//   node tests/player-chip.mjs http://127.0.0.1:5362 [outdir]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.20/player-chip'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

const fake = () => {
  const f = (window.__fake = { apps: [], pin: null, cmds: [], subs: new Set(), last: null })
  // like smtc.rs pick(): a pinned app while it plays, else the first one playing, else the one followed before
  const pick = () => f.apps.find((a) => a.id === f.pin && a.playing) ?? f.apps.find((a) => a.playing) ?? f.apps.find((a) => a.id === f.cur) ?? f.apps[0]
  const line = () => {
    const a = pick()
    f.cur = a?.id
    return JSON.stringify(a ? { ok: true, app: true, appId: a.id, appName: a.name, title: a.title, artist: 'Test Artist', album: 'Test Album', playing: a.playing, positionMs: 1000, durationMs: 200000, updatedAt: Date.now(), now: Date.now(), playingApps: f.apps.filter((x) => x.playing).length, controls: { play: true, pause: true } } : { ok: true, app: false, now: Date.now() })
  }
  f.emit = () => { f.last = line(); f.subs.forEach((cb) => cb(f.last)) }
  setInterval(f.emit, 2000)
  const own = {
    shell: true,
    displayInfo: async () => null,
    packs: undefined, // no downloadable style packs in this shell
    // a new listener hears the last line again first, however old it is
    onNowPlaying: (cb) => { f.subs.add(cb); if (f.last) cb(f.last); return () => f.subs.delete(cb) },
    command: async (c) => {
      f.cmds.push(c.cmd)
      if (c.cmd === 'repick') {
        const on = [...new Set(f.apps.filter((a) => a.playing).map((a) => a.id))]
        if (on.length < 2) return true
        f.pin = on[(on.indexOf(f.cur) + 1) % on.length]
        setTimeout(f.emit, 60)
      }
      return true
    },
  }
  const any = new Proxy(function () {}, { get: (_, k) => (k === 'then' || typeof k === 'symbol' ? undefined : any), apply: () => any })
  window.hibiq = new Proxy(own, { get: (t, k) => (k in t ? t[k] : any) })
}

const b = await chromium.launch({ args: ['--mute-audio'] })
for (const [w, h] of [[800, 700], [1153, 800], [1600, 900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)))
  // a crash caught by the app's error screen only reaches the console
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.args().length > 1 ? 'console: ' + m.args().map((x) => String(x)).join(' ').slice(0, 600) : m.text().slice(0, 300)))
  // nothing outside answers (covers), and the dev server's own bridge is never reached
  await p.route((u) => u.pathname.startsWith('/__nowplaying') || !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort())
  // LRCLIB answers every song with a made-up synced sheet, so the lyric tag says "Line synced" as it usually does
  await p.route(/lrclib\.net\/api\/search/, (r) => {
    const q = new URL(r.request().url()).searchParams
    const synced = Array.from({ length: 20 }, (_, i) => `[00:${String(2 + i * 2).padStart(2, '0')}.00]made up line ${i}`).join('\n')
    r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ id: 1, trackName: q.get('track_name') ?? q.get('q') ?? '', artistName: q.get('artist_name') ?? 'Test Artist', albumName: '', duration: 200, instrumental: false, plainLyrics: 'x', syncedLyrics: synced }]) })
  })
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off', startupIntro: false }, version: 6 })) })
  await p.addInitScript(fake)
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await p.waitForFunction(() => window.__playback, null, { timeout: 60000 })
  await p.waitForTimeout(1500)
  // HibiQ's own player (a stand-in for its YouTube player): paused, with a song loaded
  await p.evaluate(async () => {
    const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/core\/session\.ts/.test(n)).pop() ?? '/src/core/session.ts'
    const s = await import(u)
    window.__own = { playing: false, toggles: 0 }
    const t0 = performance.now()
    s.startExternal({ track: { id: 'yt:test-own', title: 'Own Song', artist: 'Own Artist', album: '', durationMs: 200000 }, position: () => performance.now() - t0, playing: () => window.__own.playing, toggle: () => { window.__own.playing = !window.__own.playing; window.__own.toggles++ }, seek: () => {} })
  })
  await p.waitForTimeout(2500)
  await p.mouse.move(w / 2, h - 40); await p.waitForTimeout(600) // the controls hide when idle
  const tag = p.locator('.pc-tag')
  const tag1 = await tag.count()
  if (w < 900) {
    // a narrow bar shows the song and the buttons only: neither tag is there, nothing is left behind to focus
    ok((await p.locator('.transport.compact').count()) === 1 && tag1 === 0 && (await p.locator('.rc-tag').count()) === 0, `${w}: a narrow bar has no tags (the + menu has Re-check)`)
    await p.screenshot({ path: `${out}/${w}-rest.png` })
    ok(errs.length === 0, `${w}: no page errors ${errs.join(' | ')}`)
    await p.close()
    continue
  }
  const clip = { x: 0, y: h - 170, width: Math.min(w, 760), height: 170 }
  const face = async () => (await p.locator('.pc-face').textContent()).trim()
  // the answer's words, measured on their own, against the room they have (waits out the tag widening)
  const whole = async () => { await p.waitForTimeout(400); return p.locator('.pc-t').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().width <= e.getBoundingClientRect().width + 0.01 }) }
  const see = (q) => p.locator(q).evaluate((e) => +getComputedStyle(e).opacity)
  // where the row has no room for both words (1153), the source tag at rest is just its refresh arrow
  const small = tag1 === 1 && (await tag.evaluate((e) => e.getBoundingClientRect().width < 24))
  const label = tag1 ? await tag.getAttribute('aria-label') : ''
  ok(tag1 === 1 && (small ? label === 'YouTube. Check which player is playing' && /^YouTube/.test(await tag.getAttribute('title')) : (await face()) === 'YouTube'), `${w}: the source tag is a button that says where the music comes from (${small ? `arrow only, named in its label and tooltip; row ${Math.round((await p.locator('.dock-source').boundingBox()).width)} px` : await face()})`)
  const [a, s] = [await p.locator('.rc-tag').boundingBox(), await tag.boundingBox()]
  const seek = await p.locator('.transport-seek').boundingBox()
  ok(a && s && Math.abs(a.y - s.y) < 1 && (s.x >= a.x + a.width || s.x + s.width <= a.x), `${w}: beside the lyric tag on the same line, not over it`)
  ok(s.x + s.width <= seek.x + 1 || s.y + s.height <= seek.y, `${w}: clear of the seek line`)
  const lyr = await p.locator('.rc-tag .tp-lyr-t').evaluate((e) => [e.textContent, e.scrollWidth <= e.clientWidth + 1])
  ok(lyr[0] === 'Line synced' && lyr[1], `${w}: the lyric tag still reads in full ("${lyr[0]}"${lyr[1] ? '' : `, cut off; row ${Math.round((await p.locator('.dock-source').boundingBox()).width)} px`})`)
  ok(Math.round(s.height) === Math.round(a.height) && (await tag.evaluate((e) => getComputedStyle(e).fontSize)) === (await p.locator('.rc-tag').evaluate((e) => getComputedStyle(e).fontSize)), `${w}: same height and type as the lyric tag`)
  await p.screenshot({ path: `${out}/${w}-rest.png`, clip })
  const box = JSON.stringify(await tag.boundingBox())
  await tag.hover(); await p.waitForTimeout(500)
  const turned = () => p.locator('.pc-mini').evaluate((e) => getComputedStyle(e).display === 'block' && parseFloat(getComputedStyle(e).rotate) > 170)
  ok(small ? await turned() : (await see('.pc-over')) === 1 && (await see('.pc-face')) === 0 && /Refresh/.test(await p.locator('.pc-over').textContent()), `${w}: hover puts the refresh on top of it${small ? ' (the arrow turns)' : ''}`)
  ok(JSON.stringify(await tag.boundingBox()) === box, `${w}: and nothing moves`)
  // the cover's words and arrow, measured on their own, against the room inside the tag
  const room = (q) => p.locator(q).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const t = e.parentElement, cs = getComputedStyle(t); return r.getBoundingClientRect().width <= t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1 })
  ok(small || await room('.pc-over'), `${w}: the refresh fits inside the tag`)
  await p.screenshot({ path: `${out}/${w}-hover.png`, clip })
  await p.locator('.rc-tag').hover(); await p.waitForTimeout(500)
  ok(await room('.rc-over'), `${w}: and the lyric tag's own refresh still fits`)
  await p.screenshot({ path: `${out}/${w}-hover-lyrics.png`, clip })
  await p.mouse.move(w / 2, h - 12)

  // 1. HibiQ's player is paused and only it is loaded: nothing plays
  await tag.click()
  ok(await tag.evaluate((e) => e.classList.contains('is-busy') && e.getAttribute('aria-busy') === 'true'), `${w}: busy while it looks`)
  await p.screenshot({ path: `${out}/${w}-busy.png`, clip })
  await p.waitForFunction(() => !document.querySelector('.pc-tag.is-busy'), null, { timeout: 8000 })
  ok((await face()) === 'All quiet' && (await tag.getAttribute('aria-label')) === 'Nothing is playing' && (await tag.evaluate((e) => e.classList.contains('is-fail'))), `${w}: nothing playing is said plainly ("${await face()}")`)
  ok((await p.locator('.dock-source [role=status]').allTextContents()).includes('Nothing is playing'), `${w}: and told to a screen reader`)
  ok(await whole(), `${w}: the words fit the tag`)
  await p.screenshot({ path: `${out}/${w}-nothing.png`, clip })
  ok(await p.evaluate(() => window.__playback.getState().mode) === 'mix', `${w}: and HibiQ stays where it was`)
  await p.waitForFunction(() => document.querySelector('.pc-tag.is-idle'), null, { timeout: 5000 })

  // 2. only HibiQ's own player plays
  await p.evaluate(() => { window.__own.playing = true })
  await p.waitForTimeout(400)
  await tag.click(); await p.waitForFunction(() => !document.querySelector('.pc-tag.is-busy'), null, { timeout: 8000 })
  ok((await face()) === 'YouTube' && (await tag.getAttribute('aria-label')) === 'Only YouTube is playing' && await p.evaluate(() => window.__playback.getState().mode) === 'mix', `${w}: only HibiQ's player plays: it stays ("${await tag.getAttribute('aria-label')}")`)
  await p.screenshot({ path: `${out}/${w}-only.png`, clip })
  await p.waitForFunction(() => document.querySelector('.pc-tag.is-idle'), null, { timeout: 5000 })

  // 3. Spotify starts while HibiQ's player plays: by keyboard this time
  await p.evaluate(() => { window.__fake.apps = [{ id: 'Spotify.exe', name: 'Spotify', title: 'Outside Song', playing: true }]; window.__fake.emit() })
  await p.waitForTimeout(300)
  let focused = false
  for (let i = 0; i < 80 && !focused; i++) {
    await p.keyboard.press('Tab')
    focused = await p.evaluate(() => document.activeElement?.classList.contains('pc-tag'))
  }
  ok(focused && (small ? await turned() : (await see('.pc-over')) === 1), `${w}: Tab reaches it and shows the refresh`)
  await p.screenshot({ path: `${out}/${w}-focus.png`, clip })
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => !document.querySelector('.pc-tag.is-busy'), null, { timeout: 8000 })
  const st = await p.evaluate(() => ({ mode: window.__playback.getState().mode, title: window.__playback.getState().track?.title, own: window.__own, last: localStorage.getItem('hibiq.lastSource'), cmds: window.__fake.cmds }))
  ok(st.mode === 'desktop' && st.title === 'Outside Song', `${w}: Enter switches to Spotify (${st.mode}, ${st.title})`)
  ok(st.own.playing === false && st.own.toggles === 1, `${w}: HibiQ's own player was paused, once`)
  ok(st.last === 'desktop', `${w}: the choice is remembered like Follow this PC`)
  ok(!st.cmds.some((c) => /play|pause|toggle|next|prev|hush|volume|mute/.test(c)), `${w}: Spotify itself was not touched (${st.cmds.join() || 'no commands'})`)
  ok((await face()) === 'Spotify' && (await tag.getAttribute('aria-label')) === 'Now following Spotify' && (await tag.getAttribute('title')) === 'Now following Spotify', `${w}: says so ("${await face()}")`)
  ok(await whole(), `${w}: and the name fits the tag`)
  await p.screenshot({ path: `${out}/${w}-switched.png`, clip })
  await p.waitForFunction(() => document.querySelector('.pc-tag.is-idle'), null, { timeout: 5000 })
  ok(small ? (await tag.getAttribute('aria-label')).startsWith('Spotify.') : (await face()) === 'Spotify', `${w}: then names Spotify`)

  // 4. a second app plays too: a press moves to it
  await p.evaluate(() => { window.__fake.apps.push({ id: 'chrome', name: 'Chrome', title: 'Browser Song', playing: true }); window.__fake.emit() })
  await p.waitForTimeout(300)
  await tag.click(); await p.waitForFunction(() => !document.querySelector('.pc-tag.is-busy'), null, { timeout: 8000 })
  ok((await face()) === 'Chrome' && (await tag.getAttribute('aria-label')) === 'Now following Chrome' && await p.evaluate(() => window.__fake.cmds.filter((c) => c === 'repick').length) === 1, `${w}: two apps playing: on to the next one ("${await face()}")`)
  await p.waitForTimeout(700)
  ok(await p.evaluate(() => window.__playback.getState().track?.title) === 'Browser Song', `${w}: and its song shows`)
  ok(await whole(), `${w}: Chrome fits the tag`)
  await p.screenshot({ path: `${out}/${w}-next.png`, clip })
  await p.waitForFunction(() => document.querySelector('.pc-tag.is-idle'), null, { timeout: 5000 })

  // 5. Chrome stops: one app left
  await p.evaluate(() => { window.__fake.apps[1].playing = false; window.__fake.emit() })
  await p.waitForTimeout(300)
  await tag.click(); await p.waitForFunction(() => !document.querySelector('.pc-tag.is-busy'), null, { timeout: 8000 })
  ok((await face()) === 'Spotify' && (await tag.getAttribute('aria-label')) === 'Only Spotify is playing' && await p.evaluate(() => window.__fake.cmds.filter((c) => c === 'repick').length) === 1, `${w}: one app playing: stays and says so ("${await face()}")`)
  await p.waitForTimeout(700)
  ok(await p.evaluate(() => window.__playback.getState().track?.title) === 'Outside Song', `${w}: showing the app that plays`)
  ok(errs.length === 0, `${w}: no page errors ${errs.join(' | ')}`)
  await p.close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
