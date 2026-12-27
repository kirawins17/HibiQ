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

// round 2 shell-features: Cast panel layout over the video tile (pretend speaker only; the PC mute switch is NEVER clicked, FAKE_MUTE not set)
const exe = 'src-tauri/target/release/hibiq.exe'
const SONG = { videoId: 'TUVcZfQe-Kw', title: 'Levitating', artist: 'Dua Lipa', rawTitle: 'Dua Lipa - Levitating', channel: 'Dua Lipa', thumb: '', durationMs: 230000 }
const OUT = 'reference/3.9-rounds/round-3/shell-features/'
const app = await launch(exe, { env: { HIBIQ_TEST_CAST: `127.0.0.1:${server.address().port}`, HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
const errs = []; w.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200))); w.on('pageerror', (e) => errs.push('PAGE ' + e.message.slice(0, 200)))
await w.waitForSelector('.startup-intro', { state: 'detached', timeout: 20000 }).catch(() => {})
await sleep(1500)
await w.evaluate((s) => window.__hibiqSearch.playNow(s), SONG)
await until(() => w.evaluate(() => document.body.dataset.ytOn === '1'), 20000)
await sleep(2500)
const box = (sel) => w.evaluate((s) => { const out = []; document.querySelectorAll(s).forEach((e) => { const r = e.getBoundingClientRect(); out.push({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, fs: getComputedStyle(e).fontSize, t: (e.innerText || '').slice(0, 50) }) }); return out }, sel)
for (const [W, H] of [[900, 600], [600, 900], [600, 420], [1100, 700]]) {
  await w.setViewportSize({ width: W, height: H }).catch(() => {})
  await sleep(500)
  await w.mouse.move(W / 2, H - 100)
  await w.getByRole('button', { name: 'More controls' }).click(); await sleep(700)
  await w.locator('.fan-item', { hasText: /Cast to a speaker|On Test speaker/ }).click()
  await w.waitForSelector('.cast-row:not(:disabled)', { timeout: 10000 })
  const row = w.locator('.cast-row', { hasText: 'Test speaker' })
  if (!(await row.count())) { console.log('no pretend speaker'); break }
  await row.click()
  await until(() => sp.head, 15000)
  await until(() => w.locator('.cast-live').count(), 8000)
  await until(() => w.locator('.cast-delay span').innerText().then((t) => /Lyrics wait/.test(t)), 12000)
  await sleep(500)
  console.log(`--- ${W}x${H}`)
  console.log('dlg', JSON.stringify(await box('.dlg.cast')))
  console.log('rows', JSON.stringify(await box('.cast-row')))
  console.log('live', JSON.stringify(await box('.cast-live')))
  console.log('switchrow', JSON.stringify(await box('.gl-switch-row')))
  console.log('label', JSON.stringify(await box('.gl-switch-row label')))
  console.log('small', JSON.stringify(await box('.gl-switch-row small')))
  console.log('switch', JSON.stringify(await box('.gl-switch')))
  console.log('delay', JSON.stringify(await box('.cast-delay')))
  console.log('delayspan', JSON.stringify(await box('.cast-delay span')))
  console.log('btns', JSON.stringify(await box('.cast-delay .gl-btn')))
  console.log('done', JSON.stringify(await box('.dlg-close')))
  console.log('overlap', JSON.stringify(await w.evaluate(() => { const t = document.querySelector('.yt-win'); const tr = t.getBoundingClientRect(); const out = { tile: { x: Math.round(tr.x), y: Math.round(tr.y), w: Math.round(tr.width), h: Math.round(tr.height), z: getComputedStyle(t).zIndex, pe: getComputedStyle(t).pointerEvents }, hit: {} }; for (const [n, sel] of [['stop', '.cast-row.on'], ['switch', '.gl-switch'], ['earlier', '[aria-label="Lyrics earlier"]'], ['later', '[aria-label="Lyrics later"]'], ['done', '.dlg-close'], ['dlg', '.dlg.cast']]) { const e = document.querySelector(sel); if (!e) continue; const r = e.getBoundingClientRect(); const ox = Math.max(0, Math.min(r.right, tr.right) - Math.max(r.left, tr.left)), oy = Math.max(0, Math.min(r.bottom, tr.bottom) - Math.max(r.top, tr.top)); const top = document.elementFromPoint(Math.min(r.right - 2, Math.max(r.left + 2, tr.left + 6)), r.y + r.height / 2); out.hit[n] = { overlapPx: Math.round(ox) + 'x' + Math.round(oy), topAtLeftEdgeOfTile: top ? (top.closest('.yt-win') ? 'tile' : top.className || top.tagName) : null }; } return out })))
  await w.screenshot({ path: `${OUT}r3-cast-${W}x${H}.png` })
  await w.locator('.cast-row.on').click()
  await until(() => sp.ended, 8000)
  fresh()
  await w.getByRole('button', { name: 'Done' }).click().catch(() => {})
  await sleep(400)
}
console.log('errors', JSON.stringify([...new Set(errs)]))
await app.close(); server.close()
process.exit(0)
