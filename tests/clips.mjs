// Short clip of every style (6 s each, demo song) -> reference/clips/<style>.webm
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync, renameSync } from 'node:fs'
import { BASE } from './url.mjs'
const ids = ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','code','paint','particles','depth','vinyl','koi','classic-reel','classic-kinetic','classic-depth','punch']
mkdirSync('reference/clips', { recursive: true })
const b = await chromium.launch({ args: ['--use-gl=angle'] })
for (const id of ids) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: 'reference/clips/tmp', size: { width: 1280, height: 720 } } })
  const p = await ctx.newPage()
  await p.addInitScript((id) => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id }, version: 2 })), id)
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(9000)
  const v = p.video()
  await ctx.close()
  renameSync(await v.path(), `reference/clips/${id}.webm`)
  console.log('clip', id)
}
await b.close()
