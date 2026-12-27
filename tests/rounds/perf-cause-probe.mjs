// exploratory: one cold start, print log + timing breakdown
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = process.argv[2] || mkdtempSync(join(tmpdir(), 'hibiq-pc-'))
const t0 = Date.now()
const a = await launch('src-tauri/target/release/hibiq.exe', { dataDir: dir })
const tCdp = Date.now() - t0
const w = await a.page((u) => /^http:\/\/tauri\.localhost\//.test(u))
const tPage = Date.now() - t0
await demo(w).waitFor({ state: 'visible', timeout: 60000 })
const tBtn = Date.now() - t0
const pt = await w.evaluate(() => ({ origin: performance.timeOrigin, nav: performance.getEntriesByType('navigation')[0].toJSON(), res: performance.getEntriesByType('resource').map((r) => [r.name.slice(-50), Math.round(r.startTime), Math.round(r.responseEnd)]) }))
console.log(JSON.stringify({ t0, tCdp, tPage, tBtn, navStart: pt.origin - t0, dom: pt.origin + pt.nav.domContentLoadedEventEnd - t0, load: pt.origin + pt.nav.loadEventEnd - t0 }))
console.log('nav', JSON.stringify({ resp: pt.nav.responseEnd, dom: pt.nav.domContentLoadedEventEnd, load: pt.nav.loadEventEnd }))
console.log(pt.res.slice(0, 60).map((r) => r.join(' ')).join('\n'), 'resources', pt.res.length)
const lf = join(dir, 'logs', 'hibiq.log')
console.log(existsSync(lf) ? readFileSync(lf, 'utf8') : 'no log', 'spawn at', new Date(t0).toISOString())
await a.close()
