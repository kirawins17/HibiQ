// The circle player: glass on every button, Now Playing and what fans out behind it, the weather, and all of it gone
// when nobody is there. Also the contrast of its words and icons at the worst spot, over dark, bright and busy styles.
//   node tests/circle-player.mjs [url] [picture folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { boot, play } from './kulosa-lib.mjs'
const [url = 'http://127.0.0.1:5341', pics = 'reference/circle-027/check'] = process.argv.slice(2)
mkdirSync(pics, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const SONG = { id: 'test:circle', title: 'Paper Boats', artist: 'Lumo', album: 'Test', durationMs: 150_000, artUrl: '/thumbs/paint.webp' }

async function open(w, h, { state = {}, place = 'Toronto', noWeather = false, ctx = {}, song = SONG } = {}) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, ...ctx })).newPage()
  p.errs = []; p.lrclib = 0
  p.on('pageerror', (e) => p.errs.push(e.message))
  await p.route(/^https:/, (r) => {
    const u = r.request().url()
    if (/geocoding-api/.test(u)) return r.fulfill({ json: noWeather ? { results: [] } : { results: [{ name: place, latitude: 1, longitude: 1 }] } })
    if (/api\.open-meteo/.test(u)) return r.fulfill({ json: { current: { temperature_2m: -12.4, weather_code: 3, is_day: 1 } } })
    if (/lrclib/.test(u)) { p.lrclib++; return r.fulfill({ status: 404, json: {} }) }
    return r.abort()
  })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((state) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, player: 'circle', autoHide: true, weatherCity: 'Toronto', lowPower: 'off', style: 'karaoke', ...state }, version: 6 })), state)
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await p.waitForFunction(() => window.__playback, null, { timeout: 60000 })
  await wait(1500); await boot(p)
  await play(p, song, 40)
  await p.evaluate(async () => {
    const mod = (s) => import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => n.includes(s)))
    window.__mod = mod
    ;(await mod('/src/ui/search/player.ts')).usePlayer.setState({ active: true, index: 0, queue: ['aurora', 'neon', 'koi', 'drive', 'paint'].map((n, i) => ({ videoId: `test${i}`, title: `Test song ${i} ${n}`, artist: 'Test artist', rawTitle: n, channel: 'x', thumb: `/thumbs/${n}.webp`, durationMs: 200000 })) })
    window.__playback.getState().set({ mode: 'mix' })
  })
  await p.mouse.move(w - 90, 200); await p.mouse.move(w - 60, 220, { steps: 3 }); await wait(1800)
  return p
}
const nudge = async (p) => { const v = p.viewportSize(); await p.mouse.move(v.width - 90, 200); await p.mouse.move(v.width - 60, 220, { steps: 3 }) }

