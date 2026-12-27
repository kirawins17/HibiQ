// Builds the app icon from the owner's neon brick Q (the picture on black, 1536 x 1024): black becomes
// see-through, the glow stays. 128 px and up use the picture itself; below that the bricks and the orbit
// would turn to mush, so the same Q is redrawn with fewer, bigger bricks. Writes the PNG sizes and the
// multi-size icon.ico.   node tools/make-q-icons.mjs "<picture>"
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
const src = 'data:image/png;base64,' + readFileSync(process.argv[2]).toString('base64')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256, 512]
const b = await chromium.launch(); const p = await b.newPage()
const out = await p.evaluate(async ({ src, SIZES }) => {
  const img = new Image(); img.src = src; await img.decode()
  const canvas = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c }
  // the Q with its orbit: a square around both stars; the streaks outside it only made the Q smaller
  const S = 740, X = 750 - S / 2, Y = 455 - S / 2
  const big = canvas(S), g = big.getContext('2d')
  g.drawImage(img, -X, -Y)
  const d = g.getImageData(0, 0, S, S)
  for (let i = 0; i < d.data.length; i += 4) {
    // light on black: the brightest channel is how solid the pixel is, the rest of it is its colour
    const m = Math.max(d.data[i], d.data[i + 1], d.data[i + 2])
    if (!m) { d.data[i + 3] = 0; continue }
    const x = (i / 4) % S, y = Math.floor(i / 4 / S)
    const edge = Math.min(1, Math.min(x, y, S - 1 - x, S - 1 - y) / 46) // streaks fade out before the crop
    for (let k = 0; k < 3; k++) d.data[i + k] = (d.data[i + k] / m) * 255
    d.data[i + 3] = Math.min(255, m * 1.15) * edge
  }
  g.putImageData(d, 0, 0)
  // small: a ring of brick rows with gaps, the tail, and one orbit stroke with its star
  const small = (n) => {
    const c = canvas(n * 8), q = c.getContext('2d'), u = (n * 8) / 32
    q.scale(u, u)
    q.fillStyle = '#ff1a12'
    q.beginPath(); q.arc(14.6, 16, 12.6, 0, 7); q.arc(14.6, 16, 7, 0, 7, true); q.fill()
    if (n >= 24) { // brick rows, on whole pixels so they stay crisp
      q.globalCompositeOperation = 'destination-out'
      const px = 32 / n, every = n >= 40 ? 4 : 3
      for (let y = 4 * px; y < 29; y += every * px) if (y < 9 || y > 12) q.fillRect(0, y, 32, px * 0.55)
      q.globalCompositeOperation = 'source-over'
    }
    // the tail, with a thin gap so it stands clear of the ring
    const tail = (w) => { q.beginPath(); q.moveTo(13.5, 17.5); q.lineTo(19.6 + w, 17.5); q.lineTo(30.2 + w, 30.5); q.lineTo(23.4, 30.5); q.closePath() }
    q.globalCompositeOperation = 'destination-out'; tail(0); q.lineWidth = 2; q.stroke(); q.globalCompositeOperation = 'source-over'
    q.fillStyle = '#ff2a1e'; tail(0); q.fill()
    if (n >= 20) { // the orbit
      q.globalCompositeOperation = 'destination-out'; q.lineWidth = n >= 32 ? 3.2 : 3.6
      const orbit = () => { q.beginPath(); q.moveTo(2.4, 28.8); q.bezierCurveTo(10, 28, 25, 17, 29.4, 5.4) }
      orbit(); q.stroke()
      q.globalCompositeOperation = 'source-over'; q.strokeStyle = '#ffc2b8'; q.lineCap = 'round'; q.lineWidth = n >= 32 ? 1.5 : 1.9
      orbit(); q.stroke()
      q.fillStyle = '#fff'; q.beginPath()
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 0.9 : 3.4; q.lineTo(28.4 + Math.cos(a) * r, 4 + Math.sin(a) * r) }
      q.closePath(); q.fill()
    }
    return c
  }
  const res = {}
  for (const n of SIZES) {
    const o = canvas(n), og = o.getContext('2d'); og.imageSmoothingQuality = 'high'
    let from = n <= 64 ? small(n) : big
    while (from.width / 2 >= n) { const h = canvas(Math.floor(from.width / 2)), hg = h.getContext('2d'); hg.imageSmoothingQuality = 'high'; hg.drawImage(from, 0, 0, h.width, h.width); from = h }
    og.drawImage(from, 0, 0, n, n)
    res[n] = o.toDataURL('image/png').split(',')[1]
  }
  return res
}, { src, SIZES })
// a sheet on dark, light and blue, the way taskbars show it
const pngs = {}
for (const [n, b64] of Object.entries(out)) { pngs[n] = Buffer.from(b64, 'base64'); writeFileSync(`build/icons/q-${n}.png`, pngs[n]) }
await p.setViewportSize({ width: 1180, height: 840 })
const row = (bg) => `<div style="background:${bg};padding:12px;display:flex;align-items:center;gap:16px">${[16, 20, 24, 32, 40, 48, 64, 128, 256].map((n) => `<img src="data:image/png;base64,${out[n]}">`).join('')}<img style="image-rendering:pixelated;width:128px" src="data:image/png;base64,${out[16]}"><img style="image-rendering:pixelated;width:128px" src="data:image/png;base64,${out[32]}"></div>`
await p.setContent(['#1c1c1f', '#eef0f3', '#2b5fa8'].map(row).join('')); await p.screenshot({ path: 'reference/icon-sheet.png' })
await b.close()
// ICO with PNG entries
const ico = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(ico.length, 4)
let off = 6 + 16 * ico.length; const dirs = [], datas = []
for (const n of ico) { const e = Buffer.alloc(16); e[0] = n >= 256 ? 0 : n; e[1] = n >= 256 ? 0 : n; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(pngs[n].length, 8); e.writeUInt32LE(off, 12); off += pngs[n].length; dirs.push(e); datas.push(pngs[n]) }
writeFileSync('build/icon.ico', Buffer.concat([head, ...dirs, ...datas]))
writeFileSync('electron/icon.ico', Buffer.concat([head, ...dirs, ...datas]))
writeFileSync('electron/tray.png', pngs[16]); writeFileSync('electron/tray@2x.png', pngs[32])
writeFileSync('public/brand/hibiq-q-64.png', pngs[64]); writeFileSync('public/brand/hibiq-q-256.png', pngs[256])
console.log('icons written', Object.keys(pngs).join(' '))
