// Whiplash ('ladder' id): screenshots over time for the demo or an .lrc fixture, plus one frame frozen
// mid-whip so the motion blur can be checked.
//   BASE=http://127.0.0.1:5191 FIX=demo|hindi|tokyo-drift|... SIZE=1600x900 N=8 FONT=archivo node tests/whiplash.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { BASE } from './url.mjs'
const FIX = process.env.FIX || 'demo'
const [W, H] = (process.env.SIZE || '1600x900').split('x').map(Number)
const N = Number(process.env.N || 8)
const GAP = Number(process.env.GAP || 900)
const out = `reference/whiplash`
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(process.env.DPR || 1) })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.addInitScript(([font, reduced, ovr, low]) => {
  if (sessionStorage.s) return
  sessionStorage.s = 1
  localStorage.clear()
  const overrides = { ladder: { ...(font ? { font } : {}), ...ovr } }
  localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'ladder', overrides, romanize: true, lowPower: low ? 'on' : 'off', reducedMotion: reduced ? 'on' : 'auto' }, version: 5 }))
}, [process.env.FONT || '', !!process.env.REDUCED, JSON.parse(process.env.OVR || '{}'), !!process.env.LOW])
await p.goto(BASE)
if (FIX === 'demo') await demo(p).click()
else {
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
  await ch.setFiles([resolve(`tests/fixtures/${FIX}.lrc`)])
}
await p.waitForSelector('.whiplash .wl-w.on', { timeout: 30000 })
const tag = `${FIX}-${W}x${H}${process.env.REDUCED ? '-reduced' : ''}`
for (let i = 0; i < N; i++) {
  await p.waitForTimeout(GAP)
  await p.screenshot({ path: `${out}/${tag}-${i}.png` })
}
// freeze a whip mid-flight
const froze = await p.evaluate(([AT, OUT]) => new Promise((r) => {
  const t0 = performance.now()
  const look = () => {
    const a = document.querySelector('.whiplash')?.getAnimations({ subtree: true }).filter((x) => x.playState === 'running' && x.effect?.target?.closest?.(OUT ? '.wl-line.out' : '.wl-w')) ?? []
    if (a.length) { a.forEach((x) => { x.pause(); x.currentTime = AT }); r(a.map((x) => { const e = x.effect.target; return (e.textContent + ' ' + e.className + ' ' + getComputedStyle(e).transform + ' ' + getComputedStyle(e).filter) })) }
    else if (performance.now() - t0 < 6000) requestAnimationFrame(look)
    else r(0)
  }
  look()
}), [Number(process.env.AT || 60), !!process.env.OUT])
await p.screenshot({ path: `${out}/${tag}-whip.png` })
console.log(tag, 'frozen animations', froze, 'errors', errs)
await b.close()
