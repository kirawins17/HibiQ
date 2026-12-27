// Real app (WebView2): the cache button with settings surviving a restart, the player re-check command, and
// the Ku Lo Sa scene across its edit, fed by a made-up now-playing line and made-up lyrics.
//   node tests/tauri-kulosa.mjs <hibiq.exe> [picture folder]
import { createServer } from 'node:http'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, out = 'tests/shots/tauri-kulosa'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m, d = '') => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m, d) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)

const feed = (from) => {
  const t0 = Date.now()
  const line = () => JSON.stringify({ ok: true, app: true, appId: 'test.player', appName: 'Test Player', title: 'KU LO SA (with Camila Cabello)', artist: 'Oxlade', album: 'Test', playing: true, positionMs: from * 1000 + (Date.now() - t0), durationMs: 148800, updatedAt: Date.now(), now: Date.now(), playingApps: 1, controls: { play: true, pause: true } })
  const patch = (h) => { h.onNowPlaying = (cb) => { cb(line()); const iv = setInterval(() => cb(line()), 1000); return () => clearInterval(iv) }; return h }
  if (window.hibiq) patch(window.hibiq)
  else { let v; Object.defineProperty(window, 'hibiq', { configurable: true, get: () => v, set: (h) => { v = patch(h) } }) }
}
const sheet = Array.from({ length: 44 }, (_, i) => { const s = 8 + i * 3.2; return `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}]silver coat number ${i}` }).join('\n')
const lyrics = (p) => p.route(/lrclib\.net/, (r) => {
  // the chosen record holds the coat lines, every other upload other words
  const pinned = /\/get\/2739505/.test(r.request().url())
  const row = { id: pinned ? 2739505 : 1, trackName: 'KU LO SA (with Camila Cabello)', artistName: 'Oxlade', albumName: 'Test', duration: 148.8, instrumental: false, plainLyrics: 'x', syncedLyrics: pinned ? sheet : sheet.replaceAll('silver coat', 'paper hat') }
  r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(/\/search/.test(r.request().url()) ? [row] : row) })
})
const snapshot = (p) => p.evaluate(async () => ({ ls: Object.fromEntries(Object.entries(localStorage).filter(([k]) => /settings|achievements|welcomed|kl-test/.test(k))), prefs: await window.hibiq.shellPrefs(), idb: (await indexedDB.databases()).map((d) => d.name).sort() }))

// something worth caching: 12 pictures' worth of bytes from this PC, allowed to be kept
const blob = Buffer.alloc(2 << 20, 7)
const srv = createServer((q, r) => { r.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=9999', 'access-control-allow-origin': '*' }); r.end(blob) })
await new Promise((r) => srv.listen(0, '127.0.0.1', r))

let app = await launch(exe, { env: { HIBIQ_TEST_HOOKS: '1' } })
const errs = []
try {
  let p = await app.page(isMain)
  await sleep(3000)
  await p.evaluate(() => { localStorage.setItem('kl-test', 'kept'); window.__hibiqSetStyle?.('karaoke') })
  await p.evaluate(() => window.hibiq.setShellPrefs({ mini: { size: 'large', opacity: 0.8, snap: false } }))
  // the app's own rules rightly refuse pictures from this server, so they are off while the cache is filled
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Page.setBypassCSP', { enabled: true }); await p.reload(); await sleep(2500)
  await p.evaluate(async (port) => { for (let i = 0; i < 12; i++) await (await fetch(`http://127.0.0.1:${port}/${i}.png`)).arrayBuffer() }, srv.address().port)
  await sleep(3000)
  const before = await snapshot(p), size0 = await p.evaluate(() => window.hibiq.webCache())
  ok(size0 > 5 << 20, 'the cache holds something to clear', `${(size0 / 1048576).toFixed(1)} MB`)
  const t = Date.now(), size1 = await p.evaluate(() => window.hibiq.webCache(true))
  ok(size1 < size0 / 4, 'clearing empties it', `${(size1 / 1048576).toFixed(1)} MB in ${Date.now() - t} ms`)
  ok(JSON.stringify(await snapshot(p)) === JSON.stringify(before), 'settings, achievements and saved data are the same right after')
  await app.close()
  app = await launch(exe, { dataDir: app.dataDir, env: { HIBIQ_TEST_HOOKS: '1' } })
  p = await app.page(isMain); await sleep(3000)
  const after = await snapshot(p)
  ok(JSON.stringify(after) === JSON.stringify(before), 'and after a restart', JSON.stringify(after) === JSON.stringify(before) ? '' : JSON.stringify({ before, after }).slice(0, 1500))

  const rep = await p.evaluate(() => window.hibiq.command({ cmd: 'repick' }).then((x) => ({ x }), (e) => ({ e: String(e) })))
  ok(!rep.e, 'the shell takes the re-check command', JSON.stringify(rep))
  ok(app.child.exitCode === null, 'and is still running')

  p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text().slice(0, 300)))
  await lyrics(p)
  await p.addInitScript(feed, 80)
  await p.reload(); await sleep(1500)
  await p.getByRole('button', { name: 'Follow this PC' }).click()
  const k = p.locator('.kulosa')
  ok(await k.waitFor({ timeout: 9000 }).then(() => true, () => false), 'the scene takes over')
  ok(await p.getByText('Ku Lo Sa', { exact: true }).first().isVisible().catch(() => false), 'its achievement shows')
  await p.screenshot({ path: join(out, 'sky.png') })
  const words = await k.locator('.kl-main').first().textContent({ timeout: 5000 }).catch(() => '')
  ok(/coat/i.test(words) && !/hat/i.test(words), 'its words come from the chosen record', words)
  const d = () => k.evaluate((e) => ({ ...e.dataset }))
  const seen = [], end = Date.now() + 40000
  let shot = 0
  while (Date.now() < end) {
    const s = await d().catch(() => null); if (!s) break
    seen.push(s)
    if (s.phase === 'edit' && seen.filter((x) => x.phase === 'edit').length % 12 === 6) await p.screenshot({ path: join(out, `edit-${shot++}.png`) })
    if (Number(s.song) > 107) break
    await sleep(100)
  }
  const edit = seen.filter((s) => s.phase !== 'sky')
  ok(edit.length > 20, 'the edit plays', `from ${edit[0]?.song} to ${edit.at(-1)?.song}`)
  ok(Math.abs(Number(edit[0]?.song) - 89.9) < 0.5, 'it starts at 1:29.9')
  ok(edit.some((s) => s.clip === 'on'), 'the clip decodes in WebView2')
  const sync = edit.filter((s) => s.clip === 'on').map((s) => Math.abs(Number(s.sync))).filter(Number.isFinite).sort((a, b) => a - b)
  ok(sync[sync.length >> 1] < 60, 'the clip keeps to the song', `median ${sync[sync.length >> 1]} ms, p95 ${sync[Math.floor(sync.length * 0.95)]} ms`)
  ok(seen.at(-1)?.phase === 'sky', 'and the sky comes back', `at ${seen.at(-1)?.song}`)
  await sleep(1500); await p.screenshot({ path: join(out, 'back.png') })
  ok(!errs.length, 'no page errors', errs.join(' | '))
} finally { await app.close(); srv.close(); await sleep(1500); try { rmSync(app.dataDir, { recursive: true, force: true }) } catch {} }
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
