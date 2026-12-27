// FPS of the three control looks on a build (vite preview), 1366x768, normal and 4x CPU throttle.
// PORT=5322 node tests/dock-fps.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const g = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function fps(player, rate, lowPower) {
  const q = await g.newPage({ viewport: { width: 1366, height: 768 } })
  await q.addInitScript(([pl, low]) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: pl, autoHide: false, ...(low ? { lowPower: true } : {}) }, version: 5 })) }, [player, lowPower])
  await q.goto(BASE)
  await demo(q).click()
  await q.waitForTimeout(2500)
  const cdp = await q.context().newCDPSession(q)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await q.waitForTimeout(1000)
  const n = await q.evaluate(() => new Promise((res) => { let c = 0; const t0 = performance.now(); const f = () => { c++; if (performance.now() - t0 < 4000) requestAnimationFrame(f); else res(c / 4) }; requestAnimationFrame(f) }))
  await q.close()
  return Math.round(n * 10) / 10
}
const r = {}
for (const rate of [1, 4]) for (const pl of ['bar', 'circle', 'retro']) r[`${pl}@${rate}x`] = Math.max(await fps(pl, rate), await fps(pl, rate))
console.log(JSON.stringify(r))
await g.close()
