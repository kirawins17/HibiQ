// Where the CPU goes: the whole process tree's CPU (% of one core) with parts of the window switched off.
//   node tests/rounds/r312-cpu.mjs [--exe path] [--play] [--cases all,no contours] [--laps 3]   (laps take the cases in turn, so the place in the song does not decide)
import { demo } from '../_demo.mjs'
import { launch, sleep } from '../tauri-launch.mjs'
import { treeStats } from '../tauri-win32.mjs'
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const app = await launch(arg('exe', 'src-tauri/target/release/hibiq.exe'))
const p = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
await demo(p).waitFor({ timeout: 60000 })
await sleep(9000)
if (process.argv.includes('--play')) { await demo(p).click(); await sleep(9000) }
const cases = { all: '', 'no contour drift': '.topo{animation:none!important}', 'no contours': '.topo{display:none!important}', 'no edge light': '.edge-light,.edge{display:none!important}', 'no nav or Q': '.dock-nav,.qdial{display:none!important}', 'no bar': '.transport{display:none!important}', 'no stage': '.stage{display:none!important}', 'no CSS animation at all': '*,*::before,*::after{animation:none!important}', 'all again': '' }
await p.evaluate(() => { const s = document.createElement('style'); s.id = 'cpu-test'; document.head.append(s) })
console.log('running animations', JSON.stringify(await p.evaluate(() => { const n = {}; for (const a of document.getAnimations()) { if (a.playState !== 'running') continue; const k = (a.animationName ?? a.transitionProperty ?? 'script') + ' ' + (a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').toString().slice(0, 40); n[k] = (n[k] ?? 0) + 1 } return n })))
const only = arg('cases', '').split(',').filter(Boolean), laps = Number(arg('laps', '1'))
const seen = {}
for (let lap = 0; lap < laps; lap++) for (const [name, css] of Object.entries(cases)) {
  if (only.length && !only.includes(name)) continue
  await p.evaluate((css) => { document.getElementById('cpu-test').textContent = css }, css)
  await sleep(2000)
  const a = treeStats(app.child.pid), t = Date.now(); await sleep(6000); const b = treeStats(app.child.pid)
  ;(seen[name] ??= []).push(((b.cpuSec - a.cpuSec) / ((Date.now() - t) / 1000)) * 100)
}
for (const [name, v] of Object.entries(seen)) console.log(`${name.padEnd(26)} ${v.map((x) => x.toFixed(1)).join('  ')}   mean ${(v.reduce((x, y) => x + y, 0) / v.length).toFixed(1)} %`)
await app.close(); process.exit(0)
