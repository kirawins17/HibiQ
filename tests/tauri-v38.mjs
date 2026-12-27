// The real app: which Cast speakers answer (asking only, nothing is played), and the startup film and
// the 3.8 additions in WebView2.
//   node tests/tauri-v38.mjs [path\to\hibiq.exe]
import { launch, sleep } from './tauri-launch.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
// discovery is pinned to a loopback address with nothing on it (HIBIQ_TEST_CAST), so the real LAN and
// the owner's speakers are never asked or listed
const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_CAST: '127.0.0.1:9' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const errors = []
// every page error and console error is kept with where it came from; only YouTube and Google origins
// are ignored. A page error has no origin of its own when it comes from a script run in a frame
// ("<anonymous>"), and Playwright does not say which frame, so the main frame also records its own errors
// (an init script, kept in sessionStorage across the reload below): a pageerror counts against the app
// only if the main frame saw it too.
const fromYT = (u) => /^https?:\/\/([^/]*\.)?(youtube\.com|youtube-nocookie\.com|ytimg\.com|googlevideo\.com|google\.com|gstatic\.com|googleapis\.com|doubleclick\.net)(\/|:|$)/i.test(u ?? '')
const pageErrs = [], consoleErrs = []
w.on('pageerror', (e) => { const st = e.stack ?? ''; pageErrs.push({ msg: String(e.message).slice(0, 200), at: (st.split('\n')[1] ?? '').trim(), url: /(https?:\/\/[^\s)]+)/.exec(st)?.[1] ?? '' }) })
w.on('console', (m) => m.type() === 'error' && consoleErrs.push({ text: m.text().slice(0, 200), url: m.location()?.url ?? '' }))
const mainSeen = async () => (await w.evaluate(() => JSON.parse(sessionStorage.getItem('__mainErrs') ?? '[]')).catch(() => []))
const installMainLog = () => w.addInitScript(() => {
  const add = (m) => { try { const a = JSON.parse(sessionStorage.getItem('__mainErrs') ?? '[]'); a.push(String(m).slice(0, 200)); sessionStorage.setItem('__mainErrs', JSON.stringify(a)) } catch {} }
  window.addEventListener('error', (e) => add(e.message))
  window.addEventListener('unhandledrejection', (e) => add(e.reason?.message ?? e.reason))
})
await installMainLog()
await w.waitForLoadState('load')
await sleep(1500)
const t0 = Date.now()
const found = await w.evaluate(() => window.hibiq.castFind())
console.log(`     ${found.length} speaker(s) in ${Date.now() - t0} ms:`, found.map((d) => d.model).join(', '))
ok(found.length === 1 && found[0].name === 'Test speaker', 'Cast discovery only lists the loopback pretend receiver, never the LAN')
// the film, played again on a fresh page
await w.evaluate(() => { const keep = sessionStorage.getItem('__mainErrs'); sessionStorage.clear(); if (keep) sessionStorage.setItem('__mainErrs', keep); localStorage.setItem('hibiq.force-intro', '1') })
await w.addInitScript(() => {
  const t = (window.__film = { n: [], says: [] })
  const f = (n) => { const e = document.querySelector('.startup-intro'); if (e) { t.n.push(n); const s = e.querySelector('.intro-line')?.dataset.say; if (s && t.says.at(-1) !== s) t.says.push(s) } else if (t.n.length) t.over = true; requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
await w.reload()
await w.waitForFunction(() => window.__film?.over, null, { timeout: 20000 })
const film = await w.evaluate(() => { const n = window.__film.n, d = n.slice(1).map((x, i) => x - n[i]).sort((a, b) => a - b); return { ms: Math.round(n.at(-1) - n[0]), fps: +(1000 / (d.reduce((a, b) => a + b) / d.length)).toFixed(1), p95: +d[Math.floor(d.length * .95)].toFixed(1), says: window.__film.says.join(' > ') } })
console.log('    ', JSON.stringify(film))
ok(film.ms > 6000 && film.ms < 9600 && film.p95 < 40, 'the startup film runs in the real app')
ok(await w.evaluate(() => { const r = document.querySelector('.metal-rim'); return !!r && 'live' in r.dataset }), 'liquid metal on the start button')
await w.screenshot({ path: 'reference/v38/real-start.png' })
await w.evaluate(() => window.__hibiqSearch.playNow({ videoId: 'OiC1rgCPmUQ', title: 'Dance The Night', artist: 'Dua Lipa', rawTitle: 'Dance The Night', channel: 'Dua Lipa', thumb: 'https://i.ytimg.com/vi/OiC1rgCPmUQ/mqdefault.jpg', durationMs: 177000 }))
await w.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() === 1, null, { timeout: 45000 })
await sleep(2500)
await w.mouse.move(600, 500); await sleep(400)
await w.screenshot({ path: 'reference/v38/real-play.png' })
await w.keyboard.press('h'); await sleep(3200)
await w.mouse.move(300, 300); await w.mouse.move(700, 420); await sleep(700)
const seen = await w.evaluate(() => ['.transport', '.dock-nav', '.yt-win', '#hibiq-caption'].filter((s) => { const e = document.querySelector(s); if (!e) return false; for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x); if (+c.opacity < 0.05 || c.visibility === 'hidden' || c.display === 'none') return false } return true }))
ok(!seen.length, `H hides everything, and the mouse brings nothing back ${seen}`)
ok(await w.evaluate(() => window.__hibiqSearch.active().getPlayerState() === 1), 'the song plays on')
await w.screenshot({ path: 'reference/v38/real-bare.png' })
await w.keyboard.press('h'); await sleep(900)
ok(await w.evaluate(() => getComputedStyle(document.querySelector('.transport')).visibility !== 'hidden'), 'H brings it back')
const seenMain = await mainSeen()
const ownPage = pageErrs.filter((e) => (e.url ? !fromYT(e.url) : seenMain.some((m) => m.includes(e.msg.slice(0, 60)) || e.msg.includes(m.slice(0, 60)))))
const foreign = pageErrs.length - ownPage.length
// a failed download from a site that is not Google (a 503 from a lyrics service) is Chromium's note, not the app's error: printed, not failed
const ownConsole = consoleErrs.filter((e) => !fromYT(e.url) && !/^Failed to load resource/.test(e.text))
const netNotes = consoleErrs.filter((e) => !fromYT(e.url) && /^Failed to load resource/.test(e.text))
for (const n of netNotes) console.log('     NOTE network failure, not counted:', n.text.slice(0, 90), '<' + n.url.slice(0, 80) + '>')
ok(!ownPage.length && !ownConsole.length, `no page or console errors from the app (${foreign} page error(s) from YouTube/Google frames ignored) ${[...ownPage.map((e) => e.msg + ' ' + e.at), ...ownConsole.map((e) => e.text + ' <' + e.url + '>')].slice(0, 3).join(' | ').slice(0, 700)}`)
await app.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
