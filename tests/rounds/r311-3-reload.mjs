// Round 3 probe for R2-P1: is the first win_ctl call slow only while the window is still hidden?
// Launches, waits, then reloads the page twice with the window already shown, and lists the IPC
// timings of each load.  node tests/rounds/r311-3-reload.mjs [out-dir]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const OUT = process.argv[2] ?? 'reference/3.11/rounds/round-3/startup-reload'
mkdirSync(OUT, { recursive: true })
const app = await launch('src-tauri/target/release/hibiq.exe')
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const read = () => w.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  const ipc = performance.getEntriesByType('resource').filter((e) => /ipc\.localhost/.test(e.name)).map((e) => ({ cmd: decodeURIComponent(e.name.split('/').pop()), start: Math.round(e.startTime), end: Math.round(e.responseEnd) })).sort((a, b) => a.start - b.start).slice(0, 8)
  return { visible: document.visibilityState, loadEnd: Math.round(nav.loadEventEnd), ipc }
})
const out = []
await w.waitForLoadState('load'); await sleep(2500)
out.push({ load: 'cold start', ...(await read()) })
for (let i = 1; i <= 2; i++) {
  await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
  out.push({ load: `reload ${i}`, ...(await read()) })
}
for (const o of out) console.log(o.load, o.visible, 'loadEnd', o.loadEnd, o.ipc.map((x) => `${x.cmd} ${x.start}-${x.end}`).join(', '))
writeFileSync(join(OUT, 'reload.json'), JSON.stringify(out, null, 1))
await app.close()
