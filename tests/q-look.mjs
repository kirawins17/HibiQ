// Pictures of the Q: at rest, aiming, and dragged to each side and the middle.  URL=... node tests/q-look.mjs <out>
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE, args } from './url.mjs'
const OUT = args[0]; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
for (const [w, h] of [[1280, 800], [420, 780]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5 })).newPage()
  p.on('pageerror', (e) => console.log('ERR', e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(2500)
  const mid = async () => { const r = await p.locator('#qtab').boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2] }
  const aim = async (tag, i) => {
    await p.locator('#qtab').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
    await p.locator('.qfan-line').nth(i).focus(); await p.waitForTimeout(900)
    await p.screenshot({ path: `${OUT}/${w}-${tag}.png` })
    await p.keyboard.press('Escape'); await p.waitForTimeout(500)
  }
  await p.mouse.move(w / 2, h / 3); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/${w}-rest.png` })
  await aim('home', 3)
  for (const [tag, x, y] of [['right', w - 60, h * 0.4], ['middle', w / 2, h / 2], ['top', w * 0.3, 60], ['low', w - 50, h - 160]]) {
    const [cx, cy] = await mid()
    await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 20, cy - 10)
    await p.mouse.move((cx + x) / 2, (cy + y) / 2, { steps: 8 }); if (tag === 'right') await p.screenshot({ path: `${OUT}/${w}-drag.png` })
    await p.mouse.move(x, y, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(500)
    console.log(w, tag, 'asked', [x, y].map(Math.round), 'is at', (await mid()).map(Math.round))
    await aim(tag, 3)
  }
  await p.context().close()
}
await b.close()
