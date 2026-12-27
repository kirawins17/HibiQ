// Scrawl: screenshots of the silent demo at three window sizes, plus a burst to catch the smear, and
// the lyric card's box against the nav, the player bar and the window buttons. Browser only (vite).
// PORT=5190 OUT=reference/3.11/scrawl node tests/scrawl-shots.mjs   (REDUCED=1 for reduced motion)
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.env.OUT ?? 'reference/3.11/scrawl'
const SIZES = (process.env.SIZES ?? '1280x800,900x600,600x900').split(',').map((s) => s.split('x').map(Number))
const AT = (process.env.AT ?? '4,9,15,22').split(',').map(Number)
const BURST = Number(process.env.BURST ?? 10)
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const errs = []
const hits = []
for (const [width, height] of SIZES) {
  const p = await b.newPage({ viewport: { width, height }, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' })
  p.on('pageerror', (e) => errs.push(String(e)))
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  await p.addInitScript(() => {
    if (sessionStorage.s) return
    sessionStorage.s = 1
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'scrawl', startupIntro: false }, version: 5 }))
  })
  await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5190}`)
  await demo(p).click({ timeout: 30000 })
  const tag = `${process.env.REDUCED ? 'reduced-' : ''}${width}x${height}`
  const measure = async (name) => {
    const r = await p.evaluate(() => {
      const box = (s) => {
        const e = document.querySelector(s)
        if (!e) return null
        const b = e.getBoundingClientRect()
        return [b.left, b.top, b.right, b.bottom].map(Math.round)
      }
      return { card: box('.sc-card'), nav: box('.dock-nav'), bar: box('.transport'), cap: box('#hibiq-caption') }
    })
    const ov = (a, c) => (a && c ? Math.max(0, Math.min(a[2], c[2]) - Math.max(a[0], c[0])) * Math.max(0, Math.min(a[3], c[3]) - Math.max(a[1], c[1])) : 0)
    const out = r.card && (r.card[0] < 0 || r.card[2] > width || r.card[1] < 0 || r.card[3] > height)
    const row = { name, card: r.card, nav: r.nav, bar: r.bar, underNav: ov(r.card, r.nav), underBar: ov(r.card, r.bar), underCaption: ov(r.card, r.cap), outside: !!out }
    hits.push(row)
  }
  for (const s of AT) {
    await p.waitForFunction((ms) => window.__hibiqProbe().position > ms, s * 1000, { timeout: 120000 })
    await p.mouse.move(width / 2, height / 2)
    await p.screenshot({ path: join(OUT, `${tag}-${s}.png`) })
    await measure(`${tag}-${s}`)
  }
  if (width === 1280 && BURST) for (let i = 0; i < BURST; i++) await p.screenshot({ path: join(OUT, `${tag}-burst-${i}.png`) })
  await p.close()
}
for (const h of hits) console.log(JSON.stringify(h))
console.log(errs.join('|') || 'no errors')
await b.close()
