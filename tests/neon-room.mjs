// Neon room: screenshots in three palettes, fps normal and 4x throttled, and a clip. Usage: node tests/neon-room.mjs [port]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const port = process.argv[2] ?? '5178'
const PALS = { demo: null, amber: ['#ffb020', '#ff3d2e'], mint: ['#2effb0', '#3b6bff'] }
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errs = []
const open = async (opts = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, ...opts })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(String(e)))
  p.on('console', (m) => m.type() === 'warning' && /ERROR|shader/i.test(m.text()) && errs.push(m.text()))
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'neon' }, version: 5 })) })
  await p.goto(`http://127.0.0.1:${port}`)
  await demo(p).click()
  return [ctx, p]
}
const setPal = (p, pal) => pal && p.evaluate(async ([v, v2]) => {
  const { usePlayback } = await import('/src/state/playback.ts')
  usePlayback.setState({ palette: { ...usePlayback.getState().palette, vivid: v, vivid2: v2 } })
}, pal)
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round(n / 3)) }; requestAnimationFrame(f) }))
for (const [name, pal] of Object.entries(PALS)) {
  const [ctx, p] = await open()
  await p.waitForTimeout(2500); await setPal(p, pal)
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(1800); await p.screenshot({ path: `reference/neon-room-${name}-${i}.png` }) }
  if (name === 'demo') {
    console.log('fps normal', await fps(p))
    const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await p.waitForTimeout(1500); console.log('fps 4x throttle', await fps(p))
  }
  await ctx.close()
}
const [ctx, p] = await open({ recordVideo: { dir: 'reference/clips/s5-neon', size: { width: 1280, height: 720 } } })
await p.waitForTimeout(12000); await ctx.close()
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); await b.close()
