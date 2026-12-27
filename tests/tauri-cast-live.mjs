// 3.9 "Cast what's playing" in the real app (WebView2) against a pretend speaker on this PC: real
// TLS, real Cast messages, a real live WAV stream over HTTP. Nothing on the network is asked or
// played (HIBIQ_TEST_CAST only takes a loopback address). The app runs muted, so the sound itself is
// silence here: this checks the stream, its format and pace, the delay estimate, and every way the
// cast ends (stop, speaker lost, app quit). "Mute this PC while casting" is tested against the app's
// in-memory fake endpoint (HIBIQ_TEST_FAKE_MUTE=1 with the throwaway HIBIQ_DATA_DIR, see audio.rs
// fake_mute), never the real speakers. Before anything is cast the test checks that the fake is
// active, and stops with FAIL if it cannot tell. Also: kill the app mid-cast, relaunch, and the
// pc-mute.json marker is put back.
//   node tests/tauri-cast-live.mjs [path\to\hibiq.exe]     needs openssl on the path (Git Bash has it)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import tls from 'node:tls'
import { launch, sleep } from './tauri-launch.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(100) } return false }

const dir = mkdtempSync(join(tmpdir(), 'hibiq-cast-'))
execFileSync(process.env.OPENSSL ?? 'openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=pretend', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
const cert = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }
rmSync(dir, { recursive: true })

const vi = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128) } o.push(n); return Buffer.from(o) }
const str = (f, s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([(f << 3) | 2]), vi(b.length), b]) }
const pack = (from, ns, v) => { const m = Buffer.concat([Buffer.from([8, 0]), str(2, from), str(3, '*'), str(4, ns), Buffer.from([40, 0]), str(6, JSON.stringify(v))]); const n = Buffer.alloc(4); n.writeUInt32BE(m.length); return Buffer.concat([n, m]) }
const unpack = (b) => { let i = 0; const o = {}; const num = () => { let n = 0, k = 0, x; do { x = b[i++]; n += (x & 127) * 2 ** (7 * k++) } while (x > 127); return n }; while (i < b.length) { const t = num(); if ((t & 7) === 0) num(); else { const n = num(); o[t >> 3] = b.subarray(i, i + n).toString(); i += n } } return { ns: o[4], v: JSON.parse(o[6]) } }
const NS = { r: 'urn:x-cast:com.google.cast.receiver', m: 'urn:x-cast:com.google.cast.media' }

// the pretend speaker: fetches the live address, keeps a 1.5 s buffer like a real player would,
// and reports where it is in the sound (seconds played)
const BUFFER = 1.5
let sp
const fresh = () => (sp = { log: [], load: null, head: null, bytes: 0, firstByte: 0, playFrom: 0, res: null, sock: null, ended: false })
fresh()
const played = () => (sp.playFrom ? (Date.now() - sp.playFrom) / 1000 : 0)
const server = tls.createServer(cert, (s) => {
  let buf = Buffer.alloc(0)
  sp.sock = s
  const app = { appId: 'CC1AD845', transportId: 'web-1', sessionId: 's-1' }
  const media = (id) => s.write(pack('web-1', NS.m, { type: 'MEDIA_STATUS', requestId: id, status: [{ mediaSessionId: 3, playerState: sp.playFrom ? 'PLAYING' : 'BUFFERING', currentTime: played() }] }))
  s.on('error', () => {})
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d])
    while (buf.length > 3 && buf.length >= 4 + buf.readUInt32BE(0)) {
      const n = buf.readUInt32BE(0)
      const { v } = unpack(buf.subarray(4, 4 + n))
      buf = buf.subarray(4 + n)
      if (v.type !== 'GET_STATUS' && v.type !== 'PING') sp.log.push(v.type)
      if (v.type === 'LAUNCH') s.write(pack('receiver-0', NS.r, { type: 'RECEIVER_STATUS', requestId: v.requestId, status: { volume: { level: 0.35 }, applications: [app] } }))
      else if (v.type === 'LOAD') {
        sp.load = v
        http.get(v.media.contentId, { headers: { Range: 'bytes=0-' } }, (r) => {
          sp.res = r
          sp.status = r.statusCode
          sp.type = r.headers['content-type']
          r.on('data', (x) => {
            if (!sp.head) sp.head = Buffer.from(x.subarray(0, 44))
            if (!sp.firstByte) sp.firstByte = Date.now()
            sp.bytes += x.length
            // starts playing once BUFFER seconds of sound are in
            if (!sp.playFrom && sp.bytes - 44 >= BUFFER * 192000) sp.playFrom = Date.now()
          }).on('end', () => (sp.ended = true)).on('close', () => (sp.ended = true))
          media(v.requestId)
        }).on('error', (e) => { sp.ended = true; console.log('speaker could not fetch', e.message) })
      } else if (v.type === 'GET_STATUS' && v.mediaSessionId) media(v.requestId)
    }
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const exe = process.argv[2] ?? 'src-tauri/target/release/hibiq.exe'
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
// the fake mute endpoint is on only with both of these (and a throwaway data folder, which launch always sets)
const ENV = () => ({ HIBIQ_TEST_CAST: `127.0.0.1:${server.address().port}`, HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_FAKE_MUTE: '1' })
const tray = (w, id = '') => w.evaluate((i) => window.__TAURI__.core.invoke('test_tray', { id: i }), id)
const muted = async (w) => (await tray(w)).pcMuted
const marker = (app) => join(app.dataDir, 'pc-mute.json')
async function start(dataDir) {
  const app = await launch(exe, { dataDir, env: ENV() })
  const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  await w.waitForLoadState('load')
  await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
  await w.waitForFunction(() => !!window.__hibiqSearch, null, { timeout: 20000 })
  await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
  await until(() => w.evaluate(() => document.body.dataset.ytOn === '1'), 20000)
  await w.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() === 1, null, { timeout: 45000 })
  // GUARD: the mute checks must read the fake and never the real speakers. This build must contain the
  // fake, and before any cast the endpoint must read "not muted" as a boolean (the fake starts false). If
  // the PC's real speakers are already muted, or the answer is not a boolean, stop: it may be the real one.
  const exeBytes = readFileSync(exe)
  const pm = await muted(w).catch(() => undefined)
  if (!exeBytes.includes('fake-test-endpoint') || !exeBytes.includes('HIBIQ_TEST_FAKE_MUTE') || pm !== false) {
    console.log(`FAIL the fake mute endpoint is not active (build has it: ${exeBytes.includes('fake-test-endpoint')}, pcMuted before casting: ${pm}): stopping before anything is cast`)
    await app.close(); server.close(); process.exit(1)
  }
  console.log('PASS the fake mute endpoint is active (pcMuted reads false from the in-memory fake before any cast)')
  return { app, w }
}
async function openCast(w) {
  await w.mouse.move(600, 600)
  await w.getByRole('button', { name: 'More controls' }).click()
  const item = w.locator('.fan-item', { hasText: /Cast to a speaker|On Test speaker/ })
  await item.waitFor({ state: 'visible', timeout: 10000 })
  await item.click()
  await w.waitForSelector('.cast-row:not(:disabled)', { timeout: 10000 })
}

