// Is the startup film safe for photosensitive people? Draws it at 30 steps a second in a real browser and
// counts flashes after WCAG 2.3.1: a flash is a pair of opposing changes, and it counts when at least a
// quarter of any 341 x 256 tile goes through it within one second. Measured for brightness (10% of full,
// darker side under 0.8) and for saturated red. The rule allows 3. The
// count is strict: the quarter of the tile need not change at the same moment, as the rule asks.
// Each cell is an 11 px average, so a grid of small squares counts as the tone the eye sees. A
// full-screen strobe runs first: if that is not caught, the counter itself is broken.
//   URL=http://localhost:5341 node tests/intro-flash.mjs
import { chromium } from 'playwright'
let bad = 0
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(process.env.URL ?? 'http://localhost:5341')
for (const [what, vw, vh] of [['strobe', 1366, 768], ['film', 1366, 768], ['film', 1920, 1080], ['film', 700, 800]]) {
  const r = await p.evaluate(async ([what, vw, vh]) => {
    const { makeScene, drawScene, T, W } = await import('/src/ui/intro/scene.ts')
    const img = new Image(); img.src = '/brand/hibiq-logo-640.webp'; await img.decode()
    const C = 11, cw = Math.floor(vw / C), ch = Math.floor(vh / C), dt = 1000 / 30
    const cv = Object.assign(document.createElement('canvas'), { width: vw, height: vh }), g = cv.getContext('2d')
    const sm = Object.assign(document.createElement('canvas'), { width: cw, height: ch }), sg = sm.getContext('2d', { willReadFrequently: true })
    sg.imageSmoothingQuality = 'high'
    const w = Math.min(820, vw * 0.74), spot = { x: (vw - w) / 2, y: vh / 2 - (w * 199) / W / 2, s: w / W }
    const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
    const worst = { light: 0, red: 0 }
    for (let run = 0; run < (what === 'strobe' ? 1 : 4); run++) {
      const scene = makeScene(img)
      const cells = Array.from({ length: cw * ch }, () => ({ light: { lo: 0, hi: 0, dir: 0, turns: [] }, red: { lo: 0, hi: 0, dir: 0, turns: [] } }))
      const track = (k, x, step, dark, t) => {
        if (k.dir >= 0 && x > k.hi) k.hi = x
        if (k.dir <= 0 && x < k.lo) k.lo = x
        if (k.dir <= 0 && x - k.lo >= step && k.lo < dark) { k.turns.push(t); k.dir = 1; k.hi = x }
        else if (k.dir >= 0 && k.hi - x >= step && x < dark) { k.turns.push(t); k.dir = -1; k.lo = x }
      }
      for (let t = 0; t < T.end; t += dt) {
        if (what === 'strobe') { g.fillStyle = Math.floor(t / 100) % 2 ? '#e00000' : '#000'; g.fillRect(0, 0, vw, vh) } else drawScene(g, scene, t, vw, vh, 1, spot)
        sg.fillStyle = '#09080d'; sg.fillRect(0, 0, cw, ch)
        sg.drawImage(cv, 0, 0, cw * C, ch * C, 0, 0, cw, ch)
        const d = sg.getImageData(0, 0, cw, ch).data
        cells.forEach((k, i) => {
          const R = lin[d[i * 4]], G = lin[d[i * 4 + 1]], B = lin[d[i * 4 + 2]]
          track(k.light, 0.2126 * R + 0.7152 * G + 0.0722 * B, 0.1, 0.8, t)
          track(k.red, R / (R + G + B + 1e-6) >= 0.8 ? Math.max(0, R - G - B) * 320 : 0, 20, 1e9, t)
        })
      }
      const tw = Math.round(341 / C), th = Math.round(256 / C)
      for (const kind of ['light', 'red']) for (let y = 0; y + th <= ch; y += th >> 1) for (let x = 0; x + tw <= cw; x += tw >> 1) for (let t = 0; t < T.end; t += 100) {
        const n = []
        for (let j = y; j < y + th; j++) for (let i = x; i < x + tw; i++) n.push(cells[j * cw + i][kind].turns.filter((z) => z >= t && z < t + 1000).length)
        n.sort((a, b) => b - a)
        worst[kind] = Math.max(worst[kind], Math.floor(n[n.length >> 2] / 2))
      }
    }
    return worst
  }, [what, vw, vh])
  const ok = what === 'strobe' ? r.red >= 4 : r.light <= 3 && r.red <= 3
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', what === 'strobe' ? `the counter catches a 5 a second red strobe (${r.red})` : `${vw}x${vh}: at most ${r.light} bright and ${r.red} red flashes in any second (the rule allows 3)`)
}
await b.close()
process.exit(bad ? 1 : 0)
