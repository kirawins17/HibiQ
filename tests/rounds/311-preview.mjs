// 3.11 quick look in the built preview (vite preview on 4173) with Playwright Chromium, for iterating
// on the Code Zoom camera and the album glass before the Tauri build.
//   node tests/rounds/311-preview.mjs <zoom|album> <outDir> [width] [height] [style]
import { demo } from '../_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [what = 'zoom', out = 'reference/3.11/preview', W = '1280', H = '800', style = 'code'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const ctx = await b.newContext({ viewport: { width: +W, height: +H } })
const w = await ctx.newPage()
const errs = []
w.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)))
w.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
await w.goto('http://127.0.0.1:4173')
await w.evaluate(({ style, zoom, full }) => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('hibiq.settings'))
  const v = k ? JSON.parse(localStorage.getItem(k)) : { state: { overrides: {} }, version: 0 }
  v.state.style = style
  if (full) v.state.lowPower = 'off'
  v.state.overrides = { ...v.state.overrides, code: { ...(v.state.overrides?.code ?? {}), codeZoom: zoom } }
  localStorage.setItem(k ?? 'hibiq.settings', JSON.stringify(v))
}, { style, zoom: what === 'zoom', full: !!process.env.FULL })
await w.reload()
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await demo(w).click()
await w.waitForTimeout(3500)
await w.mouse.move(+W / 2, +H / 3)
if (what === 'zoom') {
  for (let i = 0; i < 20; i++) {
    await w.screenshot({ path: join(out, `zoom-${W}x${H}-${String(i).padStart(2, '0')}.png`) })
    const r = await w.evaluate(() => { const c = document.querySelector('.code-row.cur .code-caret'); if (!c) return null; const b = c.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round) })
    if (!r || r[0] < 8 || r[1] < 8 || r[2] > +W - 8 || r[3] > +H - 8) console.log('caret off screen', i, r)
    await w.waitForTimeout(1000)
  }
} else {
  await w.waitForTimeout(1500)
  const cdp = await ctx.newCDPSession(w)
  for (const [n, dir] of [['1', 'open'], ['2', 'close']]) {
    const frames = []
    cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 640, maxHeight: 400 })
    await w.waitForTimeout(300)
    const t0 = Date.now() / 1000
    await w.keyboard.press('v')
    await w.waitForTimeout(1300)
    await cdp.send('Page.stopScreencast'); cdp.removeAllListeners('Page.screencastFrame')
    const kept = []; let next = t0 - 0.06
    for (const f of frames) if (f.t >= next) { kept.push(f); next = f.t + 0.06 }
    kept.forEach((f, i) => writeFileSync(join(out, `${what}-${n}${dir}-${String(i).padStart(2, '0')}.jpg`), Buffer.from(f.data, 'base64')))
    console.log(dir, frames.length, 'frames, kept', kept.length)
    await w.waitForTimeout(1500)
    console.log(dir, 'settled', JSON.stringify(await w.evaluate(() => ({ layers: [...document.querySelectorAll('.view-layer')].map((e) => [getComputedStyle(e).filter, getComputedStyle(e).opacity]), sweep: !!document.querySelector('.glass-sweep') }))))
  }
}
console.log('errors', JSON.stringify(errs))
await b.close()
