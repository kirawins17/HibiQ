// When YouTube refuses every video (a bot check, or no video may be shown elsewhere), HibiQ skips a few and then stops.
// YouTube's script is played by a few lines here: no network, no sound.
//   node tests/mac-refused.mjs <address of a built page>
import { webkit } from 'playwright'
import { REFUSES, macPlayer, macShell } from './_macplayer.mjs'
import { silent } from './_silent.mjs'
const [url = 'http://127.0.0.1:5399'] = process.argv.slice(2)
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const player = await macPlayer(new URL(url).origin), b = await webkit.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []
await silent(p); p.on('pageerror', (e) => /AudioContext/.test(e.message) || errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort()); await p.route(/youtube\.com\/iframe_api/, (r) => r.fulfill({ contentType: 'text/javascript', body: REFUSES }))
await p.addInitScript(macShell, { url: player.url, token: player.token })
await p.addInitScript(() => { window.__n = 0; addEventListener('message', (e) => { if (e.data?.asked) window.__n++ }) })
await p.goto(url); await p.waitForFunction(() => window.__hibiqSearch)
await p.evaluate(() => { const s = window.__hibiqSearch, song = (i) => ({ videoId: `made-up-${String(i).padStart(3, '0')}`, title: `Lantern ${i}`, artist: 'Nobbin Tweezle', durationMs: 180000, thumb: '', rawTitle: `Lantern ${i}`, channel: 'Nobbin Tweezle' }); s.playNow(song(0)); for (let i = 1; i < 30; i++) s.addToQueue(song(i)) })
const st = () => p.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { n: window.__n, index: s.index, error: s.error, playing: s.playing, loading: s.loading } })
await p.waitForTimeout(12000); const a = await st(); await p.waitForTimeout(8000); const z = await st()
ok(a.n > 1 && a.n <= 6, `it tries a few songs, not all 30 (${a.n})`)
ok(z.n === a.n && z.index === a.index && !z.playing && !z.loading, `then it stays still ${JSON.stringify(z)}`)
ok(/can't be played here\. Search for another/.test(z.error ?? ''), 'and says why')
ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`)
await b.close(); player.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
