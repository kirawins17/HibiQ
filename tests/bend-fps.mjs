// Cost of the bending glass: ms a frame with the cap lifted, bent against plain blur, in turns. PORT=5341 node tests/bend-fps.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync'] })
const fps = (p) => p.evaluate(() => new Promise((res) => { let c = 0; const t0 = performance.now(); const f = () => { c++; const t = performance.now() - t0; if (t < 2500) requestAnimationFrame(f); else res(t / c) }; requestAnimationFrame(f) }))
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1]
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['ladder', 'neon', 'aurora', 'typegarden', 'ipod']) {
  const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.25 })).newPage()
  await p.addInitScript(() => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { autoHide: false }, version: 5 })) })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(1500)
  await p.evaluate((i) => window.__hibiqSetStyle(i), id); await p.waitForTimeout(4500); await p.mouse.move(700, 500)
  const on = [], off = []; const url = await p.evaluate(() => document.querySelector('.transport').style.getPropertyValue('--bend'))
  for (let i = 0; i < 5; i++) for (const [list, v] of [[on, url], [off, '']]) { await p.mouse.move(700 + i, 500); await p.evaluate((v) => { const t = document.querySelector('.transport'); v ? t.style.setProperty('--bend', v) : t.style.removeProperty('--bend') }, v); await p.waitForTimeout(250); list.push(await fps(p)) }
  console.log(id, url ? '' : '(NO BEND)', `bent ${med(on).toFixed(2)} ms, plain ${med(off).toFixed(2)} ms`); await p.context().close()
}
await b.close()