async function layout(w, h) {
  const at = `${w}x${h}`, p = await open(w, h)
  const rest = await p.evaluate(() => {
    const safe = innerHeight - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-safe'))
    const all = [...document.querySelectorAll('.cp-disc, .cp-now, .cp-btn, .cp-weather')].filter((e) => e.checkVisibility()).map((e) => ({ c: e.className.split(' ').slice(0, 3).join('.'), r: e.getBoundingClientRect(), bend: 'bend' in e.dataset }))
    return { high: all.filter((x) => x.r.top < safe - 1 || x.r.left < -60 || x.r.right > innerWidth).map((x) => x.c), small: all.filter((x) => x.r.width < 44 || x.r.height < 44).map((x) => x.c), flat: all.filter((x) => !x.c.includes('disc') && !x.bend).map((x) => x.c), n: all.length }
  })
  ok(!rest.high.length && !rest.small.length && !rest.flat.length, `${at}: at rest all in the free strip, 44 px or more, and bending ${JSON.stringify(rest)}`)
  const clash = () => p.evaluate(() => {
    // turned pieces: their own corners, not their upright boxes
    const quad = (e) => { const w = e.offsetWidth, h = e.offsetHeight, k = e.matches('.cp-item') ? 4 : 0, m = new DOMMatrix(getComputedStyle(e).transform), o = e.offsetParent.getBoundingClientRect(); return [[0, k], [w, k], [w, h - k], [0, h - k]].map(([x, y]) => { const q = m.transformPoint({ x, y }); return { x: q.x + o.left + e.offsetLeft, y: q.y + o.top + e.offsetTop } }) }
    const hit = (A, B) => [A, B].every((P) => P.every((a, i) => { const c = P[(i + 1) % 4], n = { x: c.y - a.y, y: a.x - c.x }, f = (Q) => Q.map((q) => q.x * n.x + q.y * n.y), [u, v] = [f(A), f(B)], pad = 2.5 * Math.hypot(n.x, n.y); return Math.min(...u) < Math.max(...v) - pad && Math.min(...v) < Math.max(...u) - pad }))
    const vis = [...document.querySelectorAll('.cp-tuck, .cp-now, .cp-strip')].filter((e) => getComputedStyle(e).visibility === 'visible').map((e) => ({ c: e.className.split(' ')[1], t: e.textContent.slice(0, 14), q: quad(e) }))
    const out = []
    vis.forEach((a, i) => { vis.slice(i + 1).forEach((c) => hit(a.q, c.q) && out.push(`${a.t} x ${c.t}`)); if (a.q.some((q) => q.x < 0 || q.x > innerWidth || q.y > innerHeight || q.y < 0)) out.push(`${a.t} off screen`) })
    const wx = document.querySelector('.cp-weather')?.getBoundingClientRect()
    if (wx?.width) vis.forEach((a) => hit(a.q, [{ x: wx.left, y: wx.top }, { x: wx.right, y: wx.top }, { x: wx.right, y: wx.bottom }, { x: wx.left, y: wx.bottom }]) && out.push(`${a.t} x weather`))
    return out
  })
  const d = await p.locator('.cp-disc').boundingBox()
  await p.mouse.move(d.x + d.width * .6, d.y + d.height * .4, { steps: 5 }); await wait(1300)
  let c = await clash()
  ok(!c.length, `${at}: out, nothing covers anything else ${c.join(', ')}`)
  await nudge(p); await wait(1100)
  await p.locator('.cp-now').click(); await nudge(p); await wait(1300)
  c = await clash()
  ok(!c.length && await p.locator('.cp-tuck:visible').count() === 0, `${at}: open, the queue is away and nothing covers anything ${c.join(', ')}`)
  ok(await p.evaluate(() => [...document.querySelectorAll('.cp-more button')].every((e) => e.offsetWidth >= 44 && e.offsetHeight >= 44) && document.querySelectorAll('.cp-strip[data-bend]').length === 3), `${at}: its buttons are 44 px or more, on bending glass`)
  ok(!p.errs.length, `${at}: no page errors ${p.errs.slice(0, 2)}`)
  await p.context().close()
}

