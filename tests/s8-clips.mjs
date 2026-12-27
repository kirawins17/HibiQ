// Records ~12 s clips of Branches and Paint: node tests/s8-clips.mjs [port]
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const BASE = `http://127.0.0.1:${process.argv[2] ?? 5180}`
const b = await chromium.launch({ args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
for (const id of ['branches', 'paint']) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: `reference/clips/s8-${id}`, size: { width: 1280, height: 720 } } })
  const q = await ctx.newPage()
  await q.goto(BASE)
  await demo(q).click()
  await q.evaluate((id) => window.__hibiqSetStyle(id), id)
  await q.waitForTimeout(13000)
  await ctx.close()
}
await b.close()
