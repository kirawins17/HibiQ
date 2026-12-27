// Frame time of the edge light modes at 1920x1080 (dpr 1.25), demo playing. PORT=5341 node tests/glow-fps-316.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
const p = await (await b.newContext({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(3000)
for (const a of ['none', 'chase', 'beat', 'marquee']) {
  await p.evaluate((a) => window.__settings.getState().updateBorder({ animation: a, enabled: true }), a); await p.waitForTimeout(800)
  const r = await p.evaluate(async () => { const t = []; let l = performance.now(); const end = l + 3000; await new Promise((res) => { const f = (n) => { t.push(n - l); l = n; n < end ? requestAnimationFrame(f) : res() }; requestAnimationFrame(f) }); t.sort((a, b) => a - b); return { avg: t.reduce((a, b) => a + b) / t.length, p95: t[Math.floor(t.length * 0.95)] } })
  console.log(a.padEnd(8), 'avg', r.avg.toFixed(2), 'ms  p95', r.p95.toFixed(2))
}
await p.evaluate(() => window.__settings.getState().updateBorder({ animation: 'beat' }))
await p.keyboard.press('Escape'); await p.waitForTimeout(1200); await p.getByRole('tab').nth(1).click(); await p.waitForTimeout(800)
const seg = p.locator('.gl-seg[aria-label="Animation"]'); await seg.scrollIntoViewIfNeeded(); await p.waitForTimeout(300)
const over = await seg.evaluate((s) => [...s.querySelectorAll('.gl-seg-item')].map((x) => x.scrollWidth > x.clientWidth + 1))
console.log('Animation choices clipped:', over)
const bx = await seg.boundingBox(); await p.screenshot({ path: 'reference/3.16/glow/menu-anim.png', clip: { x: bx.x - 10, y: bx.y - 40, width: bx.width + 20, height: bx.height + 90 } })
await b.close()