// 1. cast, stream, delay, nudge, stop
const DATA = mkdtempSync(join(tmpdir(), 'hibiq-castlive-data-'))
let { app, w } = await start(DATA)
await openCast(w)
// only ever the pretend speaker, picked by its name, never whatever discovery lists first
const row = w.locator('.cast-row', { hasText: 'Test speaker' })
if (!(await row.count())) { console.log('FAIL no pretend speaker listed: stopping before anything is cast'); await app.close(); process.exit(1) }
ok(/Test speaker/.test(await row.innerText()) && /Cast what's playing/.test(await row.innerText()), 'a YouTube song in the app offers "Cast what\'s playing"')
ok(!(await w.locator('.cast-why').count()), 'no "YouTube cannot be sent" line any more')
await row.click()
ok(await until(() => sp.load), 'the speaker was asked to load')
{
  const { readFileSync } = await import('node:fs')
  const log = readFileSync(join(app.dataDir, 'logs', 'hibiq.log'), 'utf8')
  ok(/cast live: listening to WebView2/.test(log), 'it listens to HibiQ\'s WebView2 processes, where its sound plays')
}
ok(sp.load?.media.streamType === 'LIVE' && sp.load.media.contentType === 'audio/wav' && /\.wav$/.test(sp.load.media.contentId) && sp.load.media.metadata.title === 'Levitating', `as a live WAV stream with the song's name (${sp.load?.media.streamType}, ${sp.load?.media.contentType})`)
ok(await until(() => sp.head), 'sound arrives')
const h = sp.head
ok(h && h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WAVE' && h.readUInt16LE(20) === 1 && h.readUInt16LE(22) === 2 && h.readUInt32LE(24) === 48000 && h.readUInt16LE(34) === 16, `WAV header: PCM, ${h?.readUInt16LE(22)} channels, ${h?.readUInt32LE(24)} Hz, ${h?.readUInt16LE(34)} bit`)
await sleep(2000)
const b0 = sp.bytes, t0 = Date.now()
await sleep(5000)
const pace = (sp.bytes - b0) / ((Date.now() - t0) / 1000)
ok(Math.abs(pace / 192000 - 1) < 0.1, `it keeps pace with real time, silence included (${Math.round(pace)} bytes a second, 192000 expected)`)
ok(await until(() => w.locator('.cast-delay span').innerText().then((t) => /Lyrics wait/.test(t)), 12000), 'the delay is measured')
const said = await w.locator('.cast-delay span').innerText()
const secs = Number(/([\d.]+) s/.exec(said)?.[1])
console.log('panel says:', said)
ok(secs >= BUFFER - 0.3 && secs <= BUFFER + 1.2, `the lyrics wait about as long as the speaker buffers (${secs} s, speaker ${BUFFER} s)`)
await w.getByRole('button', { name: 'Lyrics later' }).click()
await sleep(300)
const said2 = await w.locator('.cast-delay span').innerText()
ok(Math.abs(Number(/([\d.]+) s/.exec(said2)?.[1]) - secs - 0.1) < 0.25, `the nudge moves it (${said2})`)
await w.getByRole('button', { name: 'Lyrics earlier' }).click()
const muteSwitch = w.getByRole('switch', { name: 'Mute this PC while casting' })
ok((await muteSwitch.count()) === 1 && (await muteSwitch.getAttribute('aria-checked')) === 'false', '"Mute this PC while casting" is there and off by default')
ok((await muted(w)) === false && !existsSync(marker(app)), 'nothing muted and no marker before the switch is turned on')
await muteSwitch.click()
ok(await until(async () => (await muted(w)) === true, 5000), 'switch on: the (fake) PC endpoint is muted')
ok(existsSync(marker(app)) && /fake-test-endpoint/.test(readFileSync(marker(app), 'utf8')), 'pc-mute.json marker written with the fake device')
await muteSwitch.click()
ok(await until(async () => (await muted(w)) === false, 5000) && !existsSync(marker(app)), 'switch off: unmuted, marker removed')
await muteSwitch.click()
ok(await until(async () => (await muted(w)) === true, 5000) && existsSync(marker(app)), 'switch on again for the stop below')
const m0 = sp.bytes
await sleep(2000)
ok(sp.bytes - m0 > 300000, `the speaker keeps getting the sound (${sp.bytes - m0} bytes in 2 s)`)
await w.screenshot({ path: 'reference/3.9/cast-live.png' })
await w.locator('.cast-row.on').click()
ok(await until(() => sp.log.at(-1) === 'STOP', 4000), 'stop closes the player on the speaker')
ok(await until(() => sp.ended, 8000), 'and the stream ends')
ok(await until(async () => (await muted(w)) === false && !existsSync(marker(app)), 5000), 'stop: the PC is unmuted and the marker is gone')
const url = sp.load.media.contentId
const answer = (f, ms = 5000) => Promise.race([w.evaluate(f), sleep(ms).then(() => 'no answer')])
console.log('page answers right after the stop:', await answer(() => typeof window.__hibiqSearchPlayer))
ok((await answer(() => window.__hibiqSearchPlayer.getState().playing)) === true, 'the page answers and the song plays on, on this PC')
await sleep(600)
ok(await Promise.race([new Promise((r) => http.get(url, { agent: false }, () => r(false)).on('error', () => r(true))), sleep(4000).then(() => false)]), 'nothing is served any more')

// 2. the speaker goes away mid-cast
fresh()
await row.click()
ok(await until(() => sp.head), 'cast again after a stop')
ok(await until(async () => (await muted(w)) === true, 5000) && existsSync(marker(app)), 'the saved "mute" choice applies to the new cast: PC muted, marker written')
await sleep(1500)
sp.sock.destroy()
ok(await until(() => sp.ended, 25000), 'speaker lost: the stream stops')
ok(await until(() => w.locator('.cast-row.on').count().then((n) => n === 0), 25000), 'and the panel is back to choosing a speaker')
ok(await until(async () => (await muted(w)) === false && !existsSync(marker(app)), 5000), 'speaker lost: the PC is unmuted and the marker is gone')
await w.getByRole('button', { name: 'Done' }).click().catch(() => {})

// 3. quitting HibiQ while casting
fresh()
await openCast(w)
await row.click()
await until(() => sp.head)
await sleep(1500)
ok(await until(async () => (await muted(w)) === true, 5000), 'before quitting: the (fake) PC is muted')
await w.evaluate(() => window.__TAURI__.core.invoke('test_tray', { id: 'quit' })).catch(() => {})
ok(await until(() => sp.log.includes('STOP'), 6000), 'quit: the speaker is told to stop')
ok(await until(() => sp.ended, 8000), 'quit: the stream ends')
ok(await until(() => !existsSync(marker(app)), 5000), 'quit: the marker is gone')
await app.close()

// 4. the app is killed mid-cast with the PC muted: the marker stays, and the next launch puts it back
fresh()
;({ app, w } = await start(DATA))
await openCast(w)
await w.locator('.cast-row', { hasText: 'Test speaker' }).click()
ok(await until(() => sp.head), 'cast again in a new run')
ok(await until(async () => (await muted(w)) === true, 5000) && existsSync(marker(app)), 'new run: PC muted, marker written')
const mk = JSON.parse(readFileSync(marker(app), 'utf8'))
ok(mk.device === 'fake-test-endpoint' && mk.was === false, `marker holds the prior state (${JSON.stringify(mk)})`)
app.child.kill()
await sleep(1500)
ok(existsSync(marker(app)), 'killed mid-cast: the marker is still there')
await app.browser.close().catch(() => {})
fresh()
;({ app, w } = await start(DATA))
ok(!existsSync(marker(app)), 'relaunch: the marker is restored and removed')
ok((await muted(w)) === false, 'relaunch: the (fake) PC reads not muted')
ok(/the PC was left muted by a cast: put back/.test(readFileSync(join(app.dataDir, 'logs', 'hibiq.log'), 'utf8')), 'relaunch: the log says the mute was put back')
await app.close()
server.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
