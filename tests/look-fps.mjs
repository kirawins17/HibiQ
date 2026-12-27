// Frames a second of a few styles over a cover, plain and with the CPU slowed four times, and of the Ku Lo Sa edit.  node tests/look-fps.mjs [styles]
import { chromium } from 'playwright'
import { launch, open, COVERS, play } from './album-lib.mjs'
import { boot, play as kplay, COLLAB } from './kulosa-lib.mjs'
const fps = (p, ms = 3000) => p.evaluate((ms) => new Promise((r) => { let n = 0, worst = 0, last = performance.now(); const t0 = last; const f = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; n++; t - t0 < ms ? requestAnimationFrame(f) : r([Math.round(n * 1000 / (t - t0)), Math.round(worst)]) }; requestAnimationFrame(f) }), ms)
const styles = (process.argv[2] ?? 'karaoke,constellation,depth,ipod').split(',').filter((s) => s !== 'none')
const b = await launch()
for (const style of styles) {
  const p = await open(b, [1920, 1080], { settings: { style } }); await play(p, COVERS.square, { sec: 21 }); await p.waitForTimeout(6000)
  const hi = await fps(p); const cdp = await p.context().newCDPSession(p)
  await p.setViewportSize({ width: 1366, height: 768 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await p.waitForTimeout(9000)
  console.log(style, 'normal [fps, worst ms]', hi, ' 4x slower', await fps(p), p.errs.length ? p.errs : ''); await p.close()
}
for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(process.env.URL ?? 'http://127.0.0.1:5341', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500); await boot(p); await kplay(p, COLLAB, 80); await p.waitForTimeout(11000)
  console.log(`ku lo sa edit ${w}x${h}`, await fps(p, 11000)); await p.close()
}
await b.close()
