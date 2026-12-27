// Vespera's lyric board in the running game: both lines really are drawn, the sung one above and the next one below.
//   node tests/lyric-board.mjs [out.png]   (dev server on 5341)
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`${BASE}/vespera/index.html?dbg&novm`, { waitUntil: 'domcontentloaded', timeout: 120000 })
await p.waitForFunction(() => window.__scene, null, { timeout: 120000 }); await p.waitForTimeout(3000)
await p.mouse.click(480, 300); await p.keyboard.press('Enter')
let got = null
for (let i = 0; i < 60 && !(got?.bottom > 300); i++) {
  await p.waitForTimeout(1000)
  got = await p.evaluate(() => { let c = null; window.__scene.traverse((o) => { const k = o.userData?.ctx?.canvas; if (!c && k?.width === 1024 && k.height === 256 && o.userData.next && !o.userData.fall && o.material.opacity > .2) c = k }); if (!c) return null
    const x = c.getContext('2d'), ink = (y, h) => { const d = x.getImageData(0, y, 1024, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 120) n++; return n }; return { top: ink(50, 100), bottom: ink(168, 56), url: c.toDataURL() } }) ?? got
}
const fonts = await p.evaluate(() => [document.fonts.check("84px 'Pirata One'"), document.fonts.check("italic 38px 'Playfair Display'")])
if (got?.url && process.argv[2]) writeFileSync(process.argv[2], Buffer.from(got.url.split(',')[1], 'base64'))
const good = got?.top > 300 && got?.bottom > 300 && fonts.every(Boolean) && !errs.length
console.log(good ? 'ALL PASS' : 'FAILED', JSON.stringify({ sung: got?.top, next: got?.bottom, fonts, errs })); await b.close(); process.exit(good ? 0 : 1)
