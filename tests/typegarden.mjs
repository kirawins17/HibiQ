// Type Garden: the garden grows, hands over without an empty frame, keeps clear of the player, and its
// colour picker works by keyboard and shows the credit.  BASE=http://127.0.0.1:5491 node tests/typegarden.mjs [folder]
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE, args } from './url.mjs'
const out = args[0], sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (ok, what) => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what) }
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
for (const [width, height] of [[1280, 800], [900, 600], [600, 900]]) {
  const p = await (await b.newContext({ viewport: { width, height } })).newPage(), errs = [], at = `${width}x${height}`
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'typegarden', startupIntro: false }, version: 5 })))
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await demo(p).click({ timeout: 90000 })
  await p.waitForSelector('.tg-canvas', { timeout: 60000 }); await sleep(2500)
  // eight seconds of frames: how much is painted, how low it reaches, how long a frame takes
  const r = await p.evaluate(async () => {
    const cv = document.querySelector('.tg-canvas'), g = cv.getContext('2d', { willReadFrequently: true }), k = cv.width / cv.clientWidth
    const bar = document.querySelector('.transport').getBoundingClientRect().top, gaps = []
    let least = 1e9, low = 0, prev = performance.now()
    const end = prev + 8000
    while (performance.now() < end) {
      await new Promise(requestAnimationFrame)
      const now = performance.now(); gaps.push(now - prev)
      if (gaps.length % 12 === 0) {
        const d = g.getImageData(0, 0, cv.width, cv.height).data; let n = 0
        for (let i = 3; i < d.length; i += 64) if (d[i] > 120) { n++; low = Math.max(low, Math.floor(i / 4 / cv.width) / k) }
        least = Math.min(least, n)
      }
      prev = performance.now()
    }
    gaps.sort((a, z) => a - z)
    return { least, low: Math.round(low), bar: Math.round(bar), mid: +gaps[gaps.length >> 1].toFixed(1), p95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1) }
  })
  check(r.least > 60, `${at} something is always painted (least ${r.least} samples)`)
  check(r.low <= r.bar, `${at} nothing reaches the player (lowest ${r.low}, player ${r.bar})`)
  console.log(`     ${at} frame gaps: median ${r.mid} ms, 95% under ${r.p95} ms`)
  await p.mouse.move(width / 2, height / 2); await p.mouse.move(width / 2 + 8, height / 2); await sleep(500)
  await p.locator('.sets-open').focus(); await p.keyboard.press('Enter'); await sleep(900)
  const box = await p.locator('.sets-list').boundingBox(), nav = await p.locator('.dock-nav').first().boundingBox().catch(() => null), pill = await p.locator('.sets-open').boundingBox()
  check(box.x >= 0 && box.x + box.width <= width && box.y + box.height < r.bar, `${at} the colour list fits`)
  check(!nav || pill.x + pill.width < nav.x, `${at} the button is clear of the nav`)
  const credit = p.locator('.sets-list a')
  check((await credit.innerText()) === 'a project by Akshat Agarwal' && (await credit.getAttribute('href')) === 'https://x.com/art_akshat', `${at} the credit and its link`)
  if (out) await p.screenshot({ path: `${out}/picker-${at}.png` })
  await p.keyboard.press('ArrowRight'); await sleep(200)
  check((await p.evaluate(() => localStorage.getItem('hibiq.typegarden.theme'))) === 'paper', `${at} arrows pick the next ground, and it is saved`)
  await p.keyboard.press('Escape'); await sleep(900)
  check((await p.locator('.sets-list').count()) === 0 && (await p.evaluate(() => document.activeElement?.classList.contains('sets-open'))), `${at} Esc closes it and keeps focus`)
  check((await p.evaluate(() => document.querySelector('.app').scrollLeft)) === 0, `${at} the app did not slide`)
  check(!errs.length, `${at} no page errors ${errs[0] ?? ''}`)
  await p.context().close()
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0)
