// 3.12 stage 8: the bead stays round its button when the bar's layout moves under a resting pointer.
//   PORT=5380 node tests/bead-shift-312.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', style: 'karaoke', autoHide: false }, version: 5 })))
await p.goto(BASE, { timeout: 90_000 })
await demo(p).click()
const btn = p.getByRole('button', { name: /^Previous/ })
await btn.waitFor()
await p.waitForTimeout(2500)
const gap = () => p.evaluate(() => {
  const a = document.querySelector('.tp-bead').getBoundingClientRect()
  const c = [...document.querySelectorAll('.transport button')].find((e) => /^Previous/.test(e.getAttribute('aria-label') ?? '')).getBoundingClientRect()
  return Math.round(Math.max(Math.abs(a.left - c.left), Math.abs(a.right - c.right)))
})
// keyboard focus holds the bead on the button while the layout moves
await p.keyboard.press('Tab')
await btn.focus(); await p.waitForTimeout(900)
ok(await gap() < 3, `settled (${await gap()} px off)`)
await p.setViewportSize({ width: 1000, height: 800 }); await p.waitForTimeout(1200)
ok(await gap() < 3, `still round it after the window narrows (${await gap()} px off)`)
// the volume pill's length is its level, so the buttons beside it move as it changes
const like = () => p.evaluate(() => {
  const a = document.querySelector('.tp-bead').getBoundingClientRect(), c = document.activeElement.getBoundingClientRect()
  return { off: Math.round(Math.max(Math.abs(a.left - c.left), Math.abs(a.right - c.right))), x: Math.round(c.left), name: document.activeElement.getAttribute('aria-label') }
})
await p.getByRole('button', { name: /up next|queue/i }).last().focus(); await p.waitForTimeout(900)
const was = await like()
await p.locator('.vpill').dispatchEvent('wheel', { deltaY: 2000, bubbles: true, cancelable: true }); await p.waitForTimeout(1200)
const now = await like()
ok(now.off < 3, `still round "${now.name}" after the volume pill changes (button moved ${now.x - was.x} px, bead ${now.off} px off)`)
await b.close()
process.exit(bad ? 1 : 0)
