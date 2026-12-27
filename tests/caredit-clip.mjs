// Car edit: records short clips (Edits and Still) into reference/clips/s12-car.
//   BASE=http://127.0.0.1:5173 node tests/caredit-clip.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, renameSync, readdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const dir = 'reference/clips/s12-car'
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
for (const mode of ['still', 'edits']) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: dir + '/tmp', size: { width: 1280, height: 720 } } })
  const p = await ctx.newPage()
  await p.addInitScript((m) => { if (sessionStorage.s) return; sessionStorage.s = 1; localStorage.clear(); localStorage.setItem('hibiq.caredit.mode', m); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'caredit' }, version: 5 })) }, mode)
  await p.goto(BASE)
  await demo(p).click()
  if (mode === 'edits') await p.waitForFunction(() => { const s = window.__hibiqEdits?.now(); return s?.started && s.slots[s.cur].on }, null, { timeout: 60000 })
  else await p.waitForSelector('canvas.still-gl')
  await p.waitForTimeout(1500)
  for (let i = 0; i < 4; i++) {
    await p.mouse.move(250 + i * 250, 250 + (i % 2) * 250, { steps: 25 })
    await p.waitForTimeout(mode === 'still' ? 1800 : 1500)
    if (mode === 'still' && i === 1) await p.locator('.still').click({ position: { x: 640, y: 360 } })
  }
  const v = p.video()
  await ctx.close()
  renameSync(await v.path(), `${dir}/${mode}.webm`)
}
await b.close()
console.log(readdirSync(dir))
