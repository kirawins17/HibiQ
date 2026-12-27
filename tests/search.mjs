// Section 16: in-app song search + player. Mocked googleapis responses; the real IFrame API if the network allows.
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const b = await chromium.launch({ channel: process.env.CHANNEL ?? 'msedge', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: 'reference/clips/s16-search', size: { width: 1440, height: 900 } } })
const p = await ctx.newPage()
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
let searchCalls = 0, lastUrl = ''
const mk = (id, title, ch) => ({ id: { videoId: id }, snippet: { title, channelTitle: ch, thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } } } })
await p.route('https://www.googleapis.com/youtube/v3/search*', (r) => {
  searchCalls++; lastUrl = r.request().url(); if (process.env.DBG) console.log('YT', new URL(lastUrl).searchParams.get('q'))
  if (new URL(lastUrl).searchParams.get('q') === 'quota') return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }) })
  r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [
    mk('K4DyBUG242c', 'The Weeknd - Blinding Lights (Official Video)', 'TheWeekndVEVO'),
    mk('60ItHLz5WEA', 'Blinding Lights', 'The Weeknd - Topic'),
    mk('J7p4bzqLvCw', 'Drake - Popstar (ft. DJ Khaled) [Lyrics]', 'Drake'),
    mk('TW9d8vYrVFQ', 'Luis Fonsi - Despacito ft. Daddy Yankee', 'LuisFonsiVEVO'),
  ] }) })
})
await p.route('https://www.googleapis.com/youtube/v3/videos*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [
  { id: 'K4DyBUG242c', contentDetails: { duration: 'PT5M22S' } }, { id: '60ItHLz5WEA', contentDetails: { duration: 'PT3M20S' } },
  { id: 'J7p4bzqLvCw', contentDetails: { duration: 'PT3M26S' } }, { id: 'TW9d8vYrVFQ', contentDetails: { duration: 'PT4M42S' } } ] }) }))
