// Contact sheet of every CapCut sticker, drawn with the style's own CSS (layers as in Kinetic.tsx).
// SPOT=#ff3b8b CHORUS=1 OUT=reference/s4/sheet.png node tests/capcut-sheet.mjs
import { chromium } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
const spot = process.env.SPOT ?? '#ff3b8b'
const chorus = !!process.env.CHORUS
const cols = +(process.env.COLS ?? 26), cell = +(process.env.CELL ?? 74)
const css = readFileSync('src/styles/press.css', 'utf8')
const files = readdirSync('public/stickers').filter((f) => f.endsWith('.svg')).sort()
const cells = files.map((f) => {
  const s = readFileSync(`public/stickers/${f}`, 'utf8')
  const [, vb, body] = /viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>/.exec(s)
  const [x, y, w, h] = vb.split(' ').map(Number), pad = 10
  const g = (c, t = '') => `<g class="${c}" ${t}>${body}</g>`
  return `<div class="press-sticker" style="position:static;animation:none;width:${cell}px;height:${cell}px"><svg class="press-art" viewBox="${x - pad} ${y - pad} ${w + 2 * pad} ${h + 2 * pad}">${g('halo shadow', 'transform="translate(3.2 3.6)"')}${g('halo cut')}${g('halo edge')}${g('art')}</svg></div>`
})
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: cols * (cell + 14) + 28, height: 900 } })
await p.setContent(`<style>${css} body{margin:0} .press-root{position:static;padding:14px;display:grid;grid-template-columns:repeat(${cols},${cell}px);gap:14px;${chorus ? '' : ''}}</style>
<div class="press-root ${chorus ? 'chorus' : ''}" style="--spot:${spot};background:${chorus ? spot : '#e9e4d8'}">${cells.join('')}</div>`)
await p.locator(".press-root").screenshot({ path: process.env.OUT ?? 'reference/s4/sheet.png' })
console.log(files.length, 'stickers')
await b.close()
