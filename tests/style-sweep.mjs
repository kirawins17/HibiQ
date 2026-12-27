// Every style on the playing demo, one after another: page errors, console errors, frames per second and a
// picture of each.   node tests/style-sweep.mjs http://127.0.0.1:5341 [outdir] [id,id]
import { demo } from './_demo.mjs'
import { chromium, webkit } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { BASE } from './url.mjs'
const args = process.argv.slice(2).filter((a) => !/^https?:/.test(a))
const out = args[0] ?? 'reference/3.17/sweep'
mkdirSync(out, { recursive: true })
const all = [...readFileSync('src/state/settings.ts', 'utf8').match(/STYLE_IDS = \[([\s\S]*?)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1])
const ids = args[1]?.split(',') ?? all
let bad = 0
const b = await (process.env.ENGINE === 'webkit' ? webkit.launch() : chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })) // webkit: close to a Mac's web view
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
p.on('console', (m) => { if (m.type() === 'error' && !/favicon|net::|Failed to load resource|youtube|ERR_/i.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)) })
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => localStorage.clear())
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
await demo(p).click()
await p.waitForTimeout(3000)
for (const id of ids) {
  const before = errs.length
  await p.evaluate(async ([id, lite]) => { const { useSettings } = await import('/src/state/settings.ts'); useSettings.getState().setGlobal({ lowPower: lite ? 'on' : 'off' }); useSettings.getState().setStyle(id) }, [id, !!process.env.LITE])
  await p.waitForTimeout(3500)
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n) }; requestAnimationFrame(f) }))
  await p.screenshot({ path: `${out}/${id}.png` })
  const mine = errs.slice(before)
  if (mine.length) bad++
  console.log(`${mine.length ? 'FAIL' : 'PASS'} ${id.padEnd(16)} ${String(fps).padStart(3)} fps ${mine.join(' | ')}`)
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
