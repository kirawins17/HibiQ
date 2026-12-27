// Retro deck screenshots: sizes x styles x album palettes, plus pressed-key, locked and compact states.
// Usage: node tests/retro-deck-shots.mjs [baseUrl]   (writes reference/retro-deck/*.png)
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

import { BASE } from './url.mjs'
const OUT = 'reference/retro-deck'
mkdirSync(OUT, { recursive: true })
const PALETTES = {
  dark: { base: '#0a0710', colors: ['#2a1036', '#16163f', '#3a1a12', '#0f2630'], vivid: '#ff3d7f', vivid2: '#7a4bff', text: '#f7efe4', dim: 'rgba(247,239,228,0.38)' },
  light: { base: '#14140f', colors: ['#3d3a22', '#2c3a2a', '#3e3424', '#2a3236'], vivid: '#d9f2a6', vivid2: '#f5e3a0', text: '#fbf8ee', dim: 'rgba(251,248,238,0.38)' },
}
const only = process.argv[3]

const b = await chromium.launch({ args: ['--mute-audio'] })
async function open(w, h) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  await p.addInitScript(() => {
    if (!sessionStorage.getItem('s')) {
      sessionStorage.setItem('s', '1')
      localStorage.clear()
      localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'retro' }, version: 5 }))
    }
  })
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForSelector('.retro-deck')
  await p.waitForTimeout(1200)
  return p
}
const palette = (p, pal) => p.evaluate(async (pal) => {
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/state/playback.ts'))
  const m = await import(url)
  m.usePlayback.setState({ palette: pal })
}, pal)
const style = async (p, id) => { await p.evaluate((id) => window.__hibiqSetStyle(id), id); await p.waitForTimeout(1600) }
const wake = async (p) => { await p.mouse.move(300, 300); await p.mouse.move(320, 310); await p.waitForTimeout(500) }

const sizes = [[1600, 900, '1600'], [1366, 768, '1366'], [420, 800, '420'], [3840, 2160, '4k']]
const styles = ['karaoke', 'neon', 'editorial']
for (const [w, h, n] of sizes) {
  if (only && only !== n) continue
  const p = await open(w, h)
  for (const s of styles) {
    await style(p, s)
    for (const [pn, pal] of Object.entries(PALETTES)) {
      if (n !== '1600' && pn === 'light' && s !== 'karaoke') continue
      await palette(p, pal)
      await wake(p)
      await p.screenshot({ path: `${OUT}/${n}-${s}-${pn}.png` })
    }
  }
  if (n === '1600' || n === '420') {
    const box = await p.locator('.retro-deck').boundingBox()
    await p.screenshot({ path: `${OUT}/${n}-deck-crop.png`, clip: { x: Math.max(0, box.x - 20), y: box.y - 20, width: Math.min(w, box.width + 40), height: box.height + 40 } })
  }
  await p.close()
}

if (!only || only === 'states') {
  const p = await open(1600, 900)
  await style(p, 'karaoke')
  await palette(p, PALETTES.dark)
  await wake(p)
  const box = await p.locator('.retro-deck').boundingBox()
  const clip = { x: box.x - 20, y: box.y - 30, width: box.width + 40, height: box.height + 50 }
  // pressed: hold the mouse down on the next key... prev key (works in demo)
  const prev = p.getByRole('button', { name: /Previous track/ })
  const pb = await prev.boundingBox()
  await p.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2)
  await p.mouse.down()
  await p.waitForTimeout(150)
  await p.screenshot({ path: `${OUT}/state-pressed.png`, clip })
  await p.mouse.up()
  // paused: the play key pops back up
  await p.getByRole('button', { name: /Pause \(Space\)/ }).click()
  await p.waitForTimeout(400)
  await p.screenshot({ path: `${OUT}/state-paused.png`, clip })
  await p.getByRole('button', { name: /Play \(Space\)/ }).click()
  // locked room
  await p.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/core/room.ts'))
    const r = await import(url)
    r.useRoom.setState({ status: 'live', role: 'member', open: false })
  })
  await p.waitForTimeout(500)
  await p.screenshot({ path: `${OUT}/state-locked.png`, clip })
  await p.close()
}
if (!only || only === 'popover') {
  const p = await open(420, 800)
  await wake(p)
  await p.getByRole('button', { name: 'More controls' }).click()
  await p.waitForTimeout(400)
  await p.screenshot({ path: `${OUT}/420-popover.png` })
  await p.close()
}
if (!only || only === 'clip') {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, recordVideo: { dir: 'reference/clips/retro-deck', size: { width: 1366, height: 768 } } })
  const p = await ctx.newPage()
  await p.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'retro', autoHide: false }, version: 5 })) })
  await p.goto(BASE)
  await demo(p).click()
  await p.evaluate(() => window.__hibiqSetStyle('neon'))
  await p.waitForTimeout(4000)
  await p.mouse.move(600, 400)
  await p.mouse.move(620, 420, { steps: 4 })
  await p.getByRole('button', { name: 'Pause (Space)' }).click()
  await p.waitForTimeout(1500)
  await p.getByRole('button', { name: 'Play (Space)' }).click()
  await p.waitForTimeout(4000)
  await ctx.close()
}
await b.close()
console.log('done')
