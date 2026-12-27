// Live: resolve artwork for tracks that tend to lack art, in a real browser (real CORS + canvas).
// PORT=5183 node tests/artwork-fallback.mjs   -> reference/artwork/*.png, reference/artwork/live.json
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
const PORT = process.env.PORT ?? '5183'
const TRACKS = [
  ['Stronger', 'Kanye West', 'Graduation'],
  ['Harder, Better, Faster, Stronger', 'Daft Punk', 'Discovery'],
  ['Self Care', 'Mac Miller', 'Swimming'],
  ['The Less I Know The Better', 'Tame Impala', 'Currents'],
  ['Pink + White', 'Frank Ocean', 'Blonde'],
  ['Despechá', 'ROSALÍA', 'MOTOMAMI'],
  ['Archangel', 'Burial', 'Untrue'],
  ['Xtal', 'Aphex Twin', 'Selected Ambient Works 85-92'],
  ['Tití Me Preguntó', 'Bad Bunny', 'Un Verano Sin Ti'],
  ['By Your Side', 'Sade', 'Lovers Rock'],
  ['what love is - acoustic demo', 'loser_theorem', ''],
]
// a 64 px all-black picture, what some players report when they have no cover
const BLACK = (() => 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#000"/></svg>'))()
mkdirSync('reference/artwork', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.goto(`http://127.0.0.1:${PORT}`)
await demo(p).click()
await p.waitForTimeout(1500)
const rows = []
for (const [title, artist, album] of TRACKS) {
  const t0 = Date.now()
  const r = await p.evaluate(async ([title, artist, album, black]) => {
    const { resolveArtwork } = await import('/src/core/artwork.ts')
    const track = { id: 'desktop:' + title, title, artist, album, durationMs: 0, artUrl: black }
    const a = await resolveArtwork(track)
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = a.url
    await img.decode().catch(() => {})
    return { source: a.source, url: a.url.slice(0, 110), px: img.naturalWidth, vivid: a.palette.vivid, credits: a.meta?.artists ?? [] }
  }, [title, artist, album, BLACK])
  rows.push({ track: `${artist} - ${title}`, ms: Date.now() - t0, ...r })
  console.log(r.source.padEnd(12), String(r.px).padStart(4), r.vivid, `${artist} - ${title}`)
}
writeFileSync('reference/artwork/live.json', JSON.stringify(rows, null, 2))
// MusicBrainz + Cover Art Archive path: block iTunes so only the fallback can answer
await p.route('https://itunes.apple.com/**', (r) => r.abort())
const mb = await p.evaluate(async () => {
  const { resolveArtwork } = await import('/src/core/artwork.ts')
  const a = await resolveArtwork({ id: 'mb1', title: 'Teardrop', artist: 'Massive Attack', album: '', durationMs: 0 })
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = a.url
  await img.decode().catch(() => {})
  return { source: a.source, url: a.url.slice(0, 100), px: img.naturalWidth, vivid: a.palette.vivid }
})
console.log('MB-only (iTunes blocked):', JSON.stringify(mb))
await p.unroute('https://itunes.apple.com/**')
// end to end through the session (onTrack): a track whose player cover is black
const shot = async (style, [title, artist, album], file) => {
  await p.evaluate(async ([title, artist, album, black]) => {
    const { externalTrack } = await import('/src/core/session.ts')
    externalTrack({ id: 'desktop:' + title, title, artist, album, durationMs: 200000, artUrl: black })
  }, [title, artist, album, BLACK])
  await p.evaluate((s) => window.__hibiqSetStyle(s), style)
  await p.waitForFunction(() => document.querySelector('img[src*="mzstatic"], .art-backdrop') !== null || true, null, { timeout: 1000 }).catch(() => {})
  await p.waitForTimeout(5000)
  const art = await p.evaluate(async () => (await import('/src/state/playback.ts')).usePlayback.getState().track?.artUrl?.slice(0, 80))
  console.log(style, 'track.artUrl ->', art)
  await p.screenshot({ path: file })
}
await shot('vinyl', TRACKS[0], 'reference/artwork/vinyl-stronger.png')
await shot('reel', TRACKS[8], 'reference/artwork/reel-titi.png')
console.log(errs.length ? 'ERRORS ' + [...new Set(errs)].slice(0, 5).join(' | ') : 'no page errors')
await b.close()
