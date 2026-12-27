// The real app (WebView2) casting to a pretend speaker on this PC: real TLS, real Cast messages, real
// file download. Nothing on the network is asked or played (HIBIQ_TEST_CAST only takes a loopback address).
//   node tests/tauri-cast.mjs [path\to\hibiq.exe]     needs openssl on the path (Git Bash has it)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import tls from 'node:tls'
import { launch, sleep } from './tauri-launch.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }

// a certificate for this run only
const dir = mkdtempSync(join(tmpdir(), 'hibiq-cast-'))
const ssl = process.env.OPENSSL ?? 'openssl'
execFileSync(ssl, ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=pretend', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
const cert = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }
rmSync(dir, { recursive: true })

const vi = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128) } o.push(n); return Buffer.from(o) }
const str = (f, s) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([(f << 3) | 2]), vi(b.length), b]) }
const pack = (from, ns, v) => { const m = Buffer.concat([Buffer.from([8, 0]), str(2, from), str(3, '*'), str(4, ns), Buffer.from([40, 0]), str(6, JSON.stringify(v))]); const n = Buffer.alloc(4); n.writeUInt32BE(m.length); return Buffer.concat([n, m]) }
const unpack = (b) => { let i = 0; const o = {}; const num = () => { let n = 0, k = 0, x; do { x = b[i++]; n += (x & 127) * 2 ** (7 * k++) } while (x > 127); return n }; while (i < b.length) { const t = num(); if ((t & 7) === 0) num(); else { const n = num(); o[t >> 3] = b.subarray(i, i + n).toString(); i += n } } return { ns: o[4], v: JSON.parse(o[6]) } }
const NS = { r: 'urn:x-cast:com.google.cast.receiver', m: 'urn:x-cast:com.google.cast.media' }
const sp = { log: [], file: null, status: 0, playing: false, at: 0, since: 0, url: '' }
const now = () => sp.at + (sp.playing ? (Date.now() - sp.since) / 1000 : 0)
const server = tls.createServer(cert, (s) => {
  let buf = Buffer.alloc(0)
  const app = { appId: 'CC1AD845', transportId: 'web-1', sessionId: 's-1' }
  const media = (id) => s.write(pack('web-1', NS.m, { type: 'MEDIA_STATUS', requestId: id, status: [{ mediaSessionId: 3, playerState: sp.playing ? 'PLAYING' : 'PAUSED', currentTime: now() }] }))
  s.on('error', () => {})
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d])
    while (buf.length > 3 && buf.length >= 4 + buf.readUInt32BE(0)) {
      const n = buf.readUInt32BE(0)
      const { v } = unpack(buf.subarray(4, 4 + n))
      buf = buf.subarray(4 + n)
      if (v.type !== 'GET_STATUS' && v.type !== 'PING') sp.log.push(v.type)
      if (v.type === 'LAUNCH') s.write(pack('receiver-0', NS.r, { type: 'RECEIVER_STATUS', requestId: v.requestId, status: { volume: { level: 0.35 }, applications: [app] } }))
      else if (v.type === 'SET_VOLUME') s.write(pack('receiver-0', NS.r, { type: 'RECEIVER_STATUS', requestId: v.requestId, status: { volume: v.volume, applications: [app] } }))
      else if (v.type === 'LOAD') {
        sp.url = v.media.contentId; sp.mime = v.media.contentType; sp.title = v.media.metadata.title
        http.get(sp.url, { headers: { Range: 'bytes=0-' } }, (r) => {
          sp.status = r.statusCode
          const parts = []
          r.on('data', (x) => parts.push(x)).on('end', () => { sp.file = Buffer.concat(parts); sp.at = v.currentTime; sp.since = Date.now(); sp.playing = v.autoplay; media(v.requestId) })
        }).on('error', (e) => console.log('speaker could not fetch', e.message))
      } else if (['PLAY', 'PAUSE', 'SEEK', 'GET_STATUS'].includes(v.type) && v.mediaSessionId) {
        sp.at = v.type === 'SEEK' ? v.currentTime : now(); sp.since = Date.now()
        if (v.type === 'PLAY') sp.playing = true
        if (v.type === 'PAUSE') sp.playing = false
        media(v.requestId)
      }
    }
  })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const rate = 8000, n = 90 * rate, wav = Buffer.alloc(44 + n * 2)
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40)
for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin((i / rate) * 2764) * 3000), 44 + i * 2)

