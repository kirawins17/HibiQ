// 3.12 stage 8: the bar's liquid bead and the + menu's bloom, frame by frame, and that both come to rest.
//   PORT=5380 node tests/bar-liquid-312.mjs [out dir]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/stage-8/bar'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio'] })
const bead = (p) => p.evaluate(() => { const e = document.querySelector('.tp-bead'), r = e.getBoundingClientRect(); return { l: r.left, r: r.right, w: r.width, on: e.dataset.on === '1', o: +getComputedStyle(e).opacity } })
const running = (p) => p.evaluate(() => document.querySelector('.transport').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.transitionProperty ?? a.effect?.target?.className))
for (const [w, h] of [[1280, 800], [900, 600], [600, 900]]) {
  for (const reduced of w === 1280 ? [false, true] : [false]) {
    const tag = `${w}x${h}${reduced ? '-reduced' : ''}`
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
    const p = await ctx.newPage(), errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    await p.route(/__nowplaying/, (r) => r.abort())
    await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', style: 'karaoke', autoHide: false }, version: 5 })))
    await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1500)
    const box = (n) => p.getByRole('button', { name: n }).boundingBox()
    const A = await box(/^Previous/), Z = await box(/More controls/), T = await p.locator('.transport').boundingBox()
    const clip = { x: T.x, y: T.y - 8, width: T.width, height: T.height + 16 }
    await p.mouse.move(A.x + 18, A.y + 18); await p.waitForTimeout(1600) // the app may still be busy starting
    const at = await bead(p)
    ok(at.on && Math.abs(at.l - A.x) < 3 && Math.abs(at.w - A.width) < 3, `${tag}: the bead settles round the button under the pointer (${at.on} ${Math.round(at.l)} ${Math.round(at.w)} for ${Math.round(A.x)} ${Math.round(A.width)}, now ${Math.round((await box(/^Previous/)).x)})`)
    await p.mouse.move(Z.x + 18, Z.y + 18)
    if (!reduced) {
      await p.evaluate(() => document.querySelector('.tp-bead').getAnimations().forEach((a) => { a.pause(); a.currentTime = 120 }))
      const mid = await bead(p)
      ok(mid.w > 120, `${tag}: it stretches on its way (${Math.round(mid.w)} px long)`)
      await p.screenshot({ path: `${OUT}/${tag}-bead.png`, clip })
      await p.evaluate(() => document.querySelector('.tp-bead').getAnimations().forEach((a) => a.play()))
    }
    await p.waitForTimeout(800)
    const end = await bead(p)
    ok(Math.abs(end.l - Z.x) < 3 && Math.abs(end.w - Z.width) < 3, `${tag}: and settles round the next`)
    // the bloom, held at a few moments
    await p.mouse.click(Z.x + 18, Z.y + 18)
    if (!reduced) for (const ms of [90, 170, 280]) {
      await p.evaluate((ms) => document.querySelector('.fan').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = ms }), ms)
      await p.waitForTimeout(60)
      await p.screenshot({ path: `${OUT}/${tag}-bloom-${ms}.png`, clip: { x: w - 420, y: h - 520, width: 420, height: 520 } })
    }
    await p.evaluate(() => document.querySelector('.fan').getAnimations({ subtree: true }).forEach((a) => a.play()))
    await p.waitForTimeout(1500)
    const it = await p.evaluate(() => { const r = [...document.querySelectorAll('.fan-item')].map((e) => e.getBoundingClientRect()); return { n: r.length, in: r.every((x) => x.left >= 0 && x.right <= innerWidth && x.top > 0), each: r.some((x, i) => i && x.bottom > r[i - 1].top + 1) } })
    ok(it.n >= 7 && it.in && !it.each, `${tag}: ${it.n} items, on screen and apart`)
    await p.screenshot({ path: `${OUT}/${tag}-open.png` })
    await p.keyboard.press('Escape'); await p.waitForTimeout(1300)
    ok(await p.locator('.fan-item').count() === 0, `${tag}: Escape takes them back in`)
    await p.mouse.move(w / 2, 120, { steps: 3 }); await p.waitForTimeout(900)
    const dry = await bead(p), run = await running(p)
    ok(dry.o === 0 && !run.length, `${tag}: with the pointer away the bead is gone and nothing in the bar is animating ${run.join(',')}`)
    if (w === 1280 && !reduced) { // keyboard, and the drop from the play button
      await p.getByRole('button', { name: /^Pause|^Play/ }).focus(); await p.keyboard.press('Shift+Tab'); await p.waitForTimeout(700)
      ok((await bead(p)).on, 'keyboard: the bead follows the focus')
      await p.keyboard.press('Enter'); await p.waitForTimeout(40)
      ok(await p.locator('.tp-drop').count() === 1, 'previous takes a drop from the play button')
      await p.evaluate(() => document.querySelector('.tp-drop')?.getAnimations().forEach((a) => { a.pause(); a.currentTime = 130 }))
      await p.screenshot({ path: `${OUT}/${tag}-drop.png`, clip })
      await p.evaluate(() => document.querySelector('.tp-drop')?.getAnimations().forEach((a) => a.play()))
      ok(await p.locator('.tp-drop').waitFor({ state: 'detached', timeout: 4000 }).then(() => true, () => false), 'and the drop is gone after')
      const vol = p.getByRole('slider', { name: 'Volume' }), wide = () => p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
      await vol.focus(); await p.keyboard.press('Home'); await p.waitForTimeout(700); const lo = await wide()
      await p.locator('.vpill-cap').hover(); await p.mouse.wheel(0, -300); await p.waitForTimeout(700)
      ok(lo < 40 && await wide() > lo + 2, 'the volume pill still stretches with its level')
    }
    ok(!errs.length, `${tag}: no page errors ${errs.slice(0, 2)}`)
    await ctx.close()
  }
}
await b.close()
process.exit(bad ? 1 : 0)