async function works() {
  const p = await open(1280, 800)
  // the transport, on the demo's own clock; then a song of the queue
  await play(p, SONG, 40); await wait(300)
  await p.locator('.cp-btn.main').click(); await wait(300); ok(await p.evaluate(() => !window.__playback.getState().playing) && await p.locator('.cp-rimword').textContent() === 'Paused', 'pause: it stops and the glass says Paused')
  await p.locator('.cp-btn.main').click(); await wait(300); ok(await p.evaluate(() => window.__playback.getState().playing), 'play: it plays')
  await p.locator('.cp-btn[aria-label^=Previous]').click(); await wait(300); ok(await p.evaluate(() => window.__k.clock.position()) < 3000, 'previous: back to the start')
  await play(p, SONG, 40); await p.evaluate(() => window.__playback.getState().set({ mode: 'mix' })); await wait(300)
  await p.locator('.cp-btn[aria-label^=Next]').click(); await wait(200)
  ok(await p.evaluate(async () => (await window.__mod('/src/ui/search/player.ts')).usePlayer.getState().index) === 1, 'next: the next song')
  await play(p, SONG, 40); await p.evaluate(() => window.__playback.getState().set({ mode: 'mix' })); await nudge(p); await wait(900)
  const gone = async (how) => ok(await p.locator('.cp-more, .cp-strip').count() === 0 && await p.locator('.circle-player [role=dialog]').count() === 0, `closed by ${how}: nothing left behind`)
  const now = p.locator('.cp-now')
  await now.click(); await wait(900)
  await now.click(); await wait(300); await gone('pressing the glass again')
  await nudge(p); await wait(1100)
  await now.click(); await wait(900); await p.mouse.click(900, 300); await wait(300); await gone('a press outside')
  // the keyboard
  await now.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await wait(800)
  ok(await p.evaluate(() => document.activeElement.textContent) === 'Refresh lyrics', 'keyboard: Enter opens it on its first button')
  const names = []
  for (let i = 0; i < 8; i++) { names.push(await p.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent)); await p.keyboard.press('Tab') }
  ok(new Set(names).size === 8 && /Bar player/.test(names[7]), `keyboard: Tab goes through all eight (${names.join(', ')})`)
  await p.locator('.cp-strip button').first().focus(); await p.keyboard.press('Escape'); await wait(400)
  ok(await p.evaluate(() => document.activeElement.classList.contains('cp-now') && !document.querySelector('.menu-reveal.open')), 'keyboard: Esc closes it, the focus is back on the glass and the menu stays shut')
  await gone('Esc')
  // what the buttons do
  await p.mouse.click(900, 300); await wait(900)
  await now.click(); await wait(900); await nudge(p)
  const off = () => p.evaluate(async () => (await window.__mod('/src/state/settings.ts')).useSettings.getState().offsets['test:circle'] ?? 0)
  if (await p.evaluate(() => window.__playback.getState().track?.id) !== 'test:circle') { await play(p, SONG, 40); await wait(500) } // the song of the Next step can take over late
  await p.getByRole('button', { name: /^Lyrics later/ }).click(); ok(await off() === 250 && /\+0\.25 s/.test(await p.locator('.cp-nudge').innerText()), 'later: 250 ms, and it says so')
  await p.getByRole('button', { name: /^Lyrics earlier/ }).click(); await p.getByRole('button', { name: /^Lyrics earlier/ }).click(); ok(await off() === -250, 'earlier: 250 ms back')
  await p.locator('.cp-strip button[aria-label="Like this song"]').click(); ok(await p.locator('.cp-strip button[aria-label="Like this song"][aria-pressed=true]').innerText() === 'Liked', 'like: it is liked')
  await p.locator('.cp-strip button[aria-label="Like this song"]').click(); ok(await p.locator('.cp-strip button[aria-label="Like this song"][aria-pressed=false]').innerText() === 'Like', 'like: and not any more')
  // a song the app itself follows, so there is something to look up
  await p.evaluate(async () => { let on = true; (await window.__mod('/src/core/session.ts')).startExternal({ track: { id: 'test:real', title: 'Glass Harbour', artist: 'Lumo', album: 'Test', durationMs: 150000 }, position: () => 20000, playing: () => on, toggle() { on = !on }, seek() {} }) })
  await wait(5000)
  if (!await p.locator('.cp-more').count()) { await now.click(); await wait(900) }
  let n = p.lrclib
  await p.getByRole('button', { name: /^Refresh lyrics/ }).click(); await wait(2500)
  ok(p.lrclib > n && /None found|Updated/.test(await p.locator('.cp-strip button').first().innerText()), `refresh lyrics: it asked again (${p.lrclib - n} requests) and says how it went`)
  n = p.lrclib
  await p.getByRole('button', { name: /^Refresh cover/ }).click(); await wait(2500)
  ok(p.lrclib - n === 0 && /None found|Updated/.test(await p.locator('.cp-strip button').nth(1).innerText()), `refresh cover: only the cover (${p.lrclib - n} lyric requests), and it says how it went`)
  await p.getByRole('button', { name: 'Show the cover' }).click(); await wait(1700)
  ok(await p.locator('.album-view').count() === 1, 'show the cover: the album is open'); await gone('showing the cover')
  await p.keyboard.press('v'); await nudge(p); await wait(1700)
  await play(p, SONG, 40); await p.evaluate(() => window.__playback.getState().set({ mode: 'mix' })); await wait(500)
  await play(p, SONG, 40); await wait(300)
  await nudge(p); await p.locator('.cp-disc').click({ position: { x: 40, y: 40 } }); await wait(1500); ok(await p.locator('.album-view').count() === 1, 'the record opens the album')
  await p.keyboard.press('v'); await nudge(p); await wait(1500)
  // nobody there
  const seen = () => p.evaluate(() => [...document.querySelectorAll('.circle-player, .cp-rec, .cp-now, .cp-btn, .cp-weather')].map((e) => +getComputedStyle(e).opacity).reduce((a, v) => Math.max(a, v), 0))
  await nudge(p); await wait(4400)
  ok(await seen() === 0, 'idle: every piece and the whole are at opacity 0')
  ok(await p.evaluate(() => { const r = document.querySelector('.cp-btn.main').getBoundingClientRect(); return !document.elementFromPoint(r.x + 20, r.y + 20)?.closest('.circle-player') && getComputedStyle(document.querySelector('.cp-plate')).animationPlayState === 'paused' }), 'idle: nothing to press, the record stands')
  await nudge(p); await wait(700); ok(await p.evaluate(() => getComputedStyle(document.querySelector('.circle-player')).opacity) === '1', 'idle: back with the mouse')
  const m = await p.locator('.cp-btn.main').boundingBox(); await p.mouse.move(m.x + 20, m.y + 20); await wait(4300)
  ok(await seen() === 1, 'the pointer resting on a button keeps it awake')
  await nudge(p); await wait(500); await now.click(); await wait(500); await nudge(p); await wait(4300)
  ok(await seen() === 1 && await p.locator('.cp-more').count() === 1, 'open, it waits')
  await p.getByRole('button', { name: 'Bar player' }).click(); await wait(900); ok(await p.locator('.transport').count() === 1 && await p.locator('.circle-player').count() === 0, 'bar player: it switches')
  ok(!p.errs.length, `no page errors ${p.errs.slice(0, 2)}`)
  await p.context().close()
}

