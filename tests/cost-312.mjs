// 3.12: main-thread cost and frame rate with the demo playing, for comparing two builds.
//   node tests/cost-312.mjs http://127.0.0.1:5322 [http://other]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const BORDER = { enabled: true, shape: 'auto', radius: 24, notch: false, camera: 'off', camPos: 'center', camOffset: 0, camSize: 1, camIntensity: 0.8, camBeat: false, thickness: 3, colorSource: 'album', colorA: '#ff2a9d', colorB: '#7a4bff', speed: 1, opacity: 0.9 }
for (const url of process.argv.slice(2)) for (const animation of ['none', 'chase']) {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
  // the animation goes in through the saved settings, so any build can be measured, hook or not
  await p.addInitScript((a) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke', overrides: { karaoke: { border: a } } }, version: 5 })), { ...BORDER, animation })
  await p.goto(url); await demo(p).click(); await p.waitForTimeout(1500)
  await p.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await p.waitForTimeout(6000)
  const c = await p.context().newCDPSession(p); await c.send('Performance.enable')
  const m = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const a = await m()
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 8000 ? requestAnimationFrame(f) : r(+(n / 8).toFixed(1)) }; f() }))
  const z = await m(), s = z.Timestamp - a.Timestamp
  const edge = await p.evaluate(() => document.querySelectorAll('.edge-light > b').length)
  console.log(url, animation, JSON.stringify({ fps, mainThreadPct: +(100 * (z.TaskDuration - a.TaskDuration) / s).toFixed(1), scriptPct: +(100 * (z.ScriptDuration - a.ScriptDuration) / s).toFixed(1), edgeLights: edge }))
  await b.close()
}
