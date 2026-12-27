// Spotify integration without real credentials: Spotify's accounts, Web API and Web Playback SDK
// are mocked at the network layer; LRCLIB is real. Checks PKCE login, token refresh, polling sync
// (latency jitter, seek, pause, track change, 429), SDK path and its non-Premium fallback.
// Usage: node tests/spotify-mock.mjs [baseUrl]
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { BASE } from './url.mjs'
const results = []
const ok = (name, pass, detail = '') => {
  results.push({ name, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}
const CLIENT = '0123456789abcdef0123456789abcdef'
const TRACKS = [
  { id: 'trk1', name: 'Blinding Lights', duration_ms: 200040, artists: [{ name: 'The Weeknd' }], album: { name: 'After Hours', images: [{ url: 'https://i.scdn.co/image/cover-a', width: 300 }] } },
  { id: 'trk2', name: 'Someone Like You', duration_ms: 285240, artists: [{ name: 'Adele' }], album: { name: '21', images: [{ url: 'https://i.scdn.co/image/cover-bright', width: 300 }] } },
]

// server-side truth for the fake player
const player = { idx: 0, base: 30_000, at: Date.now(), playing: true }
const truth = () => (player.playing ? player.base + (Date.now() - player.at) : player.base)
const seek = (ms) => Object.assign(player, { base: ms, at: Date.now() })
const pause = (p) => Object.assign(player, { base: truth(), at: Date.now(), playing: !p })

const calls = { token: [], poll: 0, rateLimited: 0, transfer: 0 }
let force429 = 0

const browser = await chromium.launch({ args: ['--use-gl=angle'] })
const ctx = await browser.newContext({ viewport: { width: 1400, height: 820 } })
const errors = []

await ctx.route('https://accounts.spotify.com/authorize**', async (route) => {
  const u = new URL(route.request().url())
  const ok1 = u.searchParams.get('code_challenge_method') === 'S256' && u.searchParams.get('client_id') === CLIENT && u.searchParams.get('redirect_uri') === `${BASE}/callback` && (u.searchParams.get('code_challenge') ?? '').length === 43
  route.fulfill({ status: 302, headers: { location: `${BASE}/callback?code=${ok1 ? 'good-code' : 'bad'}&state=${u.searchParams.get('state')}` } })
})
await ctx.route('https://accounts.spotify.com/api/token', async (route) => {
  const body = new URLSearchParams(route.request().postData() ?? '')
  calls.token.push(Object.fromEntries(body))
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
  if (body.get('grant_type') === 'authorization_code' && body.get('code') === 'good-code' && (body.get('code_verifier') ?? '').length >= 43 && !body.get('client_secret'))
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: 'acc-1', refresh_token: 'ref-1', expires_in: 3600 }) })
  if (body.get('grant_type') === 'refresh_token' && body.get('refresh_token') === 'ref-1')
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ access_token: 'acc-2', expires_in: 3600 }) })
  route.fulfill({ status: 400, headers: cors, body: JSON.stringify({ error: 'invalid_grant' }) })
})
await ctx.route('https://api.spotify.com/v1/**', async (route) => {
  const req = route.request()
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' }
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  const url = new URL(req.url())
  if (url.pathname === '/v1/me/player' && req.method() === 'PUT') {
    calls.transfer++
    return route.fulfill({ status: 204, headers: cors })
  }
  if (url.pathname === '/v1/me/player/currently-playing') {
    calls.poll++
    if (force429 > 0) {
      force429--
      calls.rateLimited++
      return route.fulfill({ status: 429, headers: { ...cors, 'retry-after': '1', 'access-control-expose-headers': 'Retry-After' }, body: '' })
    }
    // jittered latency: the server "measures" progress somewhere inside the round trip
    const before = 20 + Math.random() * 120
    const after = 20 + Math.random() * 120
    await new Promise((r) => setTimeout(r, before))
    const body = JSON.stringify({ is_playing: player.playing, progress_ms: Math.round(truth()), currently_playing_type: 'track', item: { ...TRACKS[player.idx], type: 'track' } })
    await new Promise((r) => setTimeout(r, after))
    return route.fulfill({ status: 200, headers: cors, body })
  }
  route.fulfill({ status: 404, headers: cors, body: '{}' })
})
await ctx.route('https://i.scdn.co/image/*', (route) =>
  route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: readFileSync(resolve(`tests/fixtures/${route.request().url().split('/').pop()}.png`)) }),
)

