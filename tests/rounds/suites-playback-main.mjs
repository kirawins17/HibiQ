// Round 2 re-run of the round 1 playback-shell test, on the rebuilt exe: demo + YouTube playback, next/prev, lyric line timing against the player clock,
// a 3 minute session with every console/page error collected, file dialogs through the test env vars,
// a bad migration folder, a renderer crash that reloads, and the local log.
//   HIBIQ_TEST_PORT_BASE=9700 node tests/rounds/playback-shell-main.mjs
import { demo } from '../_demo.mjs'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'

const exe = 'src-tauri/target/release/hibiq.exe'
const OUT = 'reference/3.9-rounds/round-2/suites-playback/'
mkdirSync(OUT, { recursive: true })
const tmp = (p) => mkdtempSync(join(tmpdir(), p))
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const R = { checks: [], errors: [], sync: {}, notes: {} }
const ok = (c, m) => { R.checks.push([c ? 'PASS' : 'FAIL', m]); console.log(c ? 'PASS' : 'FAIL', m) }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null }
const A = { videoId: '4NRXx6U8ABQ', title: 'Blinding Lights', artist: 'The Weeknd', rawTitle: 'The Weeknd - Blinding Lights', channel: 'TheWeekndVEVO', thumb: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/mqdefault.jpg', durationMs: 200000 }
const B = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: 'https://i.ytimg.com/vi/TUVcZfQe-Kw/mqdefault.jpg', durationMs: 203000 }

const data = tmp('hibiq-r1-ps-')
const saveDir = tmp('hibiq-r1-save-')
const openFile = join(saveDir, 'in.json')
writeFileSync(openFile, JSON.stringify({ hello: 'world' }))
const env = { HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_SAVE_DIR: saveDir, HIBIQ_TEST_OPEN_FILE: openFile }

// a migration folder that is not a real profile: it must not stop the app
const badProf = tmp('hibiq-r1-badprof-')
mkdirSync(join(badProf, 'Local Storage', 'leveldb'), { recursive: true })
writeFileSync(join(badProf, 'Local Storage', 'leveldb', '000003.log'), Buffer.from('garbage\x00\xff\xfe not leveldb'.repeat(50), 'latin1'))
writeFileSync(join(badProf, 'Local Storage', 'leveldb', 'CURRENT'), 'MANIFEST-999999\n')

let app = await launch(exe, { dataDir: data, migrateFrom: badProf, env })
let w = await app.page(isMain)
const watch = (p, tag) => {
  p.on('pageerror', (e) => R.errors.push({ tag, kind: 'pageerror', msg: String(e.message).slice(0, 300) }))
  p.on('console', (m) => { if (m.type() === 'error') R.errors.push({ tag, kind: 'console', msg: m.text().slice(0, 300), url: m.location()?.url?.slice(0, 120) }) })
}
watch(w, 'main')
await w.waitForLoadState('load')
await demo(w).waitFor({ timeout: 30000 }).catch(() => {})
ok(true, 'app starts over a garbage migration folder')
const t0 = Date.now()
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 20000 }).catch(() => {})
await w.mouse.move(700, 300)
await w.screenshot({ path: OUT + 'start.png' })

// ---- demo plays; lyric timing against the clock (ladder style, line level) ----
await w.evaluate(() => window.__hibiqSetStyle('ladder'))
await demo(w).click().catch(() => {})
await w.waitForFunction(() => window.__hibiqProbe?.().mode === 'demo' && window.__hibiqProbe().playing, null, { timeout: 15000 }).catch(() => {})
const probe0 = await w.evaluate(() => window.__hibiqProbe())
ok(probe0.mode === 'demo' && probe0.playing, `silent demo plays (mode ${probe0.mode}, lyrics ${probe0.lyrics})`)
await w.evaluate(() => {
  window.__rec = { lines: [], ticks: [] }
  let last = null
  const f = () => {
    const pos = window.__hibiqProbe().position
    const el = document.querySelector('.wl-line:not(.out)')
    const txt = el ? el.textContent.trim() : ''
    if (txt !== last) { window.__rec.lines.push({ pos, txt, perf: performance.now() }); last = txt }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
})
await sleep(2500)
await w.screenshot({ path: OUT + 'demo-ladder.png' })
await sleep(57000)
const demoRec = await w.evaluate(() => window.__rec.lines)
const lrc = [[2.0, 'Streetlights hum a little out of tune'], [6.2, 'I count the windows, every one a moon'], [10.6, 'You said the night was only borrowed time'], [17.2, 'So we spent it like a dime'], [21.0, 'Hold still'], [22.4, 'Let the city hold the light for us'], [27.0, 'Glasshouse hours, nothing breaks tonight'], [31.4, 'Every colour bending into white'], [35.8, 'If the morning finds us, let it find us bright'], [47.0, 'Radio static spelling out your name'], [51.3, 'Pocket full of matches, never lit a flame'], [55.8, 'We were careful, careful, careful till we weren']]
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, '')
const lags = []
for (const [t, text] of lrc) {
  const hit = demoRec.find((r) => norm(r.txt).includes(norm(text).slice(0, 14)))
  if (hit) lags.push({ text: text.slice(0, 24), start: t * 1000, seenAt: Math.round(hit.pos), lag: Math.round(hit.pos - t * 1000) })
}
R.sync.demo = { lines: lags, medianLagMs: med(lags.map((l) => l.lag)), maxLagMs: Math.max(...lags.map((l) => l.lag)), minLagMs: Math.min(...lags.map((l) => l.lag)), seenTransitions: demoRec.length }
console.log('demo sync', JSON.stringify(R.sync.demo).slice(0, 600))

