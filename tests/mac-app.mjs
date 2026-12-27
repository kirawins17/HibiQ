// The page as the Mac app's own (window.hibiq says darwin), in WebKit, with a player of our own making: it follows the player,
// the test's watch script (src-tauri/src/os/macos/watch.js) reads it, and HibiQ's YouTube player is said not to be there yet.
//   node tests/mac-app.mjs [url] [picture folder]
import { webkit } from 'playwright'
import { mkdirSync, readFileSync } from 'node:fs'
import { silent } from './_silent.mjs'
const [url = 'http://127.0.0.1:5341', pics] = process.argv.slice(2)
if (pics) mkdirSync(pics, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const NO = 'This feature is not available on Mac yet'
const look = readFileSync('src-tauri/src/os/macos/watch.js', 'utf8')
const line = (n) => `Lantern ${n} drifts over the yard`
const song = { title: 'Quibbory Lanternook', artist: 'Nobbin Tweezle', album: 'Runner Test', duration: 180, words: Array.from({ length: 30 }, (_, i) => `[${String(Math.floor(i / 10)).padStart(2, '0')}:${String((i % 10) * 6).padStart(2, '0')}.00]${line(i + 1)}`).join('\n') }
const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [], player = []; await silent(p)
p.on('pageerror', (e) => !/AudioContext/.test(e.message) && errs.push(e.message))
p.on('request', (r) => /youtube\.com\/(iframe_api|embed)|youtubei/.test(r.url()) && player.push(r.url()))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => {
  if (window.top !== window) return
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false }, version: 7 })); localStorage.setItem('hibiq.welcomed', '1'); localStorage.setItem('hibiq.lastSource', 'desktop')
  const no = () => Promise.resolve(null), off = () => () => {}
  window.__asked = []
  window.hibiq = { shell: true, platform: 'darwin', onNowPlaying: (cb) => { window.__say = cb; return () => {} }, command: (c) => (window.__asked.push(c.cmd), Promise.resolve(true)), toggleMini() {}, expand() {}, publishStyles() {}, onShell: off, onDisplay: off, displayInfo: no, shellPrefs: no, setShellPrefs: no, onShellPrefs: off, battery: no, ytmSearch: (q) => (window.__asked.push('search'), Promise.resolve(null)), ytmList: () => (window.__asked.push('list'), Promise.resolve(null)), logTail: () => Promise.resolve('') }
})
const say = (o) => p.evaluate((m) => window.__say(JSON.stringify({ ok: true, app: true, appId: 'com.apple.Music', appName: 'Apple Music', rate: 1, updatedAt: Date.now(), now: Date.now(), volume: 0.5, controls: { play: true, pause: true, next: true, prev: true, seek: true }, durationMs: 180000, ...m })), { title: song.title, artist: song.artist, album: song.album, ...o })
const see = () => p.evaluate(`(${look})(${JSON.stringify(song)})`).then(JSON.parse)
const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
try {
  await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500)
  ok(await p.locator('main.start').count() === 1 && /this Mac/.test(await p.locator('main.start').innerText()), 'the start page speaks of this Mac')
  for (let i = 0; i < 40 && (await see()).words !== 'kept'; i++) await p.waitForTimeout(200)
  ok((await see()).words === 'kept', 'the made-up words are kept')
  await say({ playing: true, positionMs: 13_000 }); await p.waitForTimeout(3500)
  let s = await see()
  ok(s.title === song.title && s.mode === 'desktop' && s.lyrics === 'ready' && Math.abs(s.position - 16_500) < 900, `follows the player (${s.title}, ${Math.round(s.position)} ms, lyrics ${s.lyrics})`)
  ok(flat(s.shown).includes(flat(line(3))) && !flat(s.shown).includes(flat(line(20))), `shows the line sung now: ${JSON.stringify(s.shown.slice(0, 160))}`)
  if (pics) await p.screenshot({ path: `${pics}/follow.png` })
  await say({ playing: false, positionMs: 120_500 }); await p.waitForTimeout(1500); s = await see()
  ok(!s.playing && Math.abs(s.position - 120_500) < 200 && flat(s.shown).includes(flat(line(21))), 'follows a pause and a jump')
  // from here on: every way to a YouTube song
  const gone = () => p.waitForFunction((t) => !document.body.innerText.includes(t), NO, { timeout: 15000 })
  const said = async (what) => { ok(await p.getByText(NO).first().waitFor({ timeout: 4000 }).then(() => true, () => false), `${what} says so`); if (pics) await p.waitForTimeout(1300), await p.screenshot({ path: `${pics}/${what.replace(/\W+/g, '-')}.png` }); await gone() }
  await p.keyboard.press('/'); await p.locator('.sp-field input').fill('some song'); await p.waitForTimeout(800); await p.keyboard.press('Enter'); await said('a search')
  ok(await p.locator('.sp-sheet').count() === 0, 'and the search is closed')
  await p.keyboard.press('q'); await p.waitForTimeout(2000); await p.locator('.q-link input').fill('https://www.youtube.com/playlist?list=PLabcdefghijklmnop'); await p.locator('.q-link button').click(); await said('a playlist link')
  await p.locator('.q-mix').click(); await p.waitForTimeout(500)
  const dj = p.getByRole('switch', { name: 'DJMIZ' }); await dj.click(); await said('DJMIZ')
  ok(await dj.getAttribute('aria-checked') === 'false', 'DJMIZ stays off')
  const time = p.getByRole('switch', { name: 'Time Spotify and Apple Music' }); await time.click(); ok(await time.getAttribute('aria-checked') === 'true', 'timing the other players can still be switched on')
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(600)
  await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
  await p.mouse.move(640, 400); await p.mouse.move(680, 420, { steps: 3 }); await p.click('#menu-btn'); await p.waitForTimeout(1500); await p.click('.ks-strip'); await p.waitForTimeout(2200); await p.click('.ks-link[aria-controls="ks-together"]'); await p.waitForTimeout(1800)
  const mix = p.getByRole('switch', { name: 'Old Automix' }); await mix.scrollIntoViewIfNeeded(); await mix.click(); await p.waitForTimeout(500)
  ok((await p.locator('.mixpanel').innerText()).includes(NO), 'Old Automix says so on its own switch'); if (pics) await p.screenshot({ path: `${pics}/Old-Automix.png` })
  ok(await mix.getAttribute('aria-checked') === 'false' && !(await p.locator('.mixdeck').count()), 'Old Automix stays off, with no player')
  s = await see()
  ok(s.mode === 'desktop' && s.title === song.title, 'the player is still followed')
  const asked = await p.evaluate(() => window.__asked)
  ok(!asked.includes('list') && !asked.includes('hush'), `nothing was paused and no list was read (${asked})`)
  ok(!player.length, `YouTube's player was never asked for ${player.slice(0, 2)}`)
  ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`)
} catch (e) { ok(false, e.message.split('\n').slice(0, 4).join(' ')); if (pics) await p.screenshot({ path: `${pics}/failed.png` }) }
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
