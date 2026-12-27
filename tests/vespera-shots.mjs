// Vespera views from fixed cameras, in the dev build: node tests/vespera-shots.mjs outdir [name=px,py,pz,tx,ty,tz ...]
// Without views: prints the dome, dock and lake positions. Never touches the installed app.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const [OUT = 'reference/3.17/vespera/', ...views] = process.argv.slice(2)
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto('http://127.0.0.1:5341/vespera/index.html?dbg&novm'); await p.waitForTimeout(9000)
await p.evaluate(() => document.querySelectorAll('#gate, .gate, #start, .menu, #menu').forEach((e) => e.remove?.()))
const info = await p.evaluate(() => { const c = window.__col; return c ? { PAV: c.PAV?.c, Rw: c.PAV?.Rw, DOCK: c.DOCK, LAKE: c.LAKE, HERO: c.HERO, CABIN: c.CABIN } : null })
if (!views.length) console.log(JSON.stringify(info))
for (const v of views) {
  const [name, nums] = v.split('='); const n = nums.split(',').map(Number)
  await p.evaluate((n) => { window.__CAMO = { p: n.slice(0, 3), t: n.slice(3, 6) } }, n)
  await p.waitForTimeout(1500)
  await p.screenshot({ path: `${OUT}${name}.png` })
}
console.log('errors:', errs.slice(0, 4)); await b.close()