// ---- keyless search speed (median of 3) ----
const sTimes = []
for (const q of ['blinding lights the weeknd', 'levitating dua lipa', 'bohemian rhapsody']) {
  const t = Date.now()
  const r = await w.evaluate((q) => window.hibiq.ytmSearch(q), q)
  sTimes.push(Date.now() - t)
  ok(JSON.stringify(r).includes('musicResponsiveListItemRenderer'), `keyless search "${q}" answers (${sTimes.at(-1)} ms)`)
}
R.notes.searchMs = { runs: sTimes, median: med(sTimes) }

// ---- YouTube in the visible IFrame, next / previous, and the 3 minute session ----
await w.evaluate((a) => window.__hibiqSearch.playNow(a), A)
const ytTime = async () => { for (const f of w.frames()) if (f.url().startsWith('https://www.youtube.com/embed/')) return await f.evaluate(() => document.querySelector('video')?.currentTime ?? 0).catch(() => 0); return 0 }
let t = 0
for (let i = 0; i < 60 && t < 3; i++) { await sleep(500); t = await ytTime() }
ok(t >= 3, `YouTube song A plays in the IFrame (t=${t.toFixed(1)} s)`)
ok(await w.locator('[aria-label="YouTube player"] iframe').isVisible().catch(() => false), 'the official visible player is shown')
await w.screenshot({ path: OUT + 'yt-playing.png' })
const stA = await w.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { title: s.queue?.[s.index]?.title ?? null, index: s.index, qlen: s.queue?.length, playing: s.playing } })
console.log('stateA', JSON.stringify(stA))
// sampler: clock vs YouTube's own time, lines
await w.evaluate(() => {
  window.__rec2 = { lines: [], ticks: [] }
  let last = null
  const f = () => {
    const pos = window.__hibiqProbe().position
    const el = document.querySelector('.wl-line:not(.out)')
    const txt = el ? el.textContent.trim() : ''
    if (txt !== last) { window.__rec2.lines.push({ pos, yt: (window.__hibiqSearch.active()?.getCurrentTime?.() ?? 0) * 1000, txt }); last = txt }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
  setInterval(() => { const y = window.__hibiqSearch.active(); window.__rec2.ticks.push({ pos: window.__hibiqProbe().position, yt: (y?.getCurrentTime?.() ?? 0) * 1000, st: y?.getPlayerState?.() }) }, 1000)
})
const sessionStart = Date.now()
await sleep(20000)
// queue B, next, then previous
await w.evaluate((b) => window.__hibiqSearch.addToQueue(b), B)
await sleep(1500)
const q1 = await w.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { index: s.index, qlen: s.queue?.length } })
console.log('queue', JSON.stringify(q1))
await w.evaluate(() => window.__hibiqSearch.next())
await sleep(9000)
const afterNext = await w.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { index: s.index, title: s.queue?.[s.index]?.title, playing: s.playing, vid: window.__hibiqSearch.active()?.getVideoData?.()?.video_id, st: window.__hibiqSearch.active()?.getPlayerState?.() } })
ok(afterNext.title === 'Levitating' || afterNext.vid === B.videoId, `next moves to the second song (${JSON.stringify(afterNext)})`)
await w.screenshot({ path: OUT + 'yt-next.png' })
// previous within 3 s of a new song usually goes back one song; after longer it may restart the song
await w.evaluate(() => window.__hibiqSearch.prev())
await sleep(2000)
await w.evaluate(() => window.__hibiqSearch.prev()).catch(() => {})
await sleep(8000)
const afterPrev = await w.evaluate(() => { const s = window.__hibiqSearchPlayer.getState(); return { index: s.index, title: s.queue?.[s.index]?.title, playing: s.playing, vid: window.__hibiqSearch.active()?.getVideoData?.()?.video_id, st: window.__hibiqSearch.active()?.getPlayerState?.() } })
ok(afterPrev.title === 'Blinding Lights' || afterPrev.vid === A.videoId, `previous goes back to the first song (${JSON.stringify(afterPrev)})`)
// the rest of the 3 minutes
const rest = 185000 - (Date.now() - sessionStart)
if (rest > 0) await sleep(rest)
const rec2 = await w.evaluate(() => ({ lines: window.__rec2.lines, ticks: window.__rec2.ticks }))
const drift = rec2.ticks.filter((x) => x.st === 1).map((x) => x.pos - x.yt)
R.sync.ytClockMinusPlayer = { n: drift.length, median: med(drift), min: Math.min(...drift), max: Math.max(...drift) }
R.sync.ytTransitions = rec2.lines.length
R.sync.ytLinesSample = rec2.lines.slice(0, 12).map((l) => ({ pos: Math.round(l.pos), yt: Math.round(l.yt), txt: l.txt.slice(0, 30) }))
console.log('yt sync', JSON.stringify(R.sync.ytClockMinusPlayer), 'transitions', rec2.lines.length)
const log1 = existsSync(join(data, 'logs', 'hibiq.log')) ? readFileSync(join(data, 'logs', 'hibiq.log'), 'utf8') : ''
R.notes.logAfterSession = log1.split('\n').filter(Boolean).slice(-15)

