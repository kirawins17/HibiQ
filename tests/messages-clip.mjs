// Messages: record a montage of every screen effect, and measure fps normal and in the low
// profile (low power on, 4x CPU throttle) at 1366x768.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const PORT = process.env.PORT ?? 5174
const ALL = ['fireworks', 'neon', 'lightning', 'galaxy', 'lasers', 'meteors', 'hearts', 'balloons', 'rain', 'snow', 'confetti', 'money', 'petals', 'bubbles', 'glitter', 'shockwave', 'spotlight']
const b = await chromium.launch({ args: ['--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const fpsOf = (p) => p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2500 ? requestAnimationFrame(f) : res(+(n / 2.5).toFixed(1)) }; requestAnimationFrame(f) }))
async function open(low, video) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, ...(video ? { recordVideo: { dir: 'reference/clips/s3-messages-fx', size: { width: 1366, height: 768 } } } : {}) })
  const p = await ctx.newPage()
  await p.addInitScript((lp) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'reel', lowPower: lp }, version: 5 })) } }, low ? 'on' : 'off')
  await p.goto(`http://127.0.0.1:${PORT}`)
  await demo(p).click()
  await p.waitForTimeout(6000)
  await p.evaluate(() => { window.__reelFxLock = true })
  return { ctx, p }
}
const out = {}
{
  // the montage: each effect fired while the song keeps playing
  const { ctx, p } = await open(false, true)
  out.idle = await fpsOf(p)
  for (const fx of ALL) {
    await p.evaluate((f) => window.__reelFx(f, 3), fx)
    if (['fireworks', 'galaxy', 'lightning', 'rain'].includes(fx)) out[fx] = await fpsOf(p)
    else await p.waitForTimeout(1900)
  }
  await p.waitForTimeout(1500)
  await ctx.close()
}
{
  const { ctx, p } = await open(true, false)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  out['low idle'] = await fpsOf(p)
  for (const fx of (process.env.LOWFX ?? 'fireworks,galaxy,confetti,rain,snow,lightning,glitter,neon,lasers').split(',')) {
    await p.evaluate((f) => window.__reelFx(f, 5), fx)
    out['low ' + fx] = await fpsOf(p)
    await p.waitForTimeout(2600)
  }
  await ctx.close()
}
console.log(JSON.stringify(out))
await b.close()
