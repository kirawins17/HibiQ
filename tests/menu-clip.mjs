// Records a short clip of the menu (open, row hover, sections, thumbnail hover, families, search, Esc) and measures fps with it open.
//   BASE=http://127.0.0.1:5186 node tests/menu-clip.mjs   -> reference/clips/menu33/*.webm
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio'] })
const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: { dir: 'reference/clips/menu33', size: { width: 1280, height: 720 } } })
const p = await ctx.newPage()
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(2000)
const t = await p.locator('#menu-btn').boundingBox()
await p.mouse.move(t.x + t.width / 2, t.y + t.height / 2)
await p.waitForTimeout(700)
await p.mouse.click(t.x + t.width / 2, t.y + t.height / 2)
await p.waitForTimeout(1600)
for (const i of [1, 2, 4]) { const r = await p.locator('.menu-row').nth(i).boundingBox(); await p.mouse.move(r.x + 200, r.y + r.height / 2, { steps: 8 }); await p.waitForTimeout(600) }
for (const n of ['Light', 'App', 'Look']) { await p.getByRole('tab', { name: n }).click(); await p.waitForTimeout(900) }
// hover a few thumbnails (zoom, lean, accent glow), filter by family, search, then Esc out
for (const i of [0, 1, 2]) { const c = await p.locator('.sp-body .sp-thumb').nth(i).boundingBox(); await p.mouse.move(c.x + c.width * .2, c.y + c.height * .3, { steps: 6 }); await p.mouse.move(c.x + c.width * .8, c.y + c.height * .7, { steps: 14 }); await p.waitForTimeout(300) }
await p.getByRole('radio', { name: 'Cinematic' }).click(); await p.waitForTimeout(800)
await p.getByRole('radio', { name: 'Nature' }).click(); await p.waitForTimeout(800)
await p.keyboard.press('/'); await p.keyboard.type('neon', { delay: 120 }); await p.waitForTimeout(700)
await p.keyboard.press('Escape'); await p.waitForTimeout(500)
await p.getByRole('radio', { name: 'All', exact: false }).first().click(); await p.waitForTimeout(400)
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; f() }))
console.log('fps with the menu open:', fps.toFixed(1))
// low profile: 4x CPU throttle at 1366x768, hovering thumbnails with the menu open
await p.setViewportSize({ width: 1366, height: 768 })
const cdp = await ctx.newCDPSession(p)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
const lowP = p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; f() }))
for (const i of [0, 1, 2, 3]) { const c = await p.locator('.sp-body .sp-thumb').nth(i).boundingBox(); if (c) await p.mouse.move(c.x + c.width * .7, c.y + c.height * .6, { steps: 8 }) }
console.log('fps with the menu open, 4x throttle, hovering:', (await lowP).toFixed(1))
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
await p.keyboard.press('Escape'); await p.waitForTimeout(1000)
// Esc opens it again from anywhere, and closes it
await p.keyboard.press('Escape'); await p.waitForTimeout(1400)
await p.keyboard.press('Escape'); await p.waitForTimeout(1000)
await ctx.close(); await b.close()
