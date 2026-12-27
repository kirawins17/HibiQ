// The ad break: the start page carries the Space tip itself, so nothing lies on its words or buttons; over a
// song the notice explains the ad, clear of the top bar, the Q and the player.
//   node tests/ad-break.mjs [url] [picture folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:5341', pics = 'reference/ad-break'] = process.argv.slice(2)
mkdirSync(pics, { recursive: true })
const SIZES = [[1920, 1072], [1280, 800], [900, 700], [600, 900], [1000, 560]]
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const errs = []

/** a page that follows a made-up player: say(message) is what Windows would report */
async function open(width, height, player = 'bar') {
  const p = await (await b.newContext({ viewport: { width, height } })).newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.route(/lrclib\.net|itunes\.apple|deezer/, (r) => r.abort())
  await p.addInitScript((player) => {
    if (parent !== window) return
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, player }, version: 6 }))
    localStorage.setItem('hibiq.lastSource', 'desktop')
    const Real = window.EventSource
    const all = []
    window.EventSource = function (u) {
      if (!String(u).includes('__nowplaying')) return new Real(u)
      const es = { close() {} }
      all.push(es)
      return es
    }
    window.__say = (m) => all.forEach((es) => es.onmessage?.({ data: JSON.stringify(m) }))
  }, player)
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
  return p
}
const media = (title, artist = '', album = '') => ({ ok: true, app: true, appId: 'Spotify.exe', appName: 'Spotify', title, artist, album, playing: true, positionMs: 1000, durationMs: 30000, updatedAt: Date.now(), controls: { next: !!album } })
const say = async (p, m) => { await p.evaluate((m) => window.__say(m), m); await p.mouse.move(300, 200); await p.mouse.move(320, 210, { steps: 3 }); await p.waitForTimeout(1300) }
const AD = () => media('Advertisement')

/** every shown element of each kind, as boxes; words are measured by their own ink, not their block */
const boxes = (p, qs) => p.evaluate((qs) => qs.flatMap((q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => {
  const range = document.createRange()
  range.selectNodeContents(e)
  const r = (e.matches('p') ? range : e).getBoundingClientRect()
  return { q, l: r.left, t: r.top, r: r.right, b: r.bottom }
})), qs)
const hit = (a, c) => a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1
const clashes = (as, cs) => as.flatMap((a) => cs.filter((c) => hit(a, c)).map((c) => `${a.q} on ${c.q}`))
const inside = (as, w, h) => as.every((a) => a.l >= 0 && a.t >= 0 && a.r <= w && a.b <= h)
const PAGE = ['.status-big', '.status-sub', '.status-actions .gl-btn']
const CHROME = ['.dock-nav', '.qdial', '.transport', '.retro-deck', '.circle-player']
const isOpen = (p) => p.evaluate(() => { const l = document.querySelector('.game-layer'); return !!l && !l.inert })

await Promise.all(SIZES.map(async ([w, h]) => {
  const at = `${w}x${h}`
  const p = await open(w, h)
  await say(p, media('Song One', 'Somebody', 'Album'))
  await say(p, AD())
  await p.screenshot({ path: `${pics}/start-${at}.png` })
  const page = await boxes(p, PAGE), chrome = await boxes(p, CHROME), pill = await boxes(p, ['.game-prompt'])
  ok(page.length === 4 && ['.dock-nav', '.qdial'].every((q) => chrome.some((c) => c.q === q)), `${at}: headline, tip, two buttons, top bar and Q are all there (${page.length})`)
  const lies = [...clashes(pill, [...page, ...chrome]), ...clashes(page, chrome)]
  ok(!lies.length && inside(page, w, h), `${at}: nothing covers anything ${lies.join(', ')}`)
  const said = await p.locator('body').innerText()
  ok((said.match(/ad break/gi) ?? []).length === 1 && (said.match(/press space/gi) ?? []).length === 1, `${at}: the ad and the tip are each said once`)
  await say(p, media('Song Two', 'Somebody', 'Album'))
  ok(!/ad break|press space/i.test(await p.locator('body').innerText()), `${at}: gone with the next song`)
  await p.close()
}))

// the start page's keys and buttons
await Promise.all([
  ['Space', (p) => p.keyboard.press('Space')],
  ['Quick flight', (p) => p.getByRole('button', { name: 'Quick flight' }).click({ timeout: 5000 })],
].map(async ([name, act]) => {
  const p = await open(1280, 800)
  await say(p, AD())
  await act(p).catch(() => {})
  await p.waitForTimeout(900)
  ok(await isOpen(p), `${name} opens the game`)
  await say(p, media('Song Two', 'Somebody', 'Album'))
  ok(!await isOpen(p), `${name}: the next song puts it away`)
  await p.close()
}).concat([['All options', 'none']].map(async ([name, mode]) => {
  const p = await open(1280, 800)
  await say(p, AD())
  await p.getByRole('button', { name, exact: true }).click({ timeout: 5000 }).catch(() => {})
  await p.waitForTimeout(500)
  const s = await p.evaluate(() => { const { mode, ad } = window.__playback.getState(); return { mode, ad } })
  ok(s.mode === mode && !s.ad, `${name} works during an ad (${s.mode})`)
  await p.close()
})))

// over a song
await Promise.all(['bar', 'circle', 'retro'].map(async (player) => {
  const p = await open(1280, 800, player)
  await p.evaluate(async () => (await import(performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/core/session.ts')))).startDemo())
  for (const [w, h] of SIZES) {
    const at = `${player} ${w}x${h}`
    await p.setViewportSize({ width: w, height: h })
    await p.waitForTimeout(1000)
    await p.evaluate(() => window.__playback.setState({ ad: true }))
    await p.mouse.move(300, 200); await p.mouse.move(320, 210, { steps: 3 }); await p.waitForTimeout(1300)
    await p.screenshot({ path: `${pics}/song-${at.replace(' ', '-')}.png` })
    const pill = await boxes(p, ['.game-prompt']), chrome = await boxes(p, CHROME)
    const lies = clashes(pill, chrome)
    ok(pill.length === 1 && chrome.length >= 3 && inside(pill, w, h) && !lies.length, `over a song, ${at}: one notice, clear of ${chrome.map((c) => c.q).join(' ')} ${lies.join(', ')}`)
    ok(/Lyrics come back with the next song/.test(await p.locator('.game-prompt').innerText()), `over a song, ${at}: it explains the ad`)
    await p.evaluate(() => window.__playback.setState({ ad: false }));
    ok(await p.locator('.game-prompt').waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false), `over a song, ${at}: gone when the ad ends`)
  }
  await p.close()
}))
ok(!errs.length, `no page errors ${[...new Set(errs)].join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
