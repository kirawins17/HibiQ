// Click Wheel: three moments of the demo each at desktop, 420 px and
// 4K, wheel scrub and transport keys, fps normal (1600x900) and the low profile (1366x768, 4x CPU
// throttle, low power on), console errors. CLIP=1 records a clip of each instead.
// Usage: node tests/players.mjs [port]
import { demo as playDemo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const URL = BASE
const IDS = ['ipod']
mkdirSync('reference/players', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const errs = []
let fail = 0
const check = (ok, ...m) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', ...m) }
const open = async (id, { w = 1600, h = 900, lowPower = 'off', video } = {}) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(video ? { recordVideo: { dir: video, size: { width: w, height: h } } } : {}) })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(id + ': ' + String(e)))
  p.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errs.push(id + ': ' + m.text()))
  await p.addInitScript(([id, lowPower]) => {
    if (sessionStorage.getItem('s')) return
    sessionStorage.setItem('s', '1')
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id, lowPower }, version: 5 }))
  }, [id, lowPower])
  await p.goto(URL)
  await playDemo(p).click({ force: true })
  await p.waitForSelector(sel(id), { timeout: 15000 })
  return [ctx, p]
}
// other workers' edits can hot-reload the page: start the demo again if it stopped
const sel = (id) => (id === 'ipod' ? '.ipod-lcd' : '.style-wrap')
const ready = async (p) => {
  const demo = playDemo(p)
  if (await p.getByRole("button", { name: "Follow this PC" }).count()) await demo.click().catch(() => {})
  await p.waitForSelector('.ipod-lcd', { timeout: 15000 }).catch(() => {})
}
const jump = async (p, ms) => (await ready(p), p.evaluate(async (ms) => { const { clock } = await import('/src/core/clock.ts'); clock.sync(ms, true, performance.now(), true) }, ms))
const pos = (p) => p.evaluate(() => window.__hibiqProbe().position)
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t0))) }; requestAnimationFrame(f) }))

if (process.env.CLIP) {
  for (const id of IDS) {
    const [ctx, p] = await open(id, { w: 1280, h: 720, video: `reference/clips/${id}` })
    await jump(p, 24_000)
    await p.mouse.move(1279, 719)
    await p.waitForTimeout(11000)
    await ctx.close()
  }
} else {
  // reference: a light existing style under the same machine load, so the numbers below can be read
  {
    const [ctx, p] = await open('pass')
    await p.waitForTimeout(1500)
    console.log('INFO baseline pass fps', await fps(p))
    await ctx.close()
  }
  for (const id of IDS) {
    for (const [w, h, tag] of [[1600, 900, 'desk'], [420, 860, 'narrow'], [3840, 2160, '4k']]) {
      const [ctx, p] = await open(id, { w, h })
      for (const ms of [5200, 14000, 29000]) {
        if (tag !== 'desk' && ms !== 29000) continue
        await jump(p, ms - 1200)
        await p.mouse.move(w - 1, h - 1)
        await p.waitForTimeout(1600)
        await p.screenshot({ path: `reference/players/${id}-${tag}-${Math.round(ms / 1000)}s.png` })
      }
      if (tag === 'desk') {
        const n = await fps(p)
        check(n >= 55, id, 'fps normal', n)
        if (id === 'ipod') {
          // turn the ring half a circle clockwise: the screen scrubs, release seeks about 10 s ahead
          await jump(p, 20_000)
          const r = await p.locator('.ipod-wheel').boundingBox()
          const cx = r.x + r.width / 2, cy = r.y + r.height / 2, R = r.width * 0.4
          const before = await pos(p)
          await p.mouse.move(cx, cy - R)
          await p.mouse.down()
          for (let a = 0; a <= 180; a += 10) await p.mouse.move(cx + R * Math.sin((a * Math.PI) / 180), cy - R * Math.cos((a * Math.PI) / 180))
          await p.screenshot({ path: `reference/players/ipod-scrub.png` })
          await p.mouse.up()
          await p.waitForTimeout(150)
          const after = await pos(p)
          check(after - before > 7000 && after - before < 14000, 'ipod wheel scrub seeks', Math.round(before), '->', Math.round(after))
          await p.locator('.ipod-center').click({ force: true })
          const paused = await p.evaluate(async () => (await import('/src/core/clock.ts')).clock.isPlaying())
          check(!paused, 'ipod centre button pauses')
          await p.locator('.ipod-center').click({ force: true })
        }
      }
      await ctx.close()
    }
    const [ctx, p] = await open(id, { w: 1366, h: 768, lowPower: 'on' })
    const cdp = await ctx.newCDPSession(p)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await p.waitForTimeout(1500)
    const n = await fps(p)
    check(n >= 30, id, 'fps low profile (4x throttle, 1366x768)', n)
    await ctx.close()
  }
  check(errs.length === 0, 'no console errors', errs.slice(0, 5).join(' | '))
}
await b.close()
process.exit(fail ? 1 : 0)
