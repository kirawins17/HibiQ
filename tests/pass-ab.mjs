// A/B fps of the pass style with parts of its CSS disabled
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.goto('http://127.0.0.1:5177'); await demo(p).click()
const fps = () => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 2500 ? requestAnimationFrame(f) : r(Math.round(n / 2.5)) }; requestAnimationFrame(f) }))
await p.evaluate(() => window.__hibiqSetStyle('lock')); await p.waitForTimeout(2000); console.log('lock', await fps())
await p.evaluate(() => window.__hibiqSetStyle('pass')); await p.waitForTimeout(2000); console.log('pass', await fps())
for (const [n, css] of [['no foil', '.pass-foil{display:none}'], ['no shadow', '.pass-card{filter:none}'], ['no mask', '.pass-main,.pass-stub{mask:none}'], ['no 3d', '.pass-card{transform:none!important;will-change:auto}']]) {
  await p.addStyleTag({ content: css }); await p.waitForTimeout(800); console.log('+', n, await fps())
}
await b.close()
