// Constellation 0.2.7: the cover under water, the stars' colours, the map gone, words readable on any cover.
//   node tests/star-water.mjs [out]      dev server on URL
import { launch, open, COVERS, play } from './album-lib.mjs'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'tests/shots/star-water'; mkdirSync(OUT, { recursive: true })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await launch()
const ART = { photo: '/egg/kulosa/night.webp', hills: COVERS.square, white: COVERS.white, still: '/stills/gtr35.webp', none: undefined }
const p = await open(b, [1440, 900], { settings: { style: 'constellation' } })
for (const [name, art] of Object.entries(ART)) {
  await play(p, art, { sec: 21, title: name }); await p.waitForTimeout(name === 'photo' ? 6500 : 4200)
  if (art) { await p.waitForSelector('.const-water[data-ready]', { timeout: 15000 }); await p.waitForTimeout(1500) }
  ok(await p.locator('.const-water').count() === (art ? 1 : 0), `${name}: ${art ? 'the cover is under water' : 'no cover, no water'}`)
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.topo')).opacity) === '0', `${name}: no map lines`)
  for (let i = 0; i < (name === 'photo' ? 4 : 1); i++) { await p.screenshot({ path: `${OUT}/${name}-${i}.png` }); await p.waitForTimeout(1500) }
}
ok(!p.errs.length, `no errors ${p.errs.slice(0, 2)}`)
await b.close(); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
