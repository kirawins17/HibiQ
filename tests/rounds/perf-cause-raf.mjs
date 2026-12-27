// who calls requestAnimationFrame on the start page (idle), per callback, over 5 s; also timers and rAF-less cost
//   HIBIQ_TEST_PORT_BASE=9900 node tests/rounds/perf-cause-raf.mjs
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-pcraf-')) })
const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
await w.addInitScript(() => {
  const o = window.requestAnimationFrame.bind(window)
  window.__raf = {}
  window.requestAnimationFrame = (cb) => { const k = String(cb).replace(/\s+/g, ' ').slice(0, 110) + '|len' + String(cb).length; window.__raf[k] = (window.__raf[k] || 0) + 1; return o(cb) }
  const si = window.setInterval.bind(window)
  window.__iv = {}
  window.setInterval = (cb, ms, ...r) => { const k = ms + 'ms ' + String(cb).replace(/\s+/g, ' ').slice(0, 90); window.__iv[k] = (window.__iv[k] || 0) + 0; return si(typeof cb === 'function' ? (...x) => { window.__iv[k]++; return cb(...x) } : cb, ms, ...r) }
})
await w.reload({ waitUntil: 'load' })
await demo(w).waitFor({ state: 'visible' })
await sleep(12000)
await w.evaluate(() => { for (const k in window.__raf) window.__raf[k] = 0; for (const k in window.__iv) window.__iv[k] = 0 })
await sleep(5000)
const r = await w.evaluate(() => ({ raf: window.__raf, iv: window.__iv, cls: document.querySelector('.app')?.className, canv: [...document.querySelectorAll('canvas')].map((c) => `${c.className || '(none)'} ${c.width}x${c.height} parent=${c.parentElement?.className}`), vis: document.visibilityState }))
console.log(JSON.stringify(r, null, 1))
await a.close()
