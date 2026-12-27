// Live check of the endless mix against the real keyless sources (Deezer, MusicBrainz, ListenBrainz).
// Resolving to YouTube is not exercised (no key in tests). PORT=5320 node tests/endless-live.mjs
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(BASE)
const out = await p.evaluate(async () => {
  const m = await import('/src/core/automix.ts')
  const src = m.defaultSources('')
  const history = new m.SessionHistory()
  const fair = new m.Fairness()
  const recent = [{ title: 'Blinding Lights', artist: 'The Weeknd' }]
  history.add(recent[0])
  const taste = { ana: [{ title: 'Levitating', artist: 'Dua Lipa' }], bo: [{ title: 'Heat Waves', artist: 'Glass Animals' }] }
  const picks = []
  const sim = await src.similarArtists('Radiohead').catch((e) => String(e))
  let lastBpm = 171
  for (let turn = 0; turn < 6; turn++) {
    const t0 = performance.now()
    const r = await m.relatedNext({ recent, taste, history, fair, lastBpm, turn, sources: src })
    if (!r) { picks.push({ turn, none: true }); continue }
    history.add(r)
    recent.unshift(r)
    lastBpm = r.bpm || lastBpm
    picks.push({ turn, title: r.title, artist: r.artist, bpm: r.bpm, by: r.by, ms: Math.round(performance.now() - t0) })
  }
  return { similarToRadiohead: sim, picks }
})
console.log(JSON.stringify(out, null, 1))
mkdirSync('reference/mix', { recursive: true })
writeFileSync('reference/mix/endless-live.json', JSON.stringify(out, null, 1))
const ok = out.picks.filter((x) => !x.none).length >= 5 && new Set(out.picks.map((x) => x.title)).size === out.picks.length
console.log(ok ? 'PASS  live endless mix: 5+ distinct related picks' : 'FAIL  live endless mix')
await b.close()
process.exit(ok ? 0 : 1)
