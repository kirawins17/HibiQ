// Aurora: sweep the cursor to every extreme at several window sizes. No area of near-white (a gap) may
// show anywhere, no full-width bright seam may appear, and the pan layer must always cover the viewport.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const URL = process.env.URL ?? 'http://127.0.0.1:5179'
const sizes = [[800, 600], [1366, 768], [1920, 1080], [2560, 1440], [500, 1100]]
const spots = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5], [0.5, 0.5]]
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
let fails = 0
for (const [w, h] of sizes) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'aurora' }, version: 5 })) } })
  await p.goto(URL)
  await demo(p).click()
  await p.addStyleTag({ content: '.aurora-text,.ap-credit{visibility:hidden!important}' }) // pale lyric glyphs are not gaps
  await p.waitForTimeout(2500)
  let worst = 0, cover = true, tag = ''
  for (const [fx, fy] of spots) {
    await p.mouse.move(fx * (w - 1), fy * (h - 1), { steps: 4 })
    await p.waitForTimeout(1800) // pan eases at 4.5% per frame
    const r = await p.evaluate(() => { const e = document.querySelector('.ap-pan').getBoundingClientRect(); return { l: e.left, t: e.top, r: e.right, b: e.bottom, W: innerWidth, H: innerHeight } })
    if (r.l > 0 || r.t > 0 || r.r < r.W || r.b < r.H) cover = false
    // the floating player bar is app chrome, and the snowfield beside it is photo, not a gap: skip from the bar's top down
    const barTop = await p.evaluate(() => { const b = document.querySelector('.transport'); return b ? Math.floor(b.getBoundingClientRect().top) - 8 : innerHeight - 110 })
    const buf = await p.screenshot({ clip: { x: 0, y: 0, width: w, height: h } })
    // decode in the page: bright pixels in a 6px frame on every edge (the night photo is dark there)
    const bad = await p.evaluate(async ({ b64, vh, barTop }) => {
      const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
      const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d'); g.drawImage(bm, 0, 0)
      const d = g.getImageData(0, 0, bm.width, bm.height).data
      // near-white = every channel high (a coloured aurora glow keeps one channel low)
      const lum = (x, y) => { const i = (y * bm.width + x) * 4; return Math.min(d[i], d[i + 1], d[i + 2]) }
      // a gap is an AREA of near-white, so count 12px blocks that are bright in every sampled pixel (stars,
      // glyphs and hairlines are thinner than that). Everything from the player bar down is skipped.
      let n = 0
      const B = 12
      for (let y = 0; y + B <= Math.min(bm.height, barTop); y += 6) for (let x = 0; x + B <= bm.width; x += 6) {
        let all = true
        for (let j = 0; j < B && all; j += 3) for (let i = 0; i < B; i += 3) if (lum(x + i, y + j) < 170) { all = false; break }
        if (all) n++
      }
      // and any bright row/column hairline spanning most of the screen (a tile seam)
      for (const [horizontal, len] of [[true, bm.width], [false, bm.height]]) {
        const lines = horizontal ? bm.height : bm.width
        for (let k = 0; k < lines; k++) {
          let br = 0
          for (let m = 0; m < len; m += 2) if ((horizontal ? lum(m, k) : lum(k, m)) > 170) br++
          if (br > len / 2 * 0.6) n++
        }
      }
      return n
    }, { b64: buf.toString('base64'), vh: h, barTop })
    worst = Math.max(worst, bad)
    if (bad > 0) { tag = `${w}x${h}-${fx}-${fy}`; writeFileSync(`reference/aurora-gaps/${tag}.png`, buf) }
  }
  const ok = worst === 0 && cover
  if (!ok) fails++
  console.log(ok ? 'PASS' : 'FAIL', `${w}x${h}`, `brightBlocks=${worst}`, `panCoversViewport=${cover}`, tag)
  if (w === 1366) await p.screenshot({ path: 'reference/aurora-gaps/1366-corner.png' })
  await p.close()
}
await b.close()
process.exit(fails ? 1 : 0)
