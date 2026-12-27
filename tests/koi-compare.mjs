// Koi side-by-side: screenshots the pond on two dev servers (e.g. old backup vs current) at the same moments.
// PORTS=5176,5175 TAG=x node tests/koi-compare.mjs  -> reference/koi-compare/<tag>-<port>-<n>.jpg
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const ports = (process.env.PORTS ?? '5175').split(',')
const tag = process.env.TAG ?? 'cmp'
const W = +(process.env.W ?? 1600), H = +(process.env.H ?? 900)
mkdirSync('reference/koi-compare', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const port of ports) {
  const p = await b.newPage({ viewport: { width: W, height: H } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off' }, version: 5 })))
  await p.goto(`http://127.0.0.1:${port}`)
  await demo(p).click()
  await p.waitForTimeout(800)
  await p.evaluate(() => window.__hibiqSetStyle('koi'))
  await p.waitForTimeout(+(process.env.WAIT ?? 4000))
  for (let i = 0; i < +(process.env.N ?? 3); i++) {
    await p.screenshot({ path: `reference/koi-compare/${tag}-${port}-${i}.jpg`, type: 'jpeg', quality: 85 })
    await p.waitForTimeout(+(process.env.GAP ?? 5000))
  }
  console.log(port, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
  await p.close()
}
await b.close()