/** a cover on a coloured square with a strip under it, as Windows hands some over: only the cover is on the label; and V flies it from there */
async function cover() {
  const p = await open(1280, 800)
  const pad = await p.evaluate(async () => {
    const im = new Image(); im.src = '/thumbs/paint.webp'; await im.decode()
    const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d')
    g.fillStyle = '#c81e1e'; g.fillRect(0, 0, 300, 300); g.drawImage(im, 34, 0, 232, 232); g.fillStyle = '#fff'; g.fillRect(100, 256, 100, 24)
    return c.toDataURL('image/png')
  })
  await play(p, { ...SONG, id: 'test:padded', artUrl: pad }, 40); await nudge(p); await wait(1000)
  ok(await p.evaluate(() => /inset/.test(getComputedStyle(document.querySelector('.cp-label-art')).objectViewBox)), 'a padded cover is cut to the cover on the label')
  await p.screenshot({ path: `${pics}/label-padded.png`, clip: { x: 0, y: 640, width: 320, height: 160 } })
  await play(p, SONG, 40); await nudge(p); await wait(900)
  const film = () => p.evaluate(() => new Promise((res) => {
    const d = document.querySelector('.cp-press').getBoundingClientRect(), t0 = performance.now(), seen = []
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }))
    const f = () => { const c = document.querySelector('.av-cover')?.getBoundingClientRect(); if (c?.width) seen.push(Math.round(Math.hypot(c.x + c.width / 2 - d.x - d.width / 2, c.y + c.height / 2 - d.y - d.height / 2))); if (performance.now() - t0 < 2200) requestAnimationFrame(f); else res(seen) }
    requestAnimationFrame(f)
  }))
  const out = await film()
  ok(out[0] < 60 && out.at(-1) > 300, `V: the cover leaves from the record (${out[0]} px from it, ends ${out.at(-1)} px away)`)
  await p.context().close()
}

