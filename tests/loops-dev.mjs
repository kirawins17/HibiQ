// Which code runs animation frames, and who forces layout, in the dev build (readable names).
//   node tests/loops-dev.mjs [--style reel]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const STYLE = process.argv.includes('--style') ? process.argv[process.argv.indexOf('--style') + 1] : null
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => {
  const raf = window.requestAnimationFrame
  const by = (window.__rafBy = new Map())
  window.__rafOn = false
  window.requestAnimationFrame = (f) => {
    if (window.__rafOn) {
      const line = new Error().stack.split('\n').slice(2).find((l) => !/node_modules|requestAnimationFrame/.test(l)) ?? '?'
      const k = line.replace(/^\s*at\s+/, '').replace(/\?t=\d+|\?v=\w+/g, '').replace(/https?:\/\/[^/]+\//, '').slice(0, 110)
      by.set(k, (by.get(k) ?? 0) + 1)
    }
    return raf(f)
  }
  for (const prop of ['offsetWidth', 'offsetHeight', 'clientWidth', 'clientHeight']) {
    const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) ?? Object.getOwnPropertyDescriptor(Element.prototype, prop)
    const owner = Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop) ? HTMLElement.prototype : Element.prototype
    Object.defineProperty(owner, prop, { get() { if (window.__rafOn) { const line = new Error().stack.split('\n').slice(2).find((l) => !/node_modules/.test(l)) ?? '?'; const k = 'LAYOUT ' + prop + ' ' + line.replace(/^\s*at\s+/, '').replace(/\?t=\d+|\?v=\w+/g, '').replace(/https?:\/\/[^/]+\//, '').slice(0, 100); by.set(k, (by.get(k) ?? 0) + 1) } return d.get.call(this) } })
  }
  const mm = window.matchMedia
  window.matchMedia = (q) => { if (window.__rafOn) { const k = 'MATCHMEDIA ' + q.slice(0, 40) + ' ' + (new Error().stack.split('\n')[2] ?? '').trim().replace(/https?:\/\/[^/]+\//, '').slice(0, 80); by.set(k, (by.get(k) ?? 0) + 1) } return mm.call(window, q) }
})
const show = async (label) => {
  await p.evaluate(() => { window.__rafBy.clear(); window.__rafOn = true })
  await p.waitForTimeout(5000)
  const r = await p.evaluate(() => { window.__rafOn = false; return [...window.__rafBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25) })
  console.log(`\n=== ${label} (per 5 s) ===`)
  for (const [k, n] of r) console.log(String(n).padStart(6), k)
}
await p.goto('http://127.0.0.1:5341'); await p.waitForTimeout(4000)
await show('start page')
await demo(p).click(); await p.waitForTimeout(4000)
if (STYLE) { await p.evaluate((id) => window.__hibiqSetStyle(id), STYLE); await p.waitForTimeout(3000) }
await show('playing')
await b.close()
