// The built desktop app, style by style: memory (private, all processes), CPU (% of the whole machine), fps.
// STYLES=karaoke,koi  LOW=1 (low-power on)  THROTTLE=4 (slow the page's CPU, like an old laptop)  EXTRA="--switch"
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { writeFileSync } from 'node:fs'
const dir = process.env.HIBIQ_TEST_PROFILE || `${process.env.TEMP}/hibiq-perf-profile`
const app = await electron.launch({ args: ['.', '--mute-audio', `--user-data-dir=${dir}`, ...(process.env.EXTRA ?? '').split(' ').filter(Boolean)], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: process.env.HIBIQ_BRIDGE_APP || 'no-such-player' } })
const metrics = async (ms = 6000) => {
  await app.evaluate(({ app }) => void app.getAppMetrics())
  await new Promise((r) => setTimeout(r, ms))
  return app.evaluate(({ app }) => { const m = app.getAppMetrics(); const mb = (t) => Math.round(m.filter((x) => !t || x.type === t).reduce((a, x) => a + (x.memory.privateBytes ?? 0), 0) / 1024); return { mb: mb(), gpu: mb('GPU'), tab: mb('Tab'), main: mb('Browser'), cpu: +m.reduce((a, x) => a + x.cpu.percentCPUUsage, 0).toFixed(2) } })
}
const win = await app.firstWindow()
await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setBounds({ x: 0, y: 0, width: 1920, height: 1080 }) })
await win.waitForTimeout(3000)
await win.evaluate((low) => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":5}'); s.state.style = 'karaoke'; s.state.lowPower = low ? 'on' : 'auto'; localStorage.setItem('hibiq.settings', JSON.stringify(s)) }, !!process.env.LOW)
await win.reload(); await win.waitForTimeout(3000)
const out = { connect: await metrics() }
console.log('connect', JSON.stringify(out.connect))
if ((await win.evaluate(() => window.__hibiqProbe?.().mode)) === 'none') await demo(win).click()
if (process.env.THROTTLE) { const c = await win.context().newCDPSession(win); await c.send('Emulation.setCPUThrottlingRate', { rate: +process.env.THROTTLE }) }
const all = 'karaoke,reel,notify,lock,drive,pass,ladder,editorial,kinetic,neon,aurora,constellation,branches,code,paint,particles,depth,vinyl,koi,caredit,classic-reel,classic-kinetic,classic-depth,punch'
for (const id of (process.env.STYLES ?? all).split(',')) {
  await win.evaluate((i) => window.__hibiqSetStyle(i), id)
  await win.waitForTimeout(6000)
  const fps = win.evaluate(() => new Promise((r) => { const d = []; let l = performance.now(); const t0 = l; const f = (t) => { d.push(t - l); l = t; if (t - t0 < 5500) requestAnimationFrame(f); else { d.sort((a, b) => a - b); r({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1) }) } }; requestAnimationFrame(f) }))
  out[id] = { ...(await metrics()), ...(await fps) }
  console.log(id, JSON.stringify(out[id]))
}
if (process.env.MINIMISE) {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  await win.waitForTimeout(5000)
  out.minimised = await metrics(); console.log('minimised', JSON.stringify(out.minimised))
  // the tray figure is in tests/install.mjs: closing relaunches the app without a window
}
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1))
await Promise.race([app.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(0)
