// pictures of every menu page: node tests/menu-look.mjs <folder> [width] [height] [url]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const [dir, w = 1440, h = 900, url = 'http://127.0.0.1:5341'] = process.argv.slice(2)
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
await p.route(/__nowplaying/, (r) => r.abort())
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 200)))
await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { lowPower: 'off', startupIntro: false }, version: 6 })))
await p.goto(url)
await p.waitForTimeout(7000)
await demo(p).click()
await p.waitForTimeout(3000)
await p.mouse.move(640, 400); await p.mouse.move(700, h - 40, { steps: 5 }); await p.waitForTimeout(500)
await p.screenshot({ path: `${dir}/player.png` })
await p.click('#menu-btn')
await p.waitForTimeout(1500)
const names = ['style', 'light', 'text', 'together', 'app']
for (const n of names) {
  await p.click('.ks-strip'); await p.waitForTimeout(1500)
  if (n === 'style') { for (const h of ['light', 'text', 'together']) { await p.mouse.move(10, 10); const r = await p.locator(`[aria-controls="ks-${h}"] .ks-word`).boundingBox(); for (let i = 0; i < 8; i++) { await p.mouse.move(r.x + r.width * (.2 + i * .06), r.y + r.height * .4); await p.waitForTimeout(150) } await p.screenshot({ path: `${dir}/hover-${h}.png` }) } }
  await p.click(`.ks-link[aria-controls="ks-${n}"]`); await p.waitForTimeout(n === 'light' ? 1500 : 900)
  if (n === 'light') { await p.screenshot({ path: `${dir}/picked.png` }) }
  if (await p.locator('.ks[data-open]').count()) await p.waitForTimeout(3500)
  if (await p.locator('.ks[data-open]').count()) await p.keyboard.press('Escape')
  await p.waitForTimeout(1200)
  await p.screenshot({ path: `${dir}/${n}.png` })
  const m = await p.evaluate(() => { const c = document.querySelector('.mn-card[data-state=active]'); return [c.clientWidth, c.clientHeight, c.scrollHeight] })
  console.log(n, m.join(' '))
}
await b.close()
