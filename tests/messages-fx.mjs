// Messages: fire every screen effect (and a few variants), screenshot each at its peak, check the
// bubbles react (light, shove, coats), report fps.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const PORT = process.env.PORT ?? 5174
const ALL = ['neon', 'confetti', 'fireworks', 'hearts', 'lasers', 'balloons', 'spotlight', 'meteors', 'galaxy', 'rain', 'snow', 'lightning', 'money', 'petals', 'bubbles', 'glitter', 'shockwave']
const FX = process.env.FX ? process.env.FX.split(',') : ALL
// when each effect looks its best
const PEAK = { shockwave: 300, fireworks: 2300, balloons: 2600, lightning: 1700, meteors: 2150, galaxy: 2600, rain: 2600, snow: 3000, money: 2200, petals: 2600, bubbles: 2800, glitter: 2200, neon: 1400 }
const b = await chromium.launch({ args: ['--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'reel' }, version: 5 })) } })
await p.goto(`http://127.0.0.1:${PORT}`)
// other edits can hot-reload the page: start the demo again whenever the hook is gone
const ready = async () => {
  if (await p.evaluate(() => typeof window.__reelFx === 'function').catch(() => false)) return
  await demo(p).click({ timeout: 20000 })
  await p.waitForTimeout(9000)
  await p.keyboard.press('Space') // hold the thread still so the shots are comparable
  await p.evaluate(() => { window.__reelFxLock = true })
}
let fails = 0
const ok = (c, m) => { if (!c) fails++; if (!c || process.env.VERBOSE) console.log(c ? 'PASS' : 'FAIL', m) }
const variants = (process.env.VARIANTS ?? '0,5').split(',').map(Number)
for (const fx of FX) for (const v of variants) {
  await ready()
  await p.evaluate(([f, vv]) => window.__reelFx(f, vv), [fx, v])
  // sample the bubbles through the effect: any light, shove or coat counts
  const probe = () => p.evaluate(() => {
    const root = document.querySelector('.imsg')
    const bs = [...document.querySelectorAll('.imsg-bubble')]
    return { on: root?.hasAttribute('data-fx'), lit: bs.some((x) => +(x.style.getPropertyValue('--fx-la') || 0) > 0.02), moved: bs.some((x) => (x.style.translate || '0 0').split(' ').some((v) => Math.abs(parseFloat(v)) > 0.3)), coat: bs.some((x) => ['--fx-wet', '--fx-frost', '--fx-glit'].some((k) => +(x.style.getPropertyValue(k) || 0) > 0.02)) }
  })
  const seen = { on: false, lit: false, moved: false, coat: false }
  const merge = (x) => { for (const k in seen) seen[k] ||= x[k] }
  const peak = PEAK[fx] ?? 1500
  for (let k = 0; k < 4; k++) { await p.waitForTimeout(peak / 4); merge(await probe()) }
  await p.screenshot({ path: `reference/messages-fx/${fx}-v${v}.png` })
  for (let k = 0; k < 4; k++) { await p.waitForTimeout(600); merge(await probe()) }
  const react = seen
  ok(react.on && (react.lit || react.moved || react.coat), `${fx} v${v} reaches the bubbles ${JSON.stringify(react)}`)
  await p.waitForTimeout(2200)
}
await ready()
const fps = await p.evaluate(() => new Promise((res) => { window.__reelFx('fireworks', 1); let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : res(n / 3) }; requestAnimationFrame(f) }))
console.log('fps during fireworks', fps.toFixed(1), 'checks failed', fails)
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors')
await b.close()
process.exit(errs.length || fails ? 1 : 0)