const page = await ctx.newPage()
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.exposeFunction('truthPos', () => truth())

// ---------- PKCE login ----------
await page.goto(BASE)
await page.getByRole('button', { name: 'More ways to connect' }).click()
await page.getByLabel(/Client ID/).fill(CLIENT)
await page.getByRole('button', { name: /^Log in/ }).click()
await page.waitForURL(`${BASE}/`)
await page.waitForFunction(() => document.querySelector('.chip-title')?.textContent === 'Blinding Lights', null, { timeout: 15000 })
const exch = calls.token.find((c) => c.grant_type === 'authorization_code')
ok('PKCE: S256 authorize -> callback -> token exchange, no secret', !!exch && !exch.client_secret && exch.redirect_uri === `${BASE}/callback` && exch.code_verifier?.length === 64)
ok('PKCE: tokens stored, URL cleaned', await page.evaluate(() => !!JSON.parse(localStorage.getItem('hibiq.tokens'))?.refresh && location.pathname === '/'))

// ---------- lyrics from LRCLIB for the polled track ----------
await page.waitForFunction(() => !!document.querySelector('.style-wrap'), null, { timeout: 20000 })
ok('polling: track picked up and LRCLIB lyrics shown', true)
await page.screenshot({ path: 'reference/screens/spotify-polling-reel.png' })

// drift sampler: 6 s of frames
const sampleDrift = (secs) =>
  page.evaluate(async (secs) => {
    const { clock } = await import('/src/core/clock.ts')
    const ds = []
    const end = performance.now() + secs * 1000
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, 120))
      const t0 = performance.now()
      const truth = await window.truthPos()
      const rt = performance.now() - t0
      ds.push(Math.abs(clock.position(t0 + rt / 2) - truth))
    }
    ds.sort((a, b) => a - b)
    return { p50: ds[Math.floor(ds.length / 2)], p95: ds[Math.floor(ds.length * 0.95)], max: ds.at(-1), n: ds.length }
  }, secs)

const d1 = await sampleDrift(6)
ok('polling: drift under 150 ms (p95) with 40-280 ms RTT jitter', d1.p95 < 150, JSON.stringify(roundAll(d1)))

seek(120_000)
await page.waitForTimeout(1600)
const d2 = await sampleDrift(3)
ok('polling: re-syncs after a seek', d2.p95 < 150, JSON.stringify(roundAll(d2)))

pause(true)
await page.waitForTimeout(1600)
const paused = await page.evaluate(async () => {
  const { clock } = await import('/src/core/clock.ts')
  const a = clock.position()
  await new Promise((r) => setTimeout(r, 600))
  return { frozen: Math.abs(clock.position() - a) < 1, chip: document.querySelector('.chip-artist')?.textContent }
})
ok('polling: pause freezes lyrics and shows paused', paused.frozen && /paused/.test(paused.chip ?? ''), JSON.stringify(paused))
pause(false)

Object.assign(player, { idx: 1, base: 5_000, at: Date.now(), playing: true })
await page.waitForFunction(() => document.querySelector('.chip-title')?.textContent === 'Someone Like You', null, { timeout: 5000 })
await page.waitForTimeout(2500)
const d3 = await sampleDrift(3)
ok('polling: track change loads new lyrics and re-anchors', d3.p95 < 150, JSON.stringify(roundAll(d3)))
const pal = await page.evaluate(async () => (await import('/src/state/playback.ts')).usePlayback.getState().palette)
ok('palette from bright yellow cover keeps light text', pal.text.toLowerCase() >= '#e', JSON.stringify(pal))
await page.keyboard.press('2')
await page.waitForTimeout(1500)
await page.screenshot({ path: 'reference/screens/spotify-bright-cover-karaoke.png' })

