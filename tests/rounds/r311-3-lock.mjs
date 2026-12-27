// Round 3 probe for R2-L2: the Lock clock's text rects (what tests/tauri-layout-audit.mjs reads) against
// its box, as built and with two candidate rules.  node tests/rounds/r311-3-lock.mjs
import { demo } from '../_demo.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from '../tauri-launch.mjs'
const app = await launch('src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await demo(w).click({ timeout: 30000 })
await sleep(2000)
await w.evaluate(() => window.__hibiqSetStyle('lock'))
await sleep(3500)
const out = {}
for (const [k, css] of [['as built', ''], ['line-height normal', 'line-height: normal'], ['text-box trim', 'text-box: trim-both cap alphabetic']]) {
  out[k] = await w.evaluate((css) => {
    const t = document.querySelector('.lock-time'), d = document.querySelector('.lock-date')
    t.style.cssText = css
    const rr = (el) => { const r = document.createRange(); r.selectNodeContents(el); const x = [...r.getClientRects()].filter((q) => q.height > 0.5); return x.length ? [Math.min(...x.map((q) => q.top)), Math.max(...x.map((q) => q.bottom))].map(Math.round) : null }
    const b = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] }
    const o = { font: getComputedStyle(t).fontSize, timeBox: b(t), timeText: rr(t), dateBox: b(d), dateText: rr(d) }
    t.style.cssText = ''
    return o
  }, css)
}
mkdirSync('reference/3.11/rounds/round-3/lock-probe', { recursive: true })
console.log(JSON.stringify(out, null, 1))
writeFileSync('reference/3.11/rounds/round-3/lock-probe/lock-probe.json', JSON.stringify(out, null, 1))
await app.close()
