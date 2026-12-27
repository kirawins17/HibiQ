// Overnight 3.6 screenshots: the same scenes before and after, at five widths.
// PORT=5320 node tests/overnight-shots.mjs before|after [scene...]
import { demo as playDemo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE, args } from './url.mjs'
const tag = args[0] || 'after'
const only = args.slice(1)
const dir = `reference/overnight/${tag}`
mkdirSync(dir, { recursive: true })
const widths = [[360, 760], [390, 844], [768, 1024], [1366, 768], [1600, 900]]
const b = await chromium.launch({ args: ['--mute-audio'] })
const errs = []
const seed = (player) => (s) => {
  if (!sessionStorage.getItem('s')) {
    sessionStorage.setItem('s', '1')
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: s }, version: 5 }))
  }
}
async function page(w, h, player = 'bar') {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  p.on('pageerror', (e) => errs.push(`${w} ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && !/youtube|ERR_|net::|Failed to load resource/i.test(m.text()) && errs.push(`${w} ${m.text()}`))
  await p.addInitScript(seed(player), player)
  await p.goto(BASE)
  return p
}
async function demo(p) {
  await playDemo(p).click()
  await p.waitForTimeout(1800)
}
const scenes = {
  async idle(w, h) {
    const p = await page(w, h)
    await p.waitForTimeout(1500)
    await p.screenshot({ path: `${dir}/idle-${w}.png` })
    await p.close()
  },
  async bar(w, h) {
    const p = await page(w, h)
    await demo(p)
    await p.mouse.move(w / 2, h / 3)
    await p.waitForTimeout(500)
    await p.screenshot({ path: `${dir}/bar-${w}.png` })
    await p.close()
  },
  async circle(w, h) {
    const p = await page(w, h, 'circle')
    await demo(p)
    await p.mouse.move(w / 2, h / 3)
    await p.waitForTimeout(500)
    await p.screenshot({ path: `${dir}/circle-${w}.png` })
    await p.close()
  },
  async search(w, h) {
    const p = await page(w, h)
    // a small local taste so the empty sheet has picks (real keyless Deezer lookups)
    await p.evaluate(() => localStorage.setItem('hibiq.taste', JSON.stringify([{ t: Date.now() - 864e5, kind: 'like', title: 'Levitating', artist: 'Dua Lipa' }, { t: Date.now() - 864e5, kind: 'play', title: 'Blinding Lights', artist: 'The Weeknd' }])))
    await p.reload()
    await demo(p)
    await p.keyboard.press('/')
    await p.waitForTimeout(4500)
    await p.screenshot({ path: `${dir}/search-${w}.png` })
    await p.keyboard.type('K')
    await p.waitForTimeout(1600)
    await p.screenshot({ path: `${dir}/search-k-${w}.png` })
    await p.close()
  },
  async listen(w, h) {
    const p = await page(w, h)
    await demo(p)
    const btn = p.getByRole('button', { name: 'Listen' }).first()
    if (await btn.count()) await btn.click()
    else { await p.locator('#menu-btn').click(); await p.waitForTimeout(400); await p.getByRole('tab', { name: 'Listen' }).click() }
    await p.waitForTimeout(900)
    await p.screenshot({ path: `${dir}/listen-${w}.png` })
    const ch = p.getByRole('button', { name: 'Change hamster' })
    if (await ch.count()) { await ch.click(); await p.waitForTimeout(500); await p.getByRole('radio', { name: 'Night sky' }).hover(); await p.waitForTimeout(400); await p.screenshot({ path: `${dir}/listen-pick-${w}.png` }) }
    await p.close()
  },
  async styles(w, h) {
    const p = await page(w, h)
    await demo(p)
    const btn = p.getByRole('button', { name: 'More (Esc)' }).first()
    if (await btn.count()) await btn.click()
    else { await p.locator('#menu-btn').click(); await p.waitForTimeout(400); await p.getByRole('tab', { name: 'Look' }).click() }
    await p.waitForTimeout(900)
    await p.screenshot({ path: `${dir}/styles-${w}.png` })
    await p.evaluate(() => document.querySelector(".mn-card")?.scrollBy(0, 700)); await p.waitForTimeout(500); await p.screenshot({ path: `${dir}/styles-scroll-${w}.png` })
    await p.close()
  },
  async mini(w, h) {
    if (w > 400) return
    for (const [mw, mh, name] of [[300, 64, 'small'], [360, 120, 'medium'], [420, 220, 'large']]) {
      const p = await b.newPage({ viewport: { width: mw, height: mh } })
      await p.goto(`${BASE}/#mini`)
      await p.waitForTimeout(1200)
      await p.screenshot({ path: `${dir}/mini-${name}.png` })
      await p.hover('.mini'); await p.waitForTimeout(500)
      await p.screenshot({ path: `${dir}/mini-${name}-hover.png` })
      await p.close()
    }
  },
}
for (const [name, fn] of Object.entries(scenes)) {
  if (only.length && !only.includes(name)) continue
  for (const [w, h] of widths) {
    try { await fn(w, h) } catch (e) { errs.push(`${name} ${w}: ${e.message.split('\n')[0]}`) }
  }
  console.log(`done ${name}`)
}
await b.close()
console.log(errs.length ? `ERRORS\n${errs.join('\n')}` : 'no console errors')