const app = await launch(process.argv[2] ?? 'src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_CAST: `127.0.0.1:${server.address().port}` } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await w.locator('input[type=file]').first().waitFor({ state: 'attached', timeout: 20000 })
await w.locator('input[type=file]').first().setInputFiles({ name: 'Test Artist - Test Tone.wav', mimeType: 'audio/wav', buffer: wav })
await w.waitForSelector('.dock-title:has-text("Test Tone")', { timeout: 15000 })
await w.waitForFunction(() => { const a = document.querySelector('audio'); return !!a && !a.paused && a.currentTime > 0.5 }, null, { timeout: 15000 })
await w.mouse.move(600, 600)
await w.getByRole('button', { name: 'More controls' }).click()
await w.locator('.fan-item', { hasText: 'Cast to a speaker' }).waitFor({ state: 'visible', timeout: 10000 })
await w.locator('.fan-item', { hasText: 'Cast to a speaker' }).click()
await w.waitForSelector('.cast-row:not(:disabled)', { timeout: 10000 })
// only ever the pretend speaker, picked by its name, never whatever discovery lists first
const row = w.locator('.cast-row', { hasText: 'Test speaker' })
ok((await row.count()) === 1, 'the speaker is listed')
if (!(await row.count())) { await app.close(); process.exit(1) }
await row.click()
await w.waitForSelector('.cast-row.on', { timeout: 5000 })
const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await sleep(100) } return false }
ok(await until(() => sp.file), 'the speaker fetched the song')
ok(sp.file?.equals(wav) && sp.status === 206 && sp.mime === 'audio/wav' && sp.title === 'Test Tone', `byte for byte (${sp.file?.length} bytes), with its name and type`)
await sleep(4500)
const el = () => w.evaluate(() => { const a = document.querySelector('audio'); return { at: a.currentTime, paused: a.paused, muted: a.muted } })
let s = await el()
ok(!s.paused && s.muted && Math.abs(s.at - now()) < 0.5, `the app runs along, silent (${(s.at - now()).toFixed(2)} s apart)`)
await w.screenshot({ path: 'reference/v38/real-cast.png' })
await w.getByRole('button', { name: 'Done' }).click()
await w.locator('.cast-row').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
await w.keyboard.press('Space')
ok(await until(() => sp.log.at(-1) === 'PAUSE', 4000), 'pause reaches the speaker')
await w.keyboard.press('Space')
ok(await until(() => sp.log.at(-1) === 'PLAY', 4000), 'play reaches the speaker')
await sleep(1800)
await w.evaluate(() => { document.querySelector('audio').currentTime = 50 })
ok(await until(() => sp.log.at(-1) === 'SEEK' && Math.abs(now() - 50) < 2, 4000), 'a jump reaches the speaker')
await sleep(4000)
s = await el()
ok(Math.abs(s.at - now()) < 0.5 && sp.log.filter((x) => x === 'SEEK').length === 1, `and they stay together (${(s.at - now()).toFixed(2)} s apart)`)
// the real window has a size of its own, so the stop is asked the way the panel asks it
await w.mouse.move(600, 500); await w.getByRole('button', { name: 'More controls' }).click()
await w.locator('.fan-item', { hasText: 'On Test speaker' }).waitFor({ state: 'visible', timeout: 10000 })
await w.locator('.fan-item', { hasText: 'On Test speaker' }).click()
await w.locator('.cast-row.on').waitFor({ state: 'visible', timeout: 10000 })
await w.locator('.cast-row.on').click()
ok(await until(() => sp.log.at(-1) === 'STOP', 4000), 'stop closes the player on the speaker')
await sleep(900)
const gone = await new Promise((r) => http.get(sp.url, () => r(false)).on('error', () => r(true)))
ok(gone, 'the file is no longer served')
s = await el()
ok(s.paused && !s.muted, 'and the song waits on this PC, paused')
await app.close()
server.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
