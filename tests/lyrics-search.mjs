// Hard lyric lookups through the real LRCLIB: wrong or messy artists, video-style titles, no artist.
// Runs the app's own finder in the browser (dev server), so the title-only fallback is exercised.
import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage()
await p.goto('http://127.0.0.1:5173')
const cases = [
  { id: 'a', title: 'Blinding Lights', artist: 'Weeknd Official', album: '', durationMs: 200000 },
  { id: 'b', title: 'Sunflower', artist: 'PostMaloneVEVO', album: '', durationMs: 158000 },
  { id: 'c', title: 'Heat Waves', artist: 'Some Uploader', album: '', durationMs: 238000 },
  { id: 'd', title: 'As It Was', artist: '', album: '', durationMs: 167000 },
]
let fails = 0
for (const t of cases) {
  const r = await p.evaluate(async (t) => {
    const m = await import('/src/core/lyrics/lrclib.ts')
    const rec = await m.findRecord(t)
    return rec ? `${rec.trackName} / ${rec.artistName} (${rec.duration}s, synced ${!!rec.syncedLyrics})` : null
  }, t)
  if (!r) fails++
  console.log(r ? 'PASS' : 'FAIL', `${t.title} [${t.artist || 'no artist'}] -> ${r ?? 'none'}`)
}
await b.close()
process.exit(fails ? 1 : 0)
