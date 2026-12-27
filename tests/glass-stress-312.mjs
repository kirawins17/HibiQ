// 3.12: does the album switch ever take the page down? Many switches at full speed, watching for a crash and for memory.
//   node tests/glass-stress-312.mjs http://127.0.0.1:5322 [switches]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const url = process.argv[2], n = Number(process.argv[3] ?? 60)
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
let crashed = false, i = 0
p.on('crash', () => { crashed = true })
await p.goto(url); await demo(p).click(); await p.waitForTimeout(3000)
const heap = () => p.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1048576))
const h0 = await heap()
try { for (; i < n; i++) { await p.keyboard.press('v'); await p.waitForTimeout(i % 5 === 4 ? 300 : 1700) } } catch (e) { console.log(String(e.message).slice(0, 90)) }
console.log(url, crashed ? `CRASHED at switch ${i}` : `no crash in ${i} switches, heap ${h0} to ${await heap()} MB`)
await b.close()
process.exit(crashed ? 1 : 0)
