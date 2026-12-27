// Car edit under rapid skips: does the app's own frame loop ever stop, and who is to blame?
// HIDE=1 hides the overlays like caredit.mjs. SHOTS=1 takes page screenshots like caredit.mjs; HEADED=1 uses a real window; N plays.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const N = Number(process.env.N ?? 22), CH = process.env.CHANNEL, SHOTS = process.env.SHOTS === '1'
const b = await chromium.launch({ headless: process.env.HEADED !== '1', channel: CH, args: ['--site-per-process', '--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
await p.addInitScript(() => {
  if (window.top !== window) return
  localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 }))
  const m = (window.__m = { msgs: 0, kinds: {}, maxGap: 0, longest: 0, frames: 0 })
  addEventListener('message', (e) => { if (!/youtube/.test(e.origin)) return; m.msgs++; try { const d = JSON.parse(e.data); m.kinds[d.event] = (m.kinds[d.event] ?? 0) + 1 } catch {} }, true)
  let l = performance.now(); const f = (t) => { m.maxGap = Math.max(m.maxGap, t - l); l = t; m.frames++; requestAnimationFrame(f) }; requestAnimationFrame(f)
  new PerformanceObserver((x) => x.getEntries().forEach((e) => (m.longest = Math.max(m.longest, e.duration)))).observe({ type: 'longtask' })
})
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
const bc = await b.newBrowserCDPSession()
let last = null, bad = 0
for (let n = 0; n < N; n++) {
  let err = ''
  try {
    await p.waitForFunction((last) => { const s = window.__hibiqEdits?.now(); return s?.started && s.id !== last && s.slots[s.cur].on }, last, { timeout: 45000 })
    await p.waitForTimeout(1200)
    if (process.env.HIDE) await p.addStyleTag({ content: '.ed-grade,.ed-lyrics,.ce-tag,.drive-chip,.transport,.menu-btn,.edge,.ambient{visibility:hidden!important}' })
    if (SHOTS) for (let i = 0; i < 2; i++) { await p.screenshot({ path: 'reference/caredit/f.png', timeout: 15000 }); await p.waitForTimeout(1500) }
    else await p.waitForTimeout(1500)
  } catch (e) { err = e.message.split('\n')[0] }
  const m = await Promise.race([p.evaluate(() => { const m = { ...window.__m, id: window.__hibiqEdits.now().id }; Object.assign(window.__m, { msgs: 0, kinds: {}, maxGap: 0, longest: 0, frames: 0 }); return m }), new Promise((r) => setTimeout(() => r('JS FROZEN'), 8000))])
  console.log(n + 1, JSON.stringify(m), err)
  if (err || m === 'JS FROZEN') {
    bad++
    const a = await bc.send('SystemInfo.getProcessInfo'); await new Promise((r) => setTimeout(r, 3000)); const c = await bc.send('SystemInfo.getProcessInfo')
    console.log('cpu in 3 s', c.processInfo.map((x) => `${x.type}:${(x.cpuTime - (a.processInfo.find((y) => y.id === x.id)?.cpuTime ?? 0)).toFixed(1)}`).join(' '))
    for (let i = 0; i < 4; i++) { const ok = await Promise.race([p.evaluate(() => window.__m.frames), new Promise((r) => setTimeout(() => r('frozen'), 5000))]); console.log('  after', ok); await new Promise((r) => setTimeout(r, 3000)) }
    break
  }
  last = m.id
  await p.evaluate(() => window.__hibiqEdits.skip())
}
console.log(bad ? 'FROZE' : 'CLEAN')
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 5000))]); process.exit(bad)