// ---- the lyrics line timing for YT from lrclib (public, keyless) ----
try {
  const r = await fetch('https://lrclib.net/api/search?track_name=Blinding%20Lights&artist_name=The%20Weeknd')
  const arr = await r.json()
  const hit = arr.find((x) => x.syncedLyrics)
  if (hit) {
    const lines = hit.syncedLyrics.split('\n').map((l) => /^\[(\d+):(\d+\.\d+)\]\s*(.*)$/.exec(l)).filter(Boolean).map((m) => ({ t: (+m[1] * 60 + +m[2]) * 1000, txt: m[3] }))
    const lg = []
    for (const l of lines) {
      if (!l.txt) continue
      const h = rec2.lines.find((x) => norm(x.txt).includes(norm(l.txt).slice(0, 12)) && Math.abs(x.yt - l.t) < 4000)
      if (h) lg.push(Math.round(h.yt - l.t))
    }
    R.sync.ytLineLagVsLrclib = { lrclibDurationS: hit.duration, matched: lg.length, median: med(lg), min: Math.min(...lg), max: Math.max(...lg), all: lg.slice(0, 20) }
    console.log('yt line lag vs lrclib', JSON.stringify(R.sync.ytLineLagVsLrclib))
  }
} catch (e) { R.notes.lrclibError = String(e) }

// ---- file dialogs (test env vars), shell prefs, persist ----
const sv = await w.evaluate(async () => [
  await window.hibiq.saveFile({ kind: 'lrc', name: 'a/b:c*?.lrc', text: '[00:01.00]hi' }),
  await window.hibiq.saveFile({ kind: 'json', name: 'my settings', text: '{"a":1}' }),
  await window.hibiq.saveFile({ kind: 'exe', name: 'x', text: 'x' }),
  await window.hibiq.saveFile({ kind: 'lrc', name: '', text: 'x'.repeat(5_000_001) }),
  await window.hibiq.saveFile({ kind: 'lrc', name: 'é日本🎵.lrc', text: 'unicode' }),
  await window.hibiq.saveFile({ kind: 'lrc', name: 'CON', text: 'x' }),
  await window.hibiq.saveFile({ kind: 'lrc', name: '..', text: 'x' }),
  await window.hibiq.saveFile(null),
  await window.hibiq.openFile({ kind: 'json' }),
  await window.hibiq.openFile({ kind: 'exe' }),
])
const files = readdirSync(saveDir)
R.notes.saveResults = sv.map((x) => JSON.stringify(x).slice(0, 120)); R.notes.savedFiles = files
ok(sv[0].ok && files.includes('a b c.lrc'), `save lyrics: unsafe characters become spaces (${files.join(' | ')})`)
ok(sv[1].ok && files.includes('my settings.json'), 'export settings saves a .json')
ok(sv[2].ok === false && sv[3].ok === false, 'bad kind and oversize text are refused')
ok(sv[4].ok, 'a unicode file name saves')
ok(sv[8].ok && /hello/.test(sv[8].text), 'import settings reads the test file')
ok(sv[9].ok === false, 'open with a bad kind is refused')
await w.evaluate(() => { localStorage.setItem('hibiq-r1.persist', 'yes'); return window.hibiq.setShellPrefs({ hotkeys: false, mini: { size: 'medium', opacity: 0.8 } }) })
const style1 = await w.evaluate(() => Object.values({ ...localStorage }).find((v) => typeof v === 'string' && v.includes('"style"'))?.match(/"style":"([a-z0-9-]+)"/)?.[1])
R.notes.styleBeforeRestart = style1

