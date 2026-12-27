// Long-intro music videos: does the intro shift put the first line where it is in the video?
// Truth comes from LRCLIB itself: for these songs LRCLIB has one record synced to the album cut and
// one synced to the music video. Predicted first line = album record's first line + our shift
// (video length from the YouTube player minus album length from iTunes). No key needed; the run uses a
// fresh profile, muted, and never touches the installed app.
import { _electron as electron } from '@playwright/test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SONGS = [
  ['qrO4YZeyl0I', 'Bad Romance', 'Lady Gaga'], ['EVBsypHzF3U', 'Telephone', 'Lady Gaga'], ['d2smz_1L2_0', 'Paparazzi', 'Lady Gaga'],
  ['uelHwf8o7_U', 'Love The Way You Lie', 'Eminem'], ['My2FRPA3Gf8', 'Wrecking Ball', 'Miley Cyrus'], ['YQHsXMglC9A', 'Hello', 'Adele'],
  ['QcIy9NiNbmo', 'Bad Blood', 'Taylor Swift'], ['3tmd-ClpJxA', 'Look What You Made Me Do', 'Taylor Swift'], ['e-ORhEE9VVg', 'Blank Space', 'Taylor Swift'],
  ['kJQP7kiw5Fk', 'Despacito', 'Luis Fonsi'], ['sOnqjkJTMaA', 'Thriller', 'Michael Jackson'], ['fJ9rUzIMcZQ', 'Bohemian Rhapsody', 'Queen'],
]
const n = (s) => s.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const getJson = async (u, ms) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(ms) }); if (r.ok) return await r.json() } catch {} await new Promise((z) => setTimeout(z, 1500)) } return null }
const first = (lrc) => { const m = /\[(\d+):(\d+(?:\.\d+)?)\]\s*\S/.exec(lrc ?? ''); return m ? (+m[1] * 60 + +m[2]) * 1000 : null }

const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'hibiq-i-'))], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: 'no-such-player' } })
const w = await app.firstWindow()
await w.waitForLoadState('domcontentloaded'); await w.waitForTimeout(1500)
const rows = []
for (const [id, title, artist] of SONGS) {
  await w.evaluate((x) => window.__hibiqSearch.playNow(x), { videoId: id, title, artist, rawTitle: `${artist} - ${title} (Official Music Video)`, channel: '', thumb: '', durationMs: 0 })
  let vid = null
  for (let i = 0; i < 40 && !vid; i++) { await w.waitForTimeout(250); vid = await w.evaluate((id) => { const p = window.__hibiqSearch.active(); const d = p?.getVideoData?.(); return d?.video_id === id && p.getDuration() > 0 ? { ms: p.getDuration() * 1000, t: d.title } : null }, id) }
  const it = (await getJson('https://itunes.apple.com/search?' + new URLSearchParams({ term: artist + ' ' + title, entity: 'song', limit: '8' }), 8000)) ?? {}
  const album = it.results?.find((x) => n(x.trackName) === n(title) && n(x.artistName).includes(n(artist).split(' ')[0]))?.trackTimeMillis ?? null
  const recs = ((await getJson(`https://lrclib.net/api/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`, 12000)) ?? []).filter((r) => r.syncedLyrics)
  const near = (ms) => recs.filter((r) => Math.abs(r.duration * 1000 - ms) <= 2500).sort((a, b) => Math.abs(a.duration * 1000 - ms) - Math.abs(b.duration * 1000 - ms))[0]
  const aRec = album && near(album), vRec = vid && near(vid.ms)
  const shift = vid && album ? Math.max(0, vid.ms - album) : null
  const predicted = aRec && shift !== null ? first(aRec.syncedLyrics) + (shift > 2000 ? shift : 0) : null
  const truth = vRec && vRec !== aRec ? first(vRec.syncedLyrics) : null
  const pipeline = vRec ? 'video-synced record' : aRec && shift > 2000 && shift <= 150000 ? 'album record + shift' : aRec ? 'album record' : 'none'
  const row = { title, pipeline, artist, video: vid?.t ?? null, videoMs: vid ? Math.round(vid.ms) : null, albumMs: album, shiftMs: shift && Math.round(shift), predictedFirstMs: predicted && Math.round(predicted), truthFirstMs: truth && Math.round(truth), errorMs: predicted !== null && truth !== null ? Math.round(predicted - truth) : null }
  rows.push(row)
  console.log(JSON.stringify(row))
}
writeFileSync('reference/overnight/intro-live.json', JSON.stringify(rows, null, 1))
await app.close()
