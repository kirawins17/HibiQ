// Live discovery: popular versions of real songs, and a chain of picks with no repeats.
import { chromium } from '@playwright/test'
const b = await chromium.launch()
const p = await b.newPage()
await p.goto('http://127.0.0.1:5173')
const out = await p.evaluate(async () => {
  const m = await import('/src/core/automix.ts')
  const res = {}
  for (const [t, a] of [['Blinding Lights', 'The Weeknd'], ['Lose Yourself', 'Eminem'], ['Die For You', 'The Weeknd']]) {
    const v = await m.findVersions(t, a)
    res[t] = v.slice(0, 4).map((x) => `${x.title} | ${x.artist} | ${x.kind} | rank ${x.rank}`)
  }
  const h = new m.History(20)
  let cur = { title: 'Blinding Lights', artist: 'The Weeknd', isVersion: false }
  const chain = []
  for (let i = 0; i < 6; i++) {
    const n = await m.nextUp(cur, h)
    if (!n) { chain.push('(none)'); break }
    h.add(n)
    chain.push(`${n.title} | ${n.artist} | rank ${n.rank}`)
    cur = { title: n.base, artist: n.artist, isVersion: true, baseArtist: n.baseArtist }
  }
  return { res, chain }
})
console.log(JSON.stringify(out, null, 1))
await b.close()
