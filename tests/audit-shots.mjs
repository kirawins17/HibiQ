// Whole-app screenshots for the 3.4 audit: connect screen, the three player looks, every menu section,
// command palette, song search, shortcuts, mini window and a sample of styles, at 1600x900, 1366x768
// and 420x800. Also lists console errors per page.
//   node tests/audit-shots.mjs http://127.0.0.1:5196 before     -> reference/audit/before/*.png
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE, args } from './url.mjs'

const phase = args[0] || 'before'
const out = `reference/audit/${phase}`
mkdirSync(out, { recursive: true })
const SIZES = (process.env.SIZES || '1600x900,1366x768,420x800').split(',').map((s) => s.split('x').map(Number))
const SECTIONS = ['Look', 'Light', 'Words', 'Listen', 'App']
const STYLES = (process.env.STYLES || 'karaoke,reel,notify,drive,neon,vinyl,ladder,ipod').split(',')
const errors = []

const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
async function page(w, h, player = 'bar', hash = '') {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => errors.push(`${w} ${player}: ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/youtube|ERR_|favicon|net::/i.test(m.text()) && errors.push(`${w} ${player}: ${m.text().slice(0, 160)}`))
  await p.addInitScript((pl) => {
    if (sessionStorage.getItem('audit')) return
    sessionStorage.setItem('audit', '1')
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: pl }, version: 5 }))
  }, player)
  await p.goto(BASE + '/' + hash)
  return p
}
const wake = async (p, w, h) => {
  await p.mouse.move(w / 2, h / 2)
  await p.mouse.move(w / 2 + 7, h / 2 + 3)
}
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.png` })

for (const [w, h] of SIZES) {
  const tag = `${w}`
  // connect / first run
  let p = await page(w, h)
  await p.waitForTimeout(1500)
  await shot(p, `${tag}-connect`)
  await demo(p).click()
  await p.waitForTimeout(2500)
  await wake(p, w, h)
  await p.waitForTimeout(600)
  await shot(p, `${tag}-bar`)
  // menu, every section
  await p.keyboard.press('Escape')
  await p.waitForTimeout(1300)
  for (const s of SECTIONS) {
    await p.getByRole('tab', { name: s, exact: true }).click()
    await p.waitForTimeout(500)
    await shot(p, `${tag}-menu-${s.toLowerCase()}`)
  }
  await p.keyboard.press('Escape')
  await p.waitForTimeout(900)
  // palette, search, shortcuts
  await p.keyboard.press('Control+k')
  await p.waitForTimeout(600)
  await shot(p, `${tag}-palette`)
  await p.keyboard.type('mini')
  await p.waitForTimeout(300)
  await shot(p, `${tag}-palette-query`)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(500)
  await p.keyboard.press('/')
  await p.waitForTimeout(900)
  await shot(p, `${tag}-search`)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(600)
  await p.keyboard.press('Shift+?')
  await p.waitForTimeout(600)
  await shot(p, `${tag}-shortcuts`)
  await p.keyboard.press('Escape')
  await p.waitForTimeout(400)
  // toast
  await p.keyboard.press(']')
  await p.waitForTimeout(250)
  await shot(p, `${tag}-toast`)
  await p.keyboard.press('[')
  // styles
  if (w !== 1366) {
    for (const s of STYLES) {
      await p.evaluate((id) => window.__hibiqSetStyle(id), s)
      await p.waitForTimeout(s === 'drive' ? 4500 : 2200)
      await wake(p, w, h)
      await p.waitForTimeout(300)
      await shot(p, `${tag}-style-${s}`)
    }
  }
  // idle
  await p.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await p.waitForTimeout(4200)
  await shot(p, `${tag}-idle`)
  await p.close()

  for (const player of ['circle', 'retro']) {
    p = await page(w, h, player)
    await demo(p).click()
    await p.waitForTimeout(2500)
    await wake(p, w, h)
    await p.waitForTimeout(600)
    await shot(p, `${tag}-${player}`)
    await p.close()
  }
}
// mini window
for (const [w, h] of [[340, 120], [480, 160]]) {
  const p = await page(w, h, 'bar', '#mini')
  await p.waitForTimeout(1500)
  await shot(p, `mini-${w}x${h}`)
  await p.mouse.move(w / 2, h / 2)
  await p.waitForTimeout(500)
  await shot(p, `mini-${w}x${h}-hover`)
  await p.close()
}
await b.close()
console.log(JSON.stringify({ out, errors }, null, 1))
