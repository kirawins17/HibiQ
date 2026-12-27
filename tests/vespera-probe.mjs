// Runs a function in the Vespera dev page (with ?dbg) and prints its JSON: node tests/vespera-probe.mjs "<js expression>"
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage()
await p.goto('http://127.0.0.1:5341/vespera/index.html?dbg&novm'); await p.waitForFunction(() => window.__height, null, { timeout: 60000 })
console.log(JSON.stringify(await p.evaluate(process.argv[2])))
await b.close()
