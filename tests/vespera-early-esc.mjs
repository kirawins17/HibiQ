// Leaving Vespera while it is still loading: Esc works whenever it is pressed, with or without the game opened before.
// node tests/vespera-early-esc.mjs [url]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
let bad = 0
for (const game of [false, true]) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => { if (parent === window) localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, lowPower: 'off', reducedMotion: 'off' }, version: 6 })); localStorage.setItem('vespera.gfx', 'low') })
  await p.goto(process.argv[2] ?? 'http://127.0.0.1:5341'); await demo(p).click(); await p.waitForTimeout(2000)
  if (game) { await p.keyboard.press('g'); await p.waitForTimeout(5000); await p.keyboard.press('Escape'); await p.waitForTimeout(1500) }
  await p.evaluate(() => window.__hibiqSetStyle('ipod')); await p.waitForSelector('.ipod-lcd'); await p.waitForTimeout(1200)
  for (const wait of [300, 1100, 1800, 2600, 4000]) {
    await p.locator('.ipod-menu').click(); await p.waitForTimeout(wait)
    const t = Date.now()
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); if (await p.locator('.world').count()) await p.keyboard.press('Escape')
    const left = await p.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 15000 }).then(() => true, () => false)
    if (!left) bad++
    console.log(left ? 'PASS' : 'FAIL', `${game ? 'after the game, ' : ''}Esc ${wait} ms in: ${left ? `out ${Date.now() - t} ms later` : 'still inside'}`, left ? '' : await p.evaluate(() => { const w = document.querySelector('.world iframe')?.contentWindow; return JSON.stringify({ active: document.activeElement?.tagName + '.' + document.activeElement?.className, valley: w?.document.hasFocus(), on: !!w?.vespera?.on, start: w?.document.querySelector('#start')?.className, state: w?.document.readyState }) }))
    if (!left) break
    await p.waitForTimeout(700)
  }
  await p.context().close()
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
