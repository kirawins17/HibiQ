// Two builds side by side, in turns: how soon the window can be used, memory and CPU on the start page,
// during the opening, and with the demo playing. Each run is a first start with throwaway data.
//   node tests/compare-exe.mjs old.exe new.exe [more.exe ...] [laps]   (each lap starts with a different one)
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
import { treeStats } from './tauri-win32.mjs'
const args = process.argv.slice(2)
const laps = /^\d+$/.test(args.at(-1)) ? args.pop() : '3'
const exes = args
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const seen = {}
const note = (exe, k, v) => ((seen[k] ??= {})[exe] ??= []).push(v)
const cpu = async (pid, ms) => { const x = treeStats(pid), t = Date.now(); await sleep(ms); const y = treeStats(pid); return ((y.cpuSec - x.cpuSec) / ((Date.now() - t) / 1000)) * 100 }
for (let i = 0; i < Number(laps); i++) for (const exe of [...exes.slice(i % exes.length), ...exes.slice(0, i % exes.length)]) {
  const app = await launch(exe), w = await app.page(isMain)
  // by element, not by role: the page is hidden while the film runs
  await w.locator('main.start').waitFor({ state: 'attached', timeout: 60000 })
  const s = await w.evaluate(() => ({ paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, film: !!document.querySelector('.startup-intro') }))
  note(exe, 'first paint, ms', s.paint ?? NaN)
  if (s.film) {
    await w.waitForSelector('.startup-intro canvas', { timeout: 20000 }).catch(() => {})
    let top = 0; const t0 = treeStats(app.child.pid), at = Date.now()
    while (await w.locator('.startup-intro').count()) { top = Math.max(top, treeStats(app.child.pid).mb ?? 0); if (Date.now() - at > 25000) break }
    const t1 = treeStats(app.child.pid)
    note(exe, 'opening: highest memory, MB', top); note(exe, 'opening: CPU seconds', t1.cpuSec - t0.cpuSec)
  }
  await sleep(20000)
  note(exe, 'start page: memory, MB', treeStats(app.child.pid).mb); note(exe, 'start page: CPU, % of a core', await cpu(app.child.pid, 8000))
  await demo(w).click(); await sleep(12000)
  note(exe, 'demo playing: CPU, % of a core', await cpu(app.child.pid, 10000)); note(exe, 'demo playing: memory, MB', treeStats(app.child.pid).mb)
  await app.close(); await sleep(1500)
}
const mid = (v) => [...v].sort((x, y) => x - y)[v.length >> 1]
for (const [k, v] of Object.entries(seen)) console.log(k.padEnd(34), exes.map((e) => `${mid(v[e] ?? [NaN]).toFixed(1).padStart(7)}  (${(v[e] ?? []).map((x) => x.toFixed(0)).join(' ')})`).join('   ->   '))
process.exit(0)
