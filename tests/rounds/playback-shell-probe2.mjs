// Round 1, playback-shell, second pass: stacks for the page errors, the lyric lines the app really got
// from lrclib compared with YouTube's own time, and a renderer crash (one only) watched properly.
//   HIBIQ_TEST_PORT_BASE=9700 node tests/rounds/playback-shell-probe2.mjs
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'

const exe = 'src-tauri/target/release/hibiq.exe'
const OUT = 'reference/3.9-rounds/round-1/playback-shell/'
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const data = mkdtempSync(join(tmpdir(), 'hibiq-r1-p2-'))
const app = await launch(exe, { dataDir: data, env: { HIBIQ_TEST_HOOKS: '1' } })
let w = await app.page(isMain)
const R = { errs: [], lrc: [] }
w.on('pageerror', (e) => R.errs.push({ at: Date.now(), msg: e.message, stack: String(e.stack).split('\n').slice(0, 6).join(' | ') }))
w.on('response', async (r) => {
  if (r.url().includes('lrclib.net')) { try { const j = await r.json(); R.lrc.push({ url: r.url().slice(0, 200), json: j }) } catch { /* not json */ } }
})
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 20000 }).catch(() => {})
await w.evaluate(() => window.__hibiqSetStyle('ladder'))
const t0 = Date.now()
const A = { videoId: '4NRXx6U8ABQ', title: 'Blinding Lights', artist: 'The Weeknd', rawTitle: 'The Weeknd - Blinding Lights', channel: 'TheWeekndVEVO', thumb: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/mqdefault.jpg', durationMs: 200000 }
await w.evaluate((a) => window.__hibiqSearch.playNow(a), A)
await w.evaluate(() => {
  window.__rec = []
  let last = null
  const f = () => {
    const el = document.querySelector('.wl-line:not(.out)')
    const txt = el ? el.textContent.trim() : ''
    const y = window.__hibiqSearch.active()
    if (txt !== last) { window.__rec.push({ pos: window.__hibiqProbe().position, yt: (y?.getCurrentTime?.() ?? 0) * 1000, txt }); last = txt }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
})
await sleep(75000)
const rec = await w.evaluate(() => window.__rec)
const state = await w.evaluate(() => ({ probe: window.__hibiqProbe(), vid: window.__hibiqSearch.active()?.getVideoData?.() }))
console.log('state', JSON.stringify({ lyr: state.probe.lyrics, mode: state.probe.mode, title: state.vid?.title }))
const urls = R.lrc.map((x) => x.url)
console.log('lrclib urls', JSON.stringify(urls))
const pick = R.lrc.map((x) => (Array.isArray(x.json) ? x.json.find((y) => y.syncedLyrics) : x.json)).find((j) => j?.syncedLyrics)
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '')
const out = { lrclibDurationS: pick?.duration, lines: [] }
if (pick) {
  const lines = pick.syncedLyrics.split('\n').map((l) => /^\[(\d+):(\d+\.\d+)\]\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ t: (+m[1] * 60 + +m[2]) * 1000, txt: m[3] }))
  for (const l of lines) {
    if (!l.txt) continue
    const key = norm(l.txt).slice(0, 10)
    const h = rec.find((x) => norm(x.txt).includes(key) && Math.abs(x.yt - l.t) < 3000)
    if (h) out.lines.push({ txt: l.txt.slice(0, 24), lrcMs: l.t, ytMs: Math.round(h.yt), posMs: Math.round(h.pos), lagYt: Math.round(h.yt - l.t) })
  }
}
const lags = out.lines.map((l) => l.lagYt).sort((a, b) => a - b)
out.summary = { matched: lags.length, median: lags[lags.length >> 1], min: lags[0], max: lags.at(-1) }
console.log('lyric lines vs YouTube time', JSON.stringify(out.summary), JSON.stringify(lags))
console.log('page errors', JSON.stringify(R.errs.map((e) => ({ t: Math.round((e.at - t0) / 1000), m: e.msg, s: e.stack })), null, 0).slice(0, 2500))

// ---- one renderer crash, watched properly ----
const cdp = await w.context().newCDPSession(w)
const origin0 = await w.evaluate(() => performance.timeOrigin)
const tc = Date.now()
await cdp.send('Page.crash').catch(() => {})
let back = null
for (let i = 0; i < 60 && !back; i++) {
  await sleep(500)
  for (const c of app.browser.contexts()) for (const p of c.pages()) {
    if (!isMain(p.url())) continue
    const o = await Promise.race([p.evaluate(() => performance.timeOrigin).catch(() => null), sleep(1500).then(() => null)])
    if (o && o !== origin0) back = { ms: Date.now() - tc, sameObject: p === w }
  }
}
console.log('crash reload', JSON.stringify(back))
await sleep(1000)
const log = existsSync(join(data, 'logs', 'hibiq.log')) ? readFileSync(join(data, 'logs', 'hibiq.log'), 'utf8') : ''
console.log('log tail', JSON.stringify(log.split('\n').filter(Boolean).slice(-4)))
writeFileSync(OUT + 'probe2.json', JSON.stringify({ out, errs: R.errs, back, lrcUrls: urls }, null, 1))
await app.close()
process.exit(0)

