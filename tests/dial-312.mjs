// 3.12: the menu tab never touches the player (bar, circle, retro) or the egg card, at four sizes.
//   PORT=5322 node tests/dial-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stages-2-5/dial'
mkdirSync(OUT, { recursive: true })
let bad = 0
const b = await chromium.launch({ args: ['--mute-audio'] })
for (const [w, h] of [[1280, 800], [900, 600], [600, 900], [1920, 1080]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage()
  await p.route(/__nowplaying/, (r) => r.abort()) // never reach the real bridge: it can pause other players
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(2000)
  await p.evaluate(() => window.__hibiqSetStyle('karaoke'))
  for (const look of ['Circle', 'Retro', 'Bar']) {
    await p.mouse.move(w / 2, h / 3); await p.keyboard.press('p'); await p.waitForTimeout(900)
    await p.getByRole('tab', { name: 'App', exact: true }).click(); await p.waitForTimeout(400)
    await p.locator('#hibiq-menu .gl-seg').first().getByText(look, { exact: true }).click()
    await p.keyboard.press('Escape'); await p.waitForTimeout(1300)
    if (look === 'Bar') await p.evaluate(() => window.__hibiqEgg?.('tokyo-drift'))
    await p.mouse.move(w / 2, h / 3 + 5); await p.waitForTimeout(900)
    const r = await p.evaluate(() => {
      const box = (s) => { const e = document.querySelector(s)?.getBoundingClientRect(); return e?.width ? { l: e.left, t: e.top, r: e.right, b: e.bottom } : null }
      const t = box('.qtab-btn'), hit = (x) => !!x && t.l < x.r && x.l < t.r && t.t < x.b && x.t < t.b
      const player = box('.transport, .retro-deck, .circle-player'), egg = box('.egg-note, .egg-media')
      return { t, player, egg, overPlayer: hit(player), overEgg: hit(egg), inside: t.b <= innerHeight && t.t >= 0 }
    })
    const good = !r.overPlayer && !r.overEgg && r.inside && r.player
    if (!good) bad++
    console.log(good ? 'PASS' : 'FAIL', `${w}x${h} ${look}`, good ? (look === 'Bar' ? `egg card ${r.egg ? 'shown' : 'not shown'}` : '') : JSON.stringify(r))
    await p.screenshot({ path: `${OUT}/${w}x${h}-${look.toLowerCase()}.png` })
  }
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
