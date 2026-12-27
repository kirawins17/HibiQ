// Boarding pass: screenshots, tear check, fps (normal + 4x throttle). PORT=5177
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const url = `http://127.0.0.1:${process.env.PORT ?? 5177}`
const b = await chromium.launch({ args: ['--mute-audio'] })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round(n / 3)) }; requestAnimationFrame(f) }))
for (const [w, h, tag] of [[1600, 900, 'big'], [1366, 768, 'low'], [900, 700, 'mid'], [600, 800, 'narrow']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, recordVideo: tag === 'big' ? { dir: 'reference/clips/s3-pass', size: { width: 1280, height: 720 } } : undefined })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'pass' }, version: 5 })) } })
  await p.goto(url)
  await demo(p).click()
  await p.evaluate(() => window.__hibiqSetStyle('pass'))
  await p.mouse.move(w * 0.3, h * 0.3)
  await p.waitForTimeout(3500)
  await p.mouse.move(w * 0.75, h * 0.7, { steps: 20 })
  await p.screenshot({ path: `reference/s3/pass-${tag}-a.png` })
  let tore = 0
  for (let i = 0; i < 100 && !tore; i++) { await p.waitForTimeout(500); tore = await p.locator('.pass-stub.torn').count() }
  if (tag === 'big') { ok(tore > 0, 'stub tears at a new section'); await p.screenshot({ path: 'reference/s3/pass-tear.png' }); await p.waitForTimeout(6000) }
  await p.mouse.move(w * 0.2, h * 0.25, { steps: 20 })
  await p.waitForTimeout(500)
  await p.screenshot({ path: `reference/s3/pass-${tag}-b.png` })
  if (tag === 'low') { const c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); console.log('fps low x4', await fps(p)) } else if (tag !== 'narrow') console.log('fps', tag, await fps(p))
  console.log(tag, errs.length ? 'ERR ' + errs.join('|') : 'no errors')
  await ctx.close()
}
await b.close(); process.exit(fails ? 1 : 0)
