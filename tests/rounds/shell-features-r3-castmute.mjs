// 3.9 "Cast what's playing" in the real app (WebView2) against a pretend speaker on this PC: real
// TLS, real Cast messages, a real live WAV stream over HTTP. Nothing on the network is asked or
// played (HIBIQ_TEST_CAST only takes a loopback address). The app runs muted, so the sound itself is
// silence here: this checks the stream, its format and pace, the delay estimate, and every way the
// cast ends (stop, speaker lost, app quit). "Mute this PC while casting" is NOT switched on: it mutes
// the PC's real default speakers (IAudioEndpointVolume), and tests never touch the owner's real
// audio. Only the switch itself is checked (present, off by default). The mute path needs an
// in-app test fake before it can be tested again.
//   node tests/tauri-cast-live.mjs [path\to\hibiq.exe]     needs openssl on the path (Git Bash has it)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import tls from 'node:tls'
import { launch, sleep } from '../tauri-launch.mjs'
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

// ---- round 2 shell-features: Cast panel "sending all of this PC's sound" line, and the PC mute switch with the in-app fake
// (HIBIQ_TEST_FAKE_MUTE=1 + HIBIQ_DATA_DIR: the mute is a flag in memory, never the real speakers)
import { existsSync } from 'node:fs'
const exe = 'src-tauri/target/release/hibiq.exe'
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const dataDir = mkdtempSync(join(tmpdir(), 'hibiq-r2mute-'))
const env = { HIBIQ_TEST_CAST: `127.0.0.1:${server.address().port}`, HIBIQ_TEST_HOOKS: '1', HIBIQ_TEST_FAKE_MUTE: '1' }
const marker = join(dataDir, 'pc-mute.json')
const tray = (w) => w.evaluate(() => window.__TAURI__.core.invoke('test_tray', { id: 'noop' }))
const state = async (w, label) => { const t = await tray(w); const m = existsSync(marker) ? readFileSync(marker, 'utf8') : null; console.log(label, JSON.stringify({ pcMuted: t.pcMuted, marker: m })); return { t, m } }
let app
process.on('uncaughtException', async (e) => { console.log('ERR', String(e.message).slice(0, 300)); await app?.close(); process.exit(1) })
const open = async (a) => {
  const w = await a.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
  await w.waitForLoadState('load')
  await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
  await sleep(1500)
  return w
}
const startCast = async (w, injectPc) => {
  if (injectPc) await w.evaluate(() => { const o = window.hibiq.castLive; window.hibiq.castLive = (id, op, cb) => o(id, op, (r) => { cb(r); if (r && r.state) cb({ capture: 'pc' }) }) })
  await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
  await until(() => w.evaluate(() => document.body.dataset.ytOn === '1'), 20000)
  await sleep(2000)
  await w.mouse.move(450, 700)
  await w.getByRole('button', { name: 'More controls' }).click(); await sleep(700)
  await w.locator('.fan-item', { hasText: /Cast to a speaker|On Test speaker/ }).click()
  await w.waitForSelector('.cast-row:not(:disabled)', { timeout: 10000 })
  await w.locator('.cast-row', { hasText: 'Test speaker' }).click()
  await until(() => sp.head, 15000)
  await until(() => w.locator('.cast-live').count(), 8000)
  await sleep(1500)
}
// Part A: capture line. app (real) then pc (injected report)
app = await launch(exe, { dataDir, env })
let w = await open(app)
const errs = []; w.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200))); w.on('pageerror', (e) => errs.push('PAGE ' + e.message.slice(0, 200)))
await startCast(w, true)
await sleep(3000)
console.log('wrapped?', await w.evaluate(() => window.hibiq.castLive.toString().slice(0, 60)), 'cast-note count', await w.locator('.cast-note').count(), 'dlg text', (await w.locator('.dlg.cast').innerText()).replace(/\s+/g,' ').slice(0,300))
console.log('capture line text (injected pc report):', JSON.stringify(await w.locator('.cast-note').allInnerTexts()))
await w.screenshot({ path: OUT + 'cast-pc-line.png' })
// Part B: the switch
await state(w, 'B0 after start, before switch')
const sw = w.locator('.gl-switch')
console.log('switch checked', await sw.getAttribute('aria-checked'))
await sw.click(); await sleep(800)
await state(w, 'B1 switch ON'); console.log('  switch checked', await sw.getAttribute('aria-checked'))
await sw.click(); await sleep(800)
await state(w, 'B2 switch OFF'); console.log('  switch checked', await sw.getAttribute('aria-checked'))
await sw.click(); await sleep(800)
await state(w, 'B3 switch ON again')
await w.locator('.cast-row.on').click(); await until(() => sp.ended, 8000); await sleep(1000)
await state(w, 'B4 after Stop')
console.log('errors A/B', JSON.stringify([...new Set(errs)]))
await w.getByRole('button', { name: 'Done' }).click().catch(() => {})
// Part C: kill mid-cast with the mute on
fresh()
await startCast(w, false)
console.log('capture line (no injection):', JSON.stringify(await w.locator('.cast-note').allInnerTexts()))
console.log('LOG', readFileSync(join(dataDir, 'logs', 'hibiq.log'), 'utf8').split('\n').filter((l) => /capture|cast/i.test(l)).slice(-12).join(' // '))
if ((await sw.getAttribute('aria-checked')) !== 'true') { await sw.click(); await sleep(800) }
const c1 = await state(w, 'C1 mute ON, about to kill')
const pid = app.child.pid
process.kill(pid, 'SIGKILL'); await sleep(1500)
await app.browser.close().catch(() => {})
console.log('C2 after kill: marker still there?', existsSync(marker), existsSync(marker) ? readFileSync(marker, 'utf8') : '')
fresh()
app = await launch(exe, { dataDir, env })
w = await open(app)
await state(w, 'C3 after relaunch on the same data dir')
const logf = join(dataDir, 'logs', 'hibiq.log')
console.log('C4 log lines about the mute:', existsSync(logf) ? readFileSync(logf, 'utf8').split('\n').filter((l) => /muted|mute|capture/i.test(l)).slice(-12) : 'no log file')
await app.close(); server.close()
process.exit(0)
