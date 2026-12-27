// Notifications: (1) every word of every banner is visible before its line ends (line-synced, partly word-tagged,
// long wrapping, fast, Hindi, Japanese); (2) the full cover is shown at four viewports; fps normal and 4x throttled; clip.
import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
const URL = process.env.URL ?? 'http://127.0.0.1:5177'
mkdirSync('reference/clips/s2-notify', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const open = async (file, vp = { width: 1600, height: 900 }, extra = {}) => {
  const ctx = await b.newContext({ viewport: vp, ...extra })
  const p = await ctx.newPage()
  await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'notify' }, version: 5 })) } })
  await p.goto(URL)
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'More ways to connect' }).click().then(() => p.getByRole('button', { name: 'Choose files' }).click())])
  await ch.setFiles([resolve(file)])
  return [ctx, p]
}
const fps = (p) => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(Math.round((n * 1000) / (performance.now() - t0))) }; requestAnimationFrame(f) }))
let fail = 0
const check = (ok, ...m) => { if (!ok) fail++; console.log(ok ? 'PASS' : 'FAIL', ...m) }

// every word visible by the last frame its banner is up: sample each frame, keep the last snapshot per line
for (const [file, endAt] of [['tests/fixtures/s2-notify-line.lrc', 17500], ['tests/fixtures/s2-notify-word.lrc', 13500]]) {
  const [ctx, p] = await open(file)
  await p.evaluate(() => {
    window.__snap = new Map()
    const f = () => {
      const c = [...document.querySelectorAll('.ni-card.fresh')].at(-1)
      const t = c?.querySelector('.ni-text')
      if (t) {
        const w = [...t.querySelectorAll('.ntw')]
        const card = c.getBoundingClientRect()
        window.__snap.set(w.map((e) => e.textContent).join(''), { total: w.length, lit: w.filter((e) => e.classList.contains('on')).length, clipped: w.filter((e) => { const r = e.getBoundingClientRect(); return r.right > card.right + 1 }).length })
      }
      requestAnimationFrame(f)
    }
    requestAnimationFrame(f)
  })
  await p.waitForFunction((at) => window.__hibiqProbe().position > at, endAt, { timeout: 60000 })
  const snaps = await p.evaluate(() => [...window.__snap])
  check(snaps.length >= 3, `${file.split('/').pop()} lines seen`, snaps.length)
  // the final banner of the song is still live, so judge every line but it
  for (const [text, r] of snaps.slice(0, -1)) check(r.total > 0 && r.lit === r.total && r.clipped === 0, `  ${text.slice(0, 28)}`, JSON.stringify(r))
  await ctx.close()
}

// cover composition at four viewports
for (const [w, h] of [[1600, 900], [1366, 768], [2560, 1440], [600, 800]]) {
  const [ctx, p] = await open('tests/fixtures/s2-notify-line.lrc', { width: w, height: h })
  await p.waitForFunction(() => window.__hibiqProbe().position > 2500, null, { timeout: 30000 })
  await p.waitForTimeout(1200)
  await p.screenshot({ path: `reference/s2-notify-${w}x${h}.png` })
  const r = await p.evaluate(() => { const c = document.querySelector('.nf-sleeve').getBoundingClientRect(), k = document.querySelector('.ni-card.fresh').getBoundingClientRect(); return { cover: Math.round(c.width), onScreen: c.left >= 0 && c.right <= innerWidth && c.bottom <= innerHeight && c.top >= 0, overlapsBanner: c.left < k.right && c.right > k.left && c.top < k.bottom && c.bottom > k.top } })
  check(r.cover >= Math.min(w, h) * 0.3 && r.onScreen && !r.overlapsBanner, `cover ${w}x${h}`, JSON.stringify(r))
  await ctx.close()
}

{
  const [ctx, p] = await open('tests/fixtures/s2-notify-line.lrc', { width: 1366, height: 768 }, { recordVideo: { dir: 'reference/clips/s2-notify', size: { width: 1366, height: 768 } } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.waitForFunction(() => window.__hibiqProbe().position > 3000, null, { timeout: 30000 })
  console.log('fps normal', await fps(p))
  const c = await ctx.newCDPSession(p)
  await c.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  console.log('fps low', await fps(p))
  check(!errs.length, 'no page errors', errs.join('|'))
  await ctx.close()
}
await b.close()
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
process.exit(fail ? 1 : 0)
