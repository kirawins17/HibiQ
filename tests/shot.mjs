// Screenshot one style at several moments of the demo song.
// usage: node tests/shot.mjs <style> <sec,sec,...> [out-prefix] [settings-json]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const [id, times = '4', prefix = `reference/shot-${process.argv[2]}`, extra = '{}'] = process.argv.slice(2)
const b = await chromium.launch({ channel: process.env.EDGE ? 'msedge' : undefined, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)))
await p.addInitScript(([id, extra]) => { if (!sessionStorage.getItem('shot')) { sessionStorage.setItem('shot', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id, ...JSON.parse(extra) }, version: 3 })) } }, [id, extra])
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
const t0 = Date.now()
const shots = []
for (const s of times.split(',').map(Number)) {
  const wait = s * 1000 - (Date.now() - t0)
  if (wait > 0) await p.waitForTimeout(wait)
  if (process.env.WAKE) { await p.mouse.move(700 + Math.random() * 50, 300); await p.waitForTimeout(250) }
  const path = `${prefix}-${s}.png`
  await p.screenshot({ path })
  shots.push(path)
}
console.log(shots.join(' '), errs.length ? '\nERRORS ' + errs.join(' | ') : '')
await b.close()
