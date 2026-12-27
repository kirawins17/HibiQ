// CapCut edit: 12 s clip of the stickers in use, plus fps (normal and 4x CPU throttle at 1366x768).
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
const port = process.env.PORT ?? 5175
const run = async (w, h, throttle, video) => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--ignore-gpu-blocklist'] })
  const c = await b.newContext({ viewport: { width: w, height: h }, ...(video ? { recordVideo: { dir: 'reference/clips/s4-capcut', size: { width: w, height: h } } } : {}) })
  const p = await c.newPage()
  await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'kinetic' }, version: 5 })) })
  await p.goto(`http://127.0.0.1:${port}`)
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
  await ch.setFiles([resolve('tests/fixtures/stickers.lrc')])
  if (throttle) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await p.waitForFunction(() => window.__hibiqProbe().position > 29000, null, { timeout: 120000 })
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => (performance.now() - t0 < 3000 ? (n++, requestAnimationFrame(f)) : r(n / 3)); f() }))
  if (video) await p.waitForTimeout(9000)
  await c.close(); await b.close()
  return fps.toFixed(1)
}
console.log('fps normal', await run(1600, 900, false, true), 'low', await run(1366, 768, true, false))