// the keyless catalog (Deezer JSONP): instant type-ahead
let dzCalls = 0
const dz = (id, title, artist, sec, rank) => ({ id, title, duration: sec, rank, artist: { name: artist }, album: { title, cover_medium: 'https://i.ytimg.com/vi/x/mqdefault.jpg' } })
await p.route('https://api.deezer.com/search*', (r) => {
  dzCalls++
  const u = new URL(r.request().url())
  const q = u.searchParams.get('q') ?? ''
  const data = q.startsWith('b') ? [dz(1, 'Blinding Lights', 'The Weeknd', 200, 900000), dz(2, 'Bad Guy', 'Billie Eilish', 194, 800000), dz(3, 'Despacito', 'Luis Fonsi', 282, 700000)] : []
  r.fulfill({ contentType: 'application/javascript', body: `${u.searchParams.get('callback')}(${JSON.stringify({ data })})` })
})
// thumbnails: a plain tile so screenshots do not depend on the network
await p.route('https://i.ytimg.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><defs><linearGradient id="g"><stop offset="0" stop-color="#ff2a9d"/><stop offset="1" stop-color="#3a1c71"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/></svg>' }))
// the endless mix would resolve its own picks through the same mocked search: keep it out of the counts
await p.addInitScript(() => { window.__hibiqEndlessResolve = async () => null })
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() } })
await p.goto(BASE)
await p.mouse.move(700, 300); await p.waitForTimeout(400)
await p.keyboard.press('/'); await p.locator('.sp-sheet input[role=combobox]').waitFor()
const input = p.getByRole('combobox', { name: 'Search any song' })
await input.pressSequentially('b', { delay: 30 })
await p.waitForTimeout(500)
ok(dzCalls >= 1 && searchCalls === 0, `first letter: instant catalog results, no YouTube call (deezer ${dzCalls}, youtube ${searchCalls})`)
ok((await p.getByRole('option').count()) === 3, 'type-ahead rows (no YouTube row under 3 letters)')
await p.getByRole('option').first().click()
await p.waitForTimeout(300)
ok(await p.getByText('Search needs a free YouTube key').isVisible(), 'picking a song without a key: setup state shows')
await p.screenshot({ path: 'reference/s16-search-setup.png' })
await p.getByLabel('YouTube API key').first().fill('TESTKEY')
await p.getByRole('button', { name: 'Save' }).click()
await p.waitForTimeout(1500)
ok(!(await p.getByText('Search needs a free YouTube key').isVisible()), 'key saved, setup gone')
ok(await p.evaluate(() => localStorage.getItem('hibiq.youtube-key')) === 'TESTKEY', 'key stored locally')
ok(searchCalls === 1 && !(await p.getByRole('dialog').isVisible().catch(() => false)), `the picked song resolves once on YouTube and plays (youtube ${searchCalls})`)
const first = await p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return s.queue[s.index]?.title })
ok(first === 'Blinding Lights', 'resolved song plays with the catalog title')
await p.keyboard.press('/'); await p.locator('.sp-sheet input[role=combobox]').waitFor()
await input.pressSequentially('bl', { delay: 60 })
await p.waitForTimeout(700)
ok(searchCalls === 1, 'typing never calls YouTube search')
await input.pressSequentially('inding', { delay: 40 })
await p.waitForTimeout(600)
await p.getByRole('option', { name: /Search YouTube for/ }).click()
await p.waitForTimeout(1200)
ok(searchCalls === 2, `explicit YouTube search: one call (got ${searchCalls})`)
ok(lastUrl.includes('videoCategoryId=10') && lastUrl.includes('key=TESTKEY'), 'search.list music category + key')
const rows = p.getByRole('option')
ok((await rows.count()) === 4, '4 results')
ok((await rows.nth(0).innerText()).includes('Blinding Lights') && !(await rows.nth(0).innerText()).includes('Official'), 'title cleaned')
ok((await rows.nth(2).innerText()).includes('Drake, DJ Khaled'), 'ft. moved to artist')
ok((await rows.nth(0).innerText()).includes('5:22'), 'duration shown')
await input.press('ArrowDown')
ok((await rows.nth(1).getAttribute('aria-selected')) === 'true', 'arrow key moves selection')
await p.screenshot({ path: 'reference/s16-search-results.png' })
// a repeat search is served from the cache
await input.fill('x'); await input.fill('blinding')
await p.waitForTimeout(500)
await p.getByRole('option', { name: /Search YouTube for/ }).click()
await p.waitForTimeout(600)
ok(searchCalls === 2, 'repeat query comes from cache')
// quota error
await input.fill('quota')
await p.waitForTimeout(400)
await input.press('Enter')
await p.waitForTimeout(900)
ok(await p.getByRole('alert').isVisible() && (await p.getByRole('alert').innerText()).includes('quota'), 'friendly quota message')
await p.screenshot({ path: 'reference/s16-search-quota.png' })
await input.fill('blinding')
await p.waitForTimeout(400)
await p.getByRole('option', { name: /Search YouTube for/ }).click()
await p.waitForTimeout(900)
// queue: add one, then play another
await p.getByRole('button', { name: /^Add Despacito.* to queue$/ }).click({ force: true })
await p.waitForTimeout(500)
ok(await p.evaluate(() => window.__hibiqSearchPlayer.getState().queue.length) === 2, 'add to queue works')
await input.focus()
for (let i = 0; i < 4; i++) await input.press('ArrowUp')
await input.press('Enter')
await p.waitForTimeout(800)
ok(!(await p.getByRole('dialog').isVisible().catch(() => false)), 'Enter plays and closes the sheet')
const st = await p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { n: s.queue.length, i: s.index, t: s.queue[s.index]?.title, a: s.queue[s.index]?.artist } })
console.log('player state', JSON.stringify(st))
ok(st.t === 'Blinding Lights' && st.a === 'The Weeknd', 'plays the clean track')
const bar = p.getByRole('group', { name: 'Playback' }).first()
ok(await bar.isVisible(), 'now-playing bar visible')
// HibiQ's session got the track (lyrics lookup starts)
const sess = await p.evaluate(async () => { const m = await import('/src/state/playback.ts'); const s = m.usePlayback.getState(); return { mode: s.mode, title: s.track?.title, artist: s.track?.artist } })
ok(sess.mode === 'mix' && sess.title === 'Blinding Lights', 'HibiQ session follows the track ' + JSON.stringify(sess))
// real IFrame: did the player start?
let real = false
for (let i = 0; i < 12 && !real; i++) { await p.waitForTimeout(1000); real = await p.evaluate(() => window.__hibiqSearchPlayer.getState().playing) }
ok(real, 'real YouTube IFrame starts playing')
console.log(real ? 'real YouTube IFrame playing' : 'real IFrame did not start (network or embed blocked); UI verified with mocks')
await p.waitForTimeout(3000)
await p.mouse.move(720, 700); await p.waitForTimeout(300)
await p.locator('.transport [data-queue]').click()
await p.waitForTimeout(500)
ok((await p.locator('.sp-qrow').count()) === 3, 'queue lists 3 songs (the first pick, the added one, the played one)')
ok(await p.getByRole('button', { name: /^Move .+ up$/ }).last().isDisabled(), 'a song cannot be moved ahead of the one that plays')
const lastOne = await p.evaluate(() => { const s = window.__hibiqSearchPlayer; s.setState({ index: 0 }); return s.getState().queue[2].title })
await p.waitForTimeout(400)
await p.getByRole('button', { name: /^Move .+ up$/ }).last().click()
ok(await p.evaluate(() => window.__hibiqSearchPlayer.getState().queue[1].title) === lastOne, 'reorder moves the item up')
await p.waitForTimeout(500)
await p.screenshot({ path: 'reference/s16-search-player.png' })
await p.getByRole('button', { name: /^Remove/ }).last().click()
await p.waitForTimeout(300)
ok((await p.locator('.sp-qrow').count()) === 2, 'remove works')
await p.keyboard.press('/')
ok(await p.locator('.sp-sheet').isVisible(), '/ opens search')
await p.waitForTimeout(800)
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors')
await ctx.close(); await b.close()
process.exit(fails ? 1 : 0)
