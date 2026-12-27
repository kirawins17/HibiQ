// Production build smoke test (vite preview): every style, panel, fullscreen, 3D chunk; zero console errors.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--use-gl=angle'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
const scripts = new Set()
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
p.on('pageerror', (e) => errors.push(String(e)))
p.on('request', (r) => r.resourceType() === 'script' && scripts.add(r.url().split('/').pop()))
await p.goto(BASE)
await p.waitForTimeout(600)
const before = [...scripts]
await demo(p).click()
for (const k of '12345678') {
  await p.keyboard.press(k)
  await p.waitForTimeout(k === '4' ? 2000 : 700)
}
await p.keyboard.press('p')
await p.waitForTimeout(400)
for (const t of ['Words', 'Light', 'Listen', 'App', 'Look']) await p.getByRole('tab', { name: t }).click()
await p.keyboard.press('f')
await p.waitForTimeout(500)
await p.keyboard.press('f')
// nothing loads until it is picked: Depth's code must not arrive from browsing the menu, only from choosing it
const depthBeforePick = [...scripts].some((s) => /Depth/.test(s))
await p.keyboard.press('Escape')
await p.evaluate(() => window.__hibiqSetStyle('depth'))
await p.waitForFunction(() => !!document.querySelector('.style-wrap[data-id="depth"]')?.firstElementChild, null, { timeout: 15000 })
const depthLazy = !before.some((s) => /Depth/.test(s)) && !depthBeforePick && [...scripts].some((s) => /Depth/.test(s))
console.log(JSON.stringify({ initialScripts: before, depthLoadedLazily: depthLazy, errors }, null, 1))
await b.close()
process.exit(errors.length === 0 && depthLazy ? 0 : 1)
