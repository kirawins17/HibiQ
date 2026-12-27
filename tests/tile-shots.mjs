// The mini player in every player shape and a narrow window: shown, hidden, and back out again.
//   URL=http://localhost:5341 node tests/tile-shots.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/dj-mix'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
for (const [name, player, width, height] of [['bar-narrow', 'bar', 640, 720], ['circle', 'circle', 1280, 800], ['retro', 'retro', 1280, 800]]) {
  const p = await b.newPage({ viewport: { width, height } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
  await p.goto(process.env.URL ?? 'http://localhost:5341')
  await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
  await p.evaluate(async (player) => {
    const { useSettings } = await import('/src/state/settings.ts')
    useSettings.getState().setGlobal({ player })
    const it = (videoId, title) => ({ videoId, title, artist: 'Dua Lipa', rawTitle: title, channel: 'Dua Lipa', thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs: 177000 })
    window.__hibiqSearch.playNow(it('OiC1rgCPmUQ', 'Dance The Night')); window.__hibiqSearch.addToQueue(it('TUVcZfQe-Kw', 'Levitating'))
  }, player)
  await p.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() === 1, null, { timeout: 30000 })
  await p.mouse.move(width / 2, height - 60)
  await p.waitForTimeout(1500)
  await p.screenshot({ path: `${OUT}/${name}-1.png` })
  await p.locator('.yt-head').hover({ force: true })
  await p.getByRole('button', { name: 'Hide the video in the bar' }).click({ force: true })
  await p.waitForTimeout(1500)
  const shown = await p.locator('[data-yt-home]:visible').count()
  ok(shown === 1, `${name}: one button to bring the video back (${shown})`)
  await p.screenshot({ path: `${OUT}/${name}-2.png` })
  await p.locator('[data-yt-home]:visible').first().click({ timeout: 4000 }).catch((e) => ok(false, e.message.split('\n')[0]))
  await p.waitForTimeout(1200)
  const r = await p.evaluate(() => { const w = document.querySelector('.yt-win'); const r = w.getBoundingClientRect(); return { o: getComputedStyle(w).opacity, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight } })
  ok(r.o === '1' && r.inside, `${name}: the video is back, inside the window`)
  await p.evaluate(async () => (await import('/src/state/intents.ts')).setQueueOpen(true))
  await p.waitForTimeout(1000)
  await p.screenshot({ path: `${OUT}/${name}-3.png` })
  const over = await p.evaluate(() => {
    const w = document.querySelector('.yt-win')
    if (getComputedStyle(w).opacity === '0') return 'tucked'
    const a = w.getBoundingClientRect()
    return ['.sp-queue', '.transport', '.retro-deck', '.cp-buttons'].filter((q) => { const e = document.querySelector(q); if (!e) return false; const b = e.getBoundingClientRect(); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom }).join() || 'clear'
  })
  ok(over === (name === 'bar-narrow' ? 'tucked' : 'clear'), `${name}: with the queue open the video is ${over}`)
  await p.evaluate(async () => (await import('/src/state/intents.ts')).setQueueOpen(false))
  await p.waitForTimeout(1200)
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.yt-win')).opacity === '1'), `${name}: and it is back when the queue closes`)
  ok(errors.length === 0, `${name}: no page errors ${errors.slice(0, 2).join(' | ')}`)
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