async function songs() {
  const p = await open(1280, 800, { place: 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch' })
  for (const [n, title, artist] of [['long', 'The Very Long Evening We Spent Counting Every Window On The Harbour Road', 'Lumo, The Paper Lanterns and Friends of the Night Ferry'], ['one', 'Go', ''], ['japanese', '夜明けの紙の船と静かな港の長い長い歌のタイトル', '紙灯り'], ['arabic', 'قوارب ورقية في الميناء الهادئ عند الفجر الطويل جدا', 'لومو']]) {
    await play(p, { ...SONG, id: `test:${n}`, title, artist }, 40); await wait(700)
    const r = await p.evaluate(() => { const g = document.querySelector('.cp-now').getBoundingClientRect(), s = document.querySelector('.cp-song').getBoundingClientRect(), t = document.querySelector('.cp-song b'); return { fits: s.top >= g.top && s.bottom <= g.bottom + .5 && s.right <= g.right, long: t.classList.contains('long'), by: !!document.querySelector('.cp-by') } })
    ok(r.fits && r.by === !!artist && r.long === ['long', 'japanese', 'arabic'].includes(n), `title, ${n}: inside the glass ${JSON.stringify(r)}`)
    if (r.long) { await wait(1000 + 2600); const x = await p.evaluate(() => { const t = document.querySelector('.cp-song b'), a = t.getBoundingClientRect(), c = t.firstChild.getBoundingClientRect(); return Math.abs(getComputedStyle(t).direction === 'rtl' ? c.left - a.left : a.right - c.right) }); ok(x < 60, `title, ${n}: it travels to its end (${Math.round(x)} px short)`) }
    await nudge(p); await wait(600)
    await p.screenshot({ path: `${pics}/title-${n}.png`, clip: { x: 0, y: 660, width: 640, height: 140 } })
  }
  ok(await p.evaluate(() => { const r = document.querySelector('.cp-weather').getBoundingClientRect(); return r.right <= innerWidth - 20 && r.width <= 301 && r.height <= 61 }), 'weather: a long place name stays in its glass')
  await nudge(p); await wait(600)
  await p.screenshot({ path: `${pics}/weather-long.png`, clip: { x: 900, y: 680, width: 380, height: 120 } })
  await p.context().close()
  const e = await open(1280, 800, { noWeather: true })
  ok(/Weather unavailable/.test(await e.locator('.cp-weather').innerText()), 'weather: says when there is none')
  await e.screenshot({ path: `${pics}/weather-none.png`, clip: { x: 900, y: 680, width: 380, height: 120 } })
  await e.context().close()
  const lite = await open(1280, 800, { state: { lowPower: 'on' } })
  ok(await lite.evaluate(() => [...document.querySelectorAll('.cp-glass')].every((x) => getComputedStyle(x).backdropFilter === 'none' && !('bend' in x.dataset))), 'low power: plain pieces, no blur')
  await lite.screenshot({ path: `${pics}/low-power.png`, clip: { x: 0, y: 640, width: 640, height: 160 } })
  await lite.context().close()
  const calm = await open(1280, 800, { ctx: { reducedMotion: 'reduce' } })
  const moving = await calm.evaluate(() => document.querySelector('.circle-player').getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && a.transitionProperty !== 'stroke-dashoffset').map((a) => a.animationName ?? a.transitionProperty).join())
  ok(!moving, `reduced motion: nothing moves but the progress ring ${moving}`)
  await calm.context().close()
}

/** the lowest contrast of the words and icons: their colour against every pixel behind them */
async function contrast(style) {
  const p = await open(1280, 800, { state: { style } })
  await wait(2500)
  // the words of Now Playing are read at rest: out they lie on the same glass over a darker page, turned
  const read = async (when, skip = []) => {
    await nudge(p); await wait(700) // it hides after 3 s
    const spots = await p.evaluate((skip) => {
      const near = (e) => e.getBoundingClientRect()
      return [['.cp-song b', 4.5], ['.cp-by', 4.5], ['.cp-time', 4.5], ['.cp-weather b', 3], ['.cp-weather > span', 4.5], ['.cp-btn:not(.main) > svg:last-child', 3], ['.cp-btn.main > svg:last-child', 3], ['.cp-sky', 3], ['.cp-strip button', 4.5]].filter(([q]) => !skip.includes(q)).flatMap(([q, need]) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => { let r = near(e); if (q === '.cp-sky') r = { x: r.x + 12, y: r.y + 12, width: 22, height: 22 }; if (q === '.cp-strip button') { const k = r.width > 60 ? 68 : 18; r = { x: r.x + r.width / 2 - k / 2, y: r.y + r.height / 2 - 7, width: k, height: 14 } } if (q === '.cp-time') r = { x: r.x, y: r.y + 3, width: r.width, height: r.height - 6 }; if (q === '.cp-song b') { const s = near(e.firstChild); r = { x: r.x, y: r.y, width: Math.min(r.width, s.width), height: r.height }; r.y += 4; r.height -= 7 } return { q, need, col: getComputedStyle(e).color, x: r.x, y: r.y, w: r.width, h: r.height } }))
    }, skip)
    await p.addStyleTag({ content: '.cp-song, .cp-rimword, .cp-weather > b, .cp-weather > span > *, .cp-strip > * > *, .cp-btn > svg > *, .cp-sky > * { visibility: hidden !important }' }).then((t) => t.evaluate((e) => (e.id = 'hide-words')))
    await wait(150)
    const shot = (await p.screenshot()).toString('base64')
    await p.evaluate(() => document.getElementById('hide-words').remove())
    const worst = await p.evaluate(async ({ shot, spots }) => {
      const img = new Image(); img.src = `data:image/png;base64,${shot}`; await img.decode()
      const c = new OffscreenCanvas(img.width, img.height).getContext('2d'); c.drawImage(img, 0, 0)
      const lin = (v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, L = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b)
      const out = {}
      for (const s of spots) {
        c.fillStyle = s.col; const px = c.fillStyle; const [r, g, b] = [1, 3, 5].map((i) => parseInt(px.slice(i, i + 2), 16)), t = L(r, g, b)
        const d = c.getImageData(Math.max(0, s.x), Math.max(0, s.y), Math.max(1, s.w), Math.max(1, s.h)).data
        const all = []
        for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]); all.push((Math.max(l, t) + .05) / (Math.min(l, t) + .05)) }
        const low = Math.min(...all)
        if (!out[s.q] || low < out[s.q].low) out[s.q] = { low: +low.toFixed(2), need: s.need }
      }
      return out
    }, { shot, spots })
    const short = Object.entries(worst).filter(([, v]) => v.low < v.need)
    ok(!short.length, `${style}, ${when}: contrast at the worst spot ${Object.entries(worst).map(([k, v]) => `${k} ${v.low}`).join(' | ')}`)
  }
  await read('at rest')
  await nudge(p); await p.locator('.cp-now').click(); await wait(900)
  await read('open', ['.cp-song b', '.cp-by', '.cp-time'])
  await p.context().close()
}
const jobs = [works, songs, () => layout(1920, 1080), () => layout(1280, 800), () => layout(600, 900), () => layout(1000, 560), ...['karaoke', 'paint', 'kinetic', 'scrawl', 'koi'].map((s) => () => contrast(s)), cover]
const only = process.env.ONLY ? process.env.ONLY.split(',').map(Number) : null
const todo = only ? only.map((i) => jobs[i]) : jobs
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = todo.shift());) await j().catch((e) => ok(false, e.message.split('\n').slice(0, 3).join(' '))) }))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
