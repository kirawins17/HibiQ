// Step B measurement: 30 real endless-mix picks, ten each from three songs of different genres, each
// pick seeding the next, through the real code (core/endless). The radio is asked from Node with the
// same request the desktop shell sends (read-only, no account; names and ids only); genres come from
// iTunes and speeds from Deezer and the previews, as in the app. Paced for iTunes' rate limit.
//   URL=http://localhost:5341 node tests/radio-picks.mjs
import { chromium } from 'playwright'
const URL_ = process.env.URL ?? 'http://localhost:5341'
const PER = Number(process.env.PER ?? 10)
const GAP = Number(process.env.GAP ?? 15000)
// SET=2: three other songs, to check results were not tuned to the first three
const START = process.env.SET === '2' ? [
  { videoId: 'xpVfcZ0ZcFM', title: "God's Plan", artist: 'Drake' },
  { videoId: 'nfWlot6h_JM', title: 'Shake It Off', artist: 'Taylor Swift' },
  { videoId: 'kJQP7kiw5Fk', title: 'Despacito', artist: 'Luis Fonsi' },
] : [
  { videoId: 'tvTRZJ-4EyI', title: 'HUMBLE.', artist: 'Kendrick Lamar' },
  { videoId: 'CD-E-LDc384', title: 'Enter Sandman', artist: 'Metallica' },
  { videoId: '_ovdm2yX4MA', title: 'Levels', artist: 'Avicii' },
]
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage()
let refused = 0
p.on('response', (r) => { if (/itunes\.apple\.com/.test(r.url()) && r.status() !== 200) refused++ })
await p.exposeFunction('__radioFetch', async (id) => {
  const r = await fetch('https://music.youtube.com/youtubei/v1/next?prettyPrint=false', { method: 'POST', headers: { 'content-type': 'application/json', Origin: 'https://music.youtube.com', Referer: 'https://music.youtube.com/' }, body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241211.01.00', hl: 'en', gl: 'US' } }, videoId: id, playlistId: `RDAMVM${id}`, isAudioOnly: true }) })
  return r.ok ? r.json() : null
})
await p.addInitScript(() => { window.__hibiqRadio = (id) => window.__radioFetch(id) })
await p.goto(URL_)
await p.waitForFunction(() => !!window.__hibiqRadio, null, { timeout: 60000 })
const rows = []
for (const s of START) {
  const chain = [{ ...s, rawTitle: s.title, channel: s.artist, thumb: '', durationMs: 240000 }]
  const startGenre = await p.evaluate(async (x) => (await import('/src/core/intro.ts')).genreOf(x.title, x.artist), s)
  for (let i = 0; i < PER; i++) {
    const r = await p.evaluate(async ({ chain, startGenre }) => {
      const e = await import('/src/core/endless.ts')
      const { closeness } = await import('/src/core/songRadio.ts')
      const { genreOf } = await import('/src/core/intro.ts')
      const { matchTempo } = await import('/src/core/djmix.ts')
      const item = await e.endlessPick(chain.slice().reverse().slice(0, 5), chain)
      if (!item) return null
      const info = e.lastPick
      const g = info?.genre ?? (await genreOf(item.title, item.artist))
      return { item, info, g, fromStart: closeness(startGenre, g), matched: !!(info?.seedBpm && info?.bpm && matchTempo(info.seedBpm, info.bpm).matched) }
    }, { chain, startGenre })
    if (!r) { console.log(s.title, i, 'no pick'); rows.push(null); continue }
    chain.push(r.item)
    rows.push({ start: s.title, startGenre, ...r })
    console.log(`${s.title} #${i + 1}: ${r.item.artist} - ${r.item.title} | ${r.info?.from} | genre ${r.g || '?'} (${r.info?.closeness ?? '?'} to the last, ${r.fromStart} to the start) | bpm ${r.info?.seedBpm} -> ${r.info?.bpm} ${r.matched ? 'matched' : ''}`)
    await p.waitForTimeout(GAP)
  }
}
const got = rows.filter(Boolean)
const inGenre = got.filter((r) => r.info?.closeness === 'same' || r.info?.closeness === 'near').length
const known = got.filter((r) => r.info?.closeness && r.info.closeness !== 'unknown').length
const matched = got.filter((r) => r.matched).length
const ids = got.map((r) => r.item.videoId)
const dupes = ids.length - new Set(ids).size
let run = 1, maxRun = 1
for (let i = 1; i < got.length; i++) { run = got[i].item.artist === got[i - 1].item.artist && got[i].start === got[i - 1].start ? run + 1 : 1; maxRun = Math.max(maxRun, run) }
console.log(JSON.stringify({ picks: got.length, asked: rows.length, inGenre, known, matched, dupes, maxSameArtistRun: maxRun, itunesRefused: refused, fromRadio: got.filter((r) => r.info?.from === 'radio').length }))
console.log(`genre: ${inGenre}/${got.length} same or neighbour (${Math.round((100 * inGenre) / got.length)}%), ${got.length - known} unknown`)
console.log(`tempo: ${matched}/${got.length} can be matched (${Math.round((100 * matched) / got.length)}%)`)
await b.close()