force429 = 1
await page.waitForTimeout(3500)
const notice429 = await page.evaluate(() => document.querySelector('.notice')?.textContent ?? null)
ok('polling: 429 backs off per Retry-After and recovers', calls.rateLimited === 1 && !notice429, `polls=${calls.poll} limited=${calls.rateLimited} notice=${notice429}`)

// ---------- token refresh ----------
await page.evaluate(() => {
  const t = JSON.parse(localStorage.getItem('hibiq.tokens'))
  t.expiresAt = Date.now() - 1000
  localStorage.setItem('hibiq.tokens', JSON.stringify(t))
})
await page.waitForTimeout(2200)
const refreshed = calls.token.filter((c) => c.grant_type === 'refresh_token')
ok('token refresh: expired access token refreshed once with refresh_token, no secret', refreshed.length === 1 && !refreshed[0].client_secret && (await page.evaluate(() => JSON.parse(localStorage.getItem('hibiq.tokens')).access)) === 'acc-2', `refresh calls=${refreshed.length}`)

// ---------- Web Playback SDK path (fake SDK) ----------
const fakeSdk = (mode) => `
window.Spotify = { Player: class {
  constructor(o){ this.o=o; this.l={}; this.pos=42000; this.at=performance.now(); }
  addListener(e,cb){ this.l[e]=cb; return true }
  state(){ return { paused:false, position: this.pos + (performance.now()-this.at), duration: 285240,
    track_window:{ current_track:{ id:'trk2', name:'Someone Like You', duration_ms:285240, artists:[{name:'Adele'}], album:{ name:'21', images:[{url:'https://i.scdn.co/image/cover-bright', width:300}] } } } } }
  connect(){ setTimeout(()=>{ this.o.getOAuthToken(t=>{ window.__sdkToken=t;
      if ('${mode}'==='premium'){ this.l.ready({device_id:'dev-1'}); this.l.player_state_changed(this.state()) }
      else this.l.account_error({message:'premium required'}) }) }, 50); return Promise.resolve(true) }
  getCurrentState(){ return Promise.resolve(this.state()) }
  disconnect(){}
}}; window.onSpotifyWebPlaybackSDKReady && window.onSpotifyWebPlaybackSDKReady();`

for (const mode of ['premium', 'free']) {
  await ctx.unroute('https://sdk.scdn.co/spotify-player.js').catch(() => {})
  await ctx.route('https://sdk.scdn.co/spotify-player.js', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: fakeSdk(mode) }))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  await p.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('hibiq.settings') || '{"state":{},"version":1}')
    s.state.preferSdk = true
    localStorage.setItem('hibiq.settings', JSON.stringify(s))
  })
  const transfersBefore = calls.transfer
  await p.goto(BASE)
  await p.waitForTimeout(2500)
  const st = await p.evaluate(async () => {
    const { usePlayback } = await import('/src/state/playback.ts')
    const { clock } = await import('/src/core/clock.ts')
    const s = usePlayback.getState()
    return { transport: s.transport, title: s.track?.title, pos: clock.position(), token: window.__sdkToken }
  })
  if (mode === 'premium') ok('SDK (Premium): player ready, playback transferred, state drives the clock', st.transport === 'sdk' && st.title === 'Someone Like You' && st.pos > 42000 && calls.transfer > transfersBefore && st.token === 'acc-2', JSON.stringify(st))
  else ok('SDK (non-Premium): account_error falls back to polling', st.transport === 'poll' && !!st.title, JSON.stringify(st))
  await p.close()
}

const relevant = errors.filter((e) => !/favicon|Failed to load resource/.test(e))
ok('no console errors during Spotify flows', relevant.length === 0, relevant.slice(0, 3).join(' | '))
writeFileSync('reference/spotify-mock-results.json', JSON.stringify({ results, calls: { ...calls, token: calls.token.map((c) => c.grant_type) } }, null, 2))
await browser.close()
process.exit(results.every((r) => r.pass) ? 0 : 1)

function roundAll(o) {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]))
}
