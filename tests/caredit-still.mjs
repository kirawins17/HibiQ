// Car edit, Still mode: the Sift layer-split canvas. Screenshots, no-repeat deals, fps (normal and 4x throttle).
//   BASE=http://127.0.0.1:5185 node tests/caredit-still.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
mkdirSync('reference/caredit', { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const fps = (p) => p.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 3000 ? requestAnimationFrame(f) : r(Math.round((ts.length - 1) * 1000 / (ts.at(-1) - ts[0]))) }; requestAnimationFrame(f) }))
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: process.env.CLIP ? { dir: 'reference/clips/s12-car', size: { width: 1280, height: 720 } } : undefined })
const p = await ctx.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
await p.addInitScript(() => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.caredit.mode', 'still'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })) })
await p.goto(BASE)
await demo(p).click()
await p.waitForSelector('canvas.still-gl', { timeout: 15000 }).catch(async (e) => { console.log(await p.evaluate(() => document.querySelector('.still')?.outerHTML.slice(0, 300))); throw e })
await p.waitForTimeout(2500)
const seen = []
for (let i = 0; i < 6; i++) {
  const src = await p.locator('.ce-tag').getAttribute('href')
  seen.push(src)
  await p.mouse.move(400 + i * 150, 300 + (i % 3) * 120)
  await p.waitForTimeout(2200)
  await p.screenshot({ path: `reference/caredit/still${i}.png` })
  await p.locator('.still').click({ position: { x: 800, y: 450 } })
  await p.waitForTimeout(1000)
}
ok(new Set(seen).size >= 2 && seen.every((s, i) => i === 0 || s !== seen[i - 1]), 'deals change: ' + seen.map((s) => s.slice(-24)).join(' | '))
console.log('canvases', await p.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.className + ' ' + c.width + 'x' + c.height)))
ok((await p.locator('canvas.still-gl').count()) === 1, 'one still canvas')
const f1 = await fps(p)
ok(f1 >= 55, `Still ${f1} fps`)
const cdp = await ctx.newCDPSession(p)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
await p.setViewportSize({ width: 1366, height: 768 })
await p.waitForTimeout(1000)
const f2 = await fps(p)
ok(f2 >= 30, `Still ${f2} fps at 4x throttle, 1366x768`)
ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '))
await ctx.close()
await b.close()
process.exit(fails ? 1 : 0)
