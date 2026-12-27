// The in-app YouTube player, for real, in the built desktop app: 20 song changes (next, previous,
// pick from the queue) and 25 s of steady play. Fresh temp profile, muted, no media player touched.
// Needs no API key: songs are queued by video id. Results: reference/overnight/yt-<label>.json
//   npx vite build && node tests/yt-switch.mjs <label> [circle]
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const label = process.argv[2] || 'run'
const look = process.argv[3] || 'bar'
mkdirSync('reference/overnight', { recursive: true })
// embeddable official uploads (ids checked by the run itself: a player error fails the switch)
const SONGS = [
  ['dQw4w9WgXcQ', 'Never Gonna Give You Up', 'Rick Astley', 213000],
  ['fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen', 355000],
  ['OPf0YbXqDm0', 'Uptown Funk', 'Mark Ronson', 270000],
  ['hTWKbfoikeg', 'Smells Like Teen Spirit', 'Nirvana', 279000],
  ['1w7OgIMMRc4', "Sweet Child O' Mine", "Guns N' Roses", 356000],
  ['btPJPFnesV4', 'Eye of the Tiger', 'Survivor', 245000],
]
const app = await electron.launch({
  args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-yt-'))],
  env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' },
})
const w = await app.firstWindow()
const errs = []
w.on('pageerror', (e) => errs.push(e.message))
await w.waitForLoadState('domcontentloaded')
if (look !== 'bar') {
  await w.evaluate((l) => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: l }, version: 5 })) }, look)
  await w.reload()
  await w.waitForLoadState('domcontentloaded')
}
await w.waitForTimeout(1500)
await w.evaluate((songs) => {
  const s = window.__hibiqSearch
  window.__ytLog = []
  const items = songs.map(([videoId, title, artist, durationMs]) => ({ videoId, title, artist, rawTitle: title, channel: artist, thumb: '', durationMs }))
  s.playNow(items[0])
  for (const it of items.slice(1)) s.addToQueue(it)
  // count every seek and reload our code sends to either player
  window.__ytCount = { seek: 0, load: 0 }
  setInterval(() => {
    for (const p of [s.active(), s.spare()]) {
      if (!p || p.__wrapped) continue
      p.__wrapped = true
      const sk = p.seekTo.bind(p)
      p.seekTo = (...a) => { window.__ytCount.seek++; window.__ytLog.push(['seek', performance.now(), a[0]]); return sk(...a) }
      const ld = p.loadVideoById.bind(p)
      p.loadVideoById = (...a) => { window.__ytCount.load++; return ld(...a) }
    }
  }, 20)
}, SONGS)

const playingId = () => w.evaluate(() => {
  const p = window.__hibiqSearch.active()
  if (!p) return null
  const st = p.getPlayerState()
  return { id: p.getVideoData?.()?.video_id, st, t: p.getCurrentTime() }
})
async function waitPlaying(id, limit = 15000) {
  const t0 = Date.now()
  let first = null
  while (Date.now() - t0 < limit) {
    const s = await playingId()
    if (s && s.id === id && s.st === 1) {
      first ??= { at: Date.now(), t: s.t }
      // playing for real: the clock moved past where it started
      if (s.t > first.t + 0.05) return first.at - t0
    }
    await new Promise((r) => setTimeout(r, 40))
  }
  return null
}
const res = { label, look, first: null, switches: [], steady: null, seeksBySwitch: 0, errors: [] }
res.first = await waitPlaying(SONGS[0][0], 25000)
console.log('first song plays after', res.first, 'ms')
await w.waitForTimeout(6000) // let the queue settle and the spare (if any) preload
const ops = ['next', 'next', 'prev', 'pick3', 'next', 'prev', 'prev', 'pick5', 'prev', 'next', 'pick0', 'next', 'next', 'pick4', 'prev', 'next', 'pick2', 'next', 'prev', 'pick1']
for (const op of ops) {
  const before = await w.evaluate(() => window.__hibiqSearchPlayer.getState().index)
  const target = op === 'next' ? Math.min(before + 1, SONGS.length - 1) : op === 'prev' ? Math.max(0, before - 1) : Number(op.slice(4))
  const c0 = await w.evaluate(() => ({ ...window.__ytCount }))
  await w.evaluate(([op, i]) => {
    const s = window.__hibiqSearch
    // prev within 3 s of a start goes back a song; later it restarts the song (like every player)
    if (op === 'next') s.next()
    else if (op === 'prev') s.playIndex(i)
    else s.playIndex(i)
  }, [op, target])
  const ms = await waitPlaying(SONGS[target][0])
  const c1 = await w.evaluate(() => ({ ...window.__ytCount }))
  res.switches.push({ op, to: target, ms, seeks: c1.seek - c0.seek, loads: c1.load - c0.load })
  console.log(op.padEnd(6), '->', target, ms === null ? 'FAILED' : `${ms} ms`, `seeks ${c1.seek - c0.seek} loads ${c1.load - c0.load}`)
  await w.waitForTimeout(op === 'next' ? 4000 : 2500)
}
// steady play: 25 s, sample the video clock against the wall clock every 100 ms
res.steady = await w.evaluate(async () => {
  const p = window.__hibiqSearch.active()
  const c0 = window.__ytCount.seek
  const out = { samples: 0, stalls: 0, buffering: 0, jumps: 0, maxGapMs: 0 }
  let last = p.getCurrentTime()
  let lastWall = performance.now()
  let stillFor = 0
  for (let i = 0; i < 250; i++) {
    await new Promise((r) => setTimeout(r, 100))
    const t = p.getCurrentTime()
    const now = performance.now()
    const dv = (t - last) * 1000
    const dw = now - lastWall
    out.samples++
    if (p.getPlayerState() === 3) out.buffering++
    if (dv < 1) { stillFor += dw; out.maxGapMs = Math.max(out.maxGapMs, stillFor) } else stillFor = 0
    if (dv < 1 && p.getPlayerState() === 1) out.stalls++
    if (Math.abs(dv - dw) > 400) out.jumps++
    last = t
    lastWall = now
  }
  out.seeksDuringSteady = window.__ytCount.seek - c0
  return out
})
const ok = res.switches.filter((s) => s.ms !== null)
const sorted = ok.map((s) => s.ms).sort((a, b) => a - b)
res.summary = {
  worked: `${ok.length}/${res.switches.length}`,
  medianMs: sorted[Math.floor(sorted.length / 2)] ?? null,
  p90Ms: sorted[Math.floor(sorted.length * 0.9)] ?? null,
  maxMs: sorted.at(-1) ?? null,
  under1500: ok.filter((s) => s.ms <= 1500).length,
  seeksDuringSwitches: res.switches.reduce((a, s) => a + s.seeks, 0),
}
res.errors = errs
console.log(JSON.stringify(res.summary), JSON.stringify(res.steady))
await w.screenshot({ path: `reference/overnight/yt-${label}.png` })
writeFileSync(`reference/overnight/yt-${label}.json`, JSON.stringify(res, null, 1))
await app.close()