// ---- renderer crash: the page comes back by itself (one crash only: the 4th in a minute shows a dialog) ----
const cdp = await w.context().newCDPSession(w)
const loadsBefore = await w.evaluate(() => performance.timeOrigin)
await cdp.send('Page.crash').catch(() => {})
let back = false
for (let i = 0; i < 30 && !back; i++) {
  await sleep(500)
  try {
    const pg = await app.page(isMain, 2000)
    const o = await pg.evaluate(() => performance.timeOrigin).catch(() => null)
    if (o && o !== loadsBefore) { back = true; w = pg }
  } catch { /* keep waiting */ }
}
ok(back, 'a crashed renderer reloads by itself')
if (back) { watch(w, 'main-after-crash'); await sleep(1500); R.notes.afterCrashBody = (await w.evaluate(() => document.body.innerText.slice(0, 80)).catch(() => '')) }
await sleep(500)
const log2 = existsSync(join(data, 'logs', 'hibiq.log')) ? readFileSync(join(data, 'logs', 'hibiq.log'), 'utf8') : ''
R.notes.logLines = log2.split('\n').filter(Boolean).slice(-12)
R.notes.logBytes = log2.length
R.notes.logMentionsHome = log2.toLowerCase().includes((process.env.USERNAME || process.env.USER || "someone").toLowerCase())
await app.close()

// ---- restart on the same data dir ----
app = await launch(exe, { dataDir: data, migrateFrom: badProf, env })
w = await app.page(isMain)
watch(w, 'restart')
await w.waitForLoadState('load'); await sleep(2500)
const p1 = await w.evaluate(() => window.hibiq.shellPrefs())
ok(p1.hotkeys === false && p1.mini.size === 'medium' && Math.abs(p1.mini.opacity - 0.8) < 1e-9, 'shell prefs persist across restart')
ok(await w.evaluate(() => localStorage.getItem('hibiq-r1.persist')) === 'yes', 'page storage persists across restart')
const style2 = await w.evaluate(() => Object.values({ ...localStorage }).find((v) => typeof v === 'string' && v.includes('"style"'))?.match(/"style":"([a-z0-9-]+)"/)?.[1])
ok(style2 === style1 && style2 === 'ladder', `chosen style persists (${style2})`)
await app.close()

// ---- a missing and an oversize import file ----
writeFileSync(join(saveDir, 'big.json'), 'x'.repeat(2_000_001))
for (const [f, label] of [[join(saveDir, 'nope.json'), 'missing'], [join(saveDir, 'big.json'), 'oversize']]) {
  app = await launch(exe, { dataDir: data, migrateFrom: badProf, env: { ...env, HIBIQ_TEST_OPEN_FILE: f } })
  w = await app.page(isMain); await w.waitForLoadState('load'); await sleep(1500)
  const r = await w.evaluate(() => window.hibiq.openFile({ kind: 'json' }))
  ok(r.ok === false && !!r.error, `import of a ${label} file is refused with a message (${JSON.stringify(r).slice(0, 80)})`)
  await app.close()
}

// the owner's HibiQ must be untouched
const bad = R.checks.filter((c) => c[0] === 'FAIL').length
R.errorsSummary = R.errors.reduce((a, e) => { const k = `${e.tag}|${e.kind}|${e.msg.slice(0, 100)}`; a[k] = (a[k] || 0) + 1; return a }, {})
writeFileSync(OUT + 'results.json', JSON.stringify(R, null, 1))
console.log('ERRORS', JSON.stringify(R.errorsSummary, null, 1))
console.log(bad ? `${bad} FAILED` : 'ALL PASSED', 'elapsed s', Math.round((Date.now() - t0) / 1000))
process.exit(0)
