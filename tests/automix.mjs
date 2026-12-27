// Automix end to end with a stand-in resolver (a known official video) instead of a YouTube key:
// real Deezer discovery, real YouTube player, crossfade, then HibiQ follows the new song.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import { BASE } from './url.mjs'
const b = await chromium.launch({ headless: false, args: ['--window-position=-2400,0', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1400, height: 860 } })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.addInitScript(() => {
  if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear() }
  window.__hibiqMixResolver = async () => '60ItHLz5WEA' // an official music video that allows embedding (checked via oEmbed)
})
await p.goto(BASE)
await demo(p).click()
await p.waitForTimeout(1500)
await p.mouse.move(600, 300)
await p.keyboard.press('p')
await p.getByRole('tab', { name: 'Listen' }).click()
await p.getByRole('switch', { name: 'Old Automix' }).click()
await p.waitForTimeout(1500)
await p.getByRole('button', { name: /Mix into the next one now/ }).click()
const t0 = Date.now()
await p.waitForFunction(() => window.__hibiqProbe().mode === 'mix', null, { timeout: 90000 }).catch(() => {})
const took = Math.round((Date.now() - t0) / 1000)
const a = await p.evaluate(() => ({ ...window.__hibiqProbe(), status: document.querySelector('.mixdeck-status')?.textContent }))
await p.waitForTimeout(3000)
const bpos = await p.evaluate(() => window.__hibiqProbe())
console.log('deck:', await p.evaluate(() => { const d = document.querySelector('.mixdeck'); return d ? { html: d.outerHTML.slice(0, 400), rect: JSON.stringify(d.getBoundingClientRect()), yt: !!window.YT?.Player, iframes: d.querySelectorAll('iframe').length } : 'no .mixdeck' }))
await p.keyboard.press('Escape')
await p.screenshot({ path: 'reference/automix.png' })
console.log('log:', JSON.stringify(await p.evaluate(() => window.__mixLog ?? [])))
console.log(JSON.stringify({ took, mode: a.mode, title: a.title, status: a.status, advancing: Math.round(bpos.position - a.position), playing: bpos.playing, errors: errs.slice(0, 3) }, null, 1))
await b.close()
