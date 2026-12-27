// 3.8: the slim bar and its + menu, at four sizes, by mouse and by keyboard, never over the video.
//   URL=http://localhost:5341 node tests/fan.mjs [shots folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
for (const [name, width, height] of [['wide', 1280, 800], ['short', 1280, 560], ['narrow', 760, 760], ['tiny', 420, 780]]) {
  const p = await b.newPage({ viewport: { width, height } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort()) // never reach the real bridge: it can pause other players
  await p.goto(process.env.URL ?? 'http://localhost:5341')
  await demo(p).click({ timeout: 60000 })
  await p.evaluate(() => { const it = (videoId, title) => ({ videoId, title, artist: 'Dua Lipa', rawTitle: title, channel: 'Dua Lipa', thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs: 177000 }); window.__hibiqSearch.playNow(it('OiC1rgCPmUQ', 'Dance The Night')); window.__hibiqSearch.addToQueue(it('TUVcZfQe-Kw', 'Levitating')) })
  await p.waitForSelector('.yt-win', { state: 'attached', timeout: 20000 })
  await p.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() === 1, null, { timeout: 12000 }).catch(() => console.log('     (YouTube did not start here; the window and the bar are still checked)'))
  await p.mouse.move(width / 2, height - 50)
  await p.waitForTimeout(900)
  const bar = await p.evaluate(() => [...document.querySelectorAll('.transport button')].filter((e) => e.getBoundingClientRect().width).map((e) => e.getAttribute('aria-label')))
  console.log(`     ${name} bar: ${bar.join(' | ')}`)
  ok(await p.evaluate(() => { const t = document.querySelector('.transport').getBoundingClientRect(); return [...document.querySelectorAll('.transport button')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= t.left && r.right <= t.right) }) }), `${name}: every button is inside the bar`)
  await p.screenshot({ path: `${OUT}/bar-${name}.png` })
  await p.getByRole('button', { name: 'More controls' }).click()
  await p.waitForTimeout(1300)
  await p.screenshot({ path: `${OUT}/fan-${name}.png` })
  const st = await p.evaluate(() => {
    const it = [...document.querySelectorAll('.fan-item')].map((e) => ({ n: e.getAttribute('aria-label'), r: e.getBoundingClientRect() }))
    const w = document.querySelector('.yt-win'); const v = getComputedStyle(w).opacity === '0' ? null : w.getBoundingClientRect()
    const nav = document.querySelector('.dock-nav').getBoundingClientRect(); const bar = document.querySelector('.transport').getBoundingClientRect()
    const hit = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1
    return { names: it.map((x) => x.n), inside: it.every((x) => x.r.left >= 0 && x.r.right <= innerWidth && x.r.top >= 0), video: !!v && it.some((x) => hit(x.r, v)), nav: it.some((x) => hit(x.r, nav)), each: it.some((x, i) => it.slice(i + 1).some((y) => hit(x.r, y.r))), bar: it.some((x) => hit(x.r, bar)) }
  })
  console.log('    ', st.names.join(' | '))
  ok(st.inside && !st.video && !st.nav && !st.each && !st.bar, `${name}: the items are clear of the video, the bars and each other ${JSON.stringify({ ...st, names: undefined })}`)
  if (name === 'wide') {
    await p.getByRole('menuitemcheckbox', { name: /Shuffle/ }).click({ force: true })
    ok(await p.locator('.toast').filter({ hasText: 'Lock queue' }).count() === 1, 'a control that cannot work says why')
    await p.keyboard.press('Escape')
    await p.waitForTimeout(1200)
    ok(await p.evaluate(() => document.activeElement.matches('.fan-main')) && !(await p.locator('.fan-item').count()), 'Esc closes it and focus is back on the +')
    await p.keyboard.press('Enter'); await p.waitForTimeout(700)
    const first = await p.evaluate(() => document.activeElement.getAttribute('aria-label'))
    for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowUp')
    const third = await p.evaluate(() => document.activeElement.getAttribute('aria-label'))
    ok(/Shuffle/.test(first) && third === 'Lyric timing', `the arrows walk the menu (${first.slice(0, 12)}, ${third})`)
    await p.screenshot({ path: `${OUT}/fan-keys.png` })
    await p.keyboard.press('Enter'); await p.waitForTimeout(700)
    await p.getByRole('button', { name: 'Lyrics later by 250 ms' }).click()
    ok(await p.getByText('+0.25 s').isVisible(), 'lyric timing opens and works')
    await p.screenshot({ path: `${OUT}/fan-timing.png` })
    await p.keyboard.press('Escape'); await p.waitForTimeout(600)
    // 3.12: the volume is a liquid pill whose length is the level; scrolling over it changes it
    const vol = p.getByRole('slider', { name: 'Volume' })
    const w0 = await p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
    await p.locator('.vpill-cap').hover() // the pill shrinks to its cap at zero, and the pointer has to stay on it
    await vol.focus(); await p.keyboard.press('Home'); await p.waitForTimeout(700)
    const wMin = await p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
    await p.mouse.wheel(0, -300); await p.waitForTimeout(700)
    const wUp = await p.evaluate(() => document.querySelector('.vpill').getBoundingClientRect().width)
    ok(wMin < 40 && wUp > wMin + 2 && (await vol.getAttribute('aria-valuetext')) !== 'Muted', `the volume pill stretches with the level (${Math.round(w0)}, ${Math.round(wMin)}, ${Math.round(wUp)})`)
    await p.screenshot({ path: `${OUT}/bar-volume.png`, clip: { x: 60, y: height - 130, width: width - 120, height: 130 } })
    await p.getByRole('button', { name: 'More controls' }).click(); await p.waitForTimeout(600)
    await p.getByRole('menuitem', { name: 'Hide everything' }).click(); await p.waitForTimeout(600)
    ok(await p.evaluate(() => document.querySelector('.app').classList.contains('bare')), 'Hide everything works from the menu')
  }
  ok(!errors.length, `${name}: no page errors ${errors.slice(0, 2).join(' | ')}`)
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
