// The silver cover draining, frame by frame in the browser: the first frame matches the still cover, and no hard ring shows.
//   node tests/drain-shots.mjs http://127.0.0.1:5341 [outdir]
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/3.17/drain'
mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
const r = await p.evaluate(async () => {
  const m = await import('/src/ui/RestCover.tsx'), W = 320, H = 180, c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d', { willReadFrequently: true }), img = x.createImageData(W, H), res = []
  for (const t of [0, .05, .15, .3, .45, .6]) {
    m.drawDrain(x, img, t, W / 2, H / 2)
    const d = x.getImageData(0, 0, W, H).data, at = (i, j) => d[(j * W + i) * 4], al = (i, j) => d[(j * W + i) * 4 + 3]
    let ring = 0, off = 0 // ring: the largest jump between neighbours inside the silver; its dark rim is meant and left out
    for (let j = 0; j < H; j++) for (let i = 1; i < W; i++) { if ([-5, 4].every((e) => al(i + e, j) === 255 && (al(i, j + e) ?? 255) === 255)) ring = Math.max(ring, Math.abs(at(i, j) - at(i - 1, j))); if (t === 0) off = Math.max(off, Math.abs(at(i, j) - m.chromeAt(j / H))) }
    const s = document.createElement('canvas'); s.width = 640; s.height = 360; const y = s.getContext('2d'); y.fillStyle = '#5a1018'; y.fillRect(0, 0, 640, 360); y.drawImage(c, 0, 0, 640, 360)
    res.push({ t, ring, off: Math.round(off), url: s.toDataURL() })
  }
  return res
})
const { writeFileSync } = await import('node:fs')
r.forEach((f) => writeFileSync(`${out}/t${f.t}.png`, Buffer.from(f.url.split(',')[1], 'base64')))
ok(r[0].off <= 2, `the first frame is the still cover (${r[0].off} levels off at most)`)
r.forEach((f) => ok(f.ring < 60, `t=${f.t}: no hard step inside the silver (largest ${f.ring} levels)`))
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
