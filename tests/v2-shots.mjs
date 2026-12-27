// v2 visuals: atmosphere and glow looks in the demo, at desktop, 4K and phone sizes, plus fps.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const BASE = 'http://127.0.0.1:5173'
const shots = [
  { name: 'rain-reel', style: 'reel', o: { rain: 0.85, grain: 0.15, vignette: 0.5 } },
  { name: 'rain-karaoke-sunset', style: 'karaoke', o: { rain: 0.6, glowLook: 'sunset' } },
  { name: 'snow-editorial-ice', style: 'editorial', o: { snow: 0.8, glowLook: 'ice' } },
  { name: 'dust-neon-vapor', style: 'neon', o: { dust: 0.9, glowLook: 'vapor' } },
  { name: 'mono-scroll', style: 'karaoke', o: { layout: 'tilted', glowLook: 'mono', harmony: 'tonal' } },
]
const b = await chromium.launch({ args: ['--use-gl=angle'] })
const out = []
for (const [vw, vh, tag] of (process.env.ONLY ? [[1600, 900, 'desktop']] : [[1600, 900, 'desktop'], [3840, 2160, '4k'], [390, 844, 'phone']])) {
  for (const s of tag === 'desktop' ? shots.filter((x) => !process.env.ONLY || x.name.startsWith(process.env.ONLY)) : shots.slice(0, 1)) {
    const p = await b.newPage({ viewport: { width: vw, height: vh } })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    await p.addInitScript((s) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: s.style, overrides: { [s.style]: s.o } }, version: 1 })), s)
    await p.goto(BASE)
    await demo(p).click()
    await p.mouse.move(vw / 2, vh / 2)
    await p.waitForTimeout(9000)
    await p.screenshot({ path: `reference/screens/v2/${s.name}-${tag}.png` })
    const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2000 ? requestAnimationFrame(f) : r((n * 1000) / (performance.now() - t0)) }; requestAnimationFrame(f) }))
    out.push(`${tag} ${s.name}: ${fps.toFixed(0)} fps${errors.length ? ' ERR ' + errors[0] : ''}`)
    await p.close()
  }
}
console.log(out.join('\n'))
await b.close()
