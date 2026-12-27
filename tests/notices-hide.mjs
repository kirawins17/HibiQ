// 3.8, since 3.12 under the top bar: every notice in its own place, never over the bar, the video or another notice; H hides
// everything, pointer moves bring nothing back, playback keys still work, H / Esc / double click return.
//   URL=http://localhost:5341 node tests/notices-hide.mjs [shots folder]
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'reference/v38'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const boxes = (p) => p.evaluate(() => Object.fromEntries(['.lyrics-pill', '.island:not(.lyrics-pill)', '.toast', '.transport', '.retro-deck', '.cp-buttons', '.yt-win:not([data-tucked])', '.dock-nav'].map((q) => { const e = document.querySelector(q); if (!e || getComputedStyle(e).visibility === 'hidden') return [q, null]; const r = e.getBoundingClientRect(); return [q, { l: r.left, t: r.top, r: r.right, b: r.bottom }] })))
const hit = (a, c) => a && c && a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1
const only = process.env.ONLY?.split(',')
for (const [name, player, width, height] of [['bar', 'bar', 1280, 800], ['narrow', 'bar', 640, 760], ['circle', 'circle', 1280, 800], ['retro', 'retro', 1280, 800]].filter(([n]) => !only || only.includes(n))) {
  const p = await b.newPage({ viewport: { width, height } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.addInitScript(() => localStorage.setItem('hibiq.lastSource', 'desktop'))
  // the copy of a module the page itself runs: after an edit under the dev server it has another address
  await p.addInitScript(() => { performance.setResourceTimingBufferSize?.(5000); window.__mod = (path) => import(performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.split('?')[0].endsWith(path)).pop() ?? path) })
  await p.goto(process.env.URL ?? 'http://localhost:5341')
  await p.waitForFunction(() => window.__playback?.getState().mode === 'desktop', null, { timeout: 60000 })
  await p.evaluate(async (player) => {
    const { useSettings } = await window.__mod('/src/state/settings.ts')
    useSettings.getState().setGlobal({ player })
    const it = (videoId, title) => ({ videoId, title, artist: 'Dua Lipa', rawTitle: title, channel: 'Dua Lipa', thumb: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, durationMs: 177000 })
    window.__hibiqSearch.playNow(it('OiC1rgCPmUQ', 'Dance The Night'))
  }, player)
  await p.waitForFunction(() => window.__hibiqSearch.active()?.getPlayerState?.() >= 1, null, { timeout: 15000 }).catch(() => {}) // a test browser may never get it playing: the notices do not need it
  const raise = () => p.evaluate(async () => {
    const pb = (await window.__mod('/src/state/playback.ts')).usePlayback
    const was = pb.getState().lyrics
    pb.getState().set({ lyrics: { status: 'none' } }) // the pill that stays until asked
    ;(await window.__mod('/src/core/radio.ts')).useRadio.setState({ status: 'paused', city: 'Toronto', station: { n: 'Test station' } })
    ;(await window.__mod('/src/state/toast.ts')).showToast('Added to your liked songs', { icon: 'heart' })
    return was.status
  })
  await p.mouse.move(width / 2, height - 60)
  // they take turns, so each is looked at whenever it is up
  const up = ['.lyrics-pill', '.island:not(.lyrics-pill)', '.toast'], seen = {}, pairs = new Set()
  await raise()
  for (let i = 0; i < 60 && up.some((q) => !seen[q]); i++) {
    await p.waitForTimeout(250)
    const x = await boxes(p)
    up.forEach((q, n) => {
      if (!x[q]) return
      seen[q] = x[q]
      for (const o of [...up.slice(n + 1), '.transport', '.retro-deck', '.cp-buttons', '.yt-win:not([data-tucked])']) if (hit(x[q], x[o])) pairs.add(`${q} on ${o}`)
    })
  }
  const missing = up.filter((q) => !seen[q])
  ok(!missing.length, `${name}: pill, radio and pop-up all get their turn ${missing.join(', ')}`)
  ok(Object.values(seen).every((r) => r.b < height * 0.5), `${name}: all under the top bar`)
  ok(!pairs.size, `${name}: nothing covers anything ${[...pairs].join(', ')}`)
  ok(Object.values(seen).every((r) => r.l >= 0 && r.r <= width), `${name}: inside the window`)
  await p.screenshot({ path: `${OUT}/notices-${name}.png` })

  // H
  await p.evaluate(() => document.activeElement?.blur?.())
  await p.keyboard.press('h')
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${OUT}/hide-${name}-hint.png` })
  ok(await p.getByText('Press H to bring it back').isVisible(), `${name}: says how to come back`)
  await p.waitForTimeout(4600)
  for (let i = 0; i < 12; i++) await p.mouse.move(80 + i * 40, height - 30 - i * 20)
  await raise()
  await p.waitForTimeout(800)
  const gone = await p.evaluate(() => ['.dock-nav', '.transport', '.retro-deck', '.circle-player', '.notices'].filter((q) => { const e = document.querySelector(q); return e && e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden' }).concat(getComputedStyle(document.querySelector('.yt-win')).opacity !== '0' ? ['video'] : []))
  ok(!gone.length, `${name}: nothing comes back when the mouse moves ${gone.join(', ')}`)
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.stage')).cursor === 'none'), `${name}: no pointer`)
  await p.screenshot({ path: `${OUT}/hide-${name}.png` })
  for (const k of ['/', '?', 'p', 'Control+k']) await p.keyboard.press(k)
  await p.waitForTimeout(400)
  ok(!(await p.locator('[role="dialog"]:visible').count()), `${name}: keys that open things do nothing`)
  if (name === 'bar') {
    const was = await p.evaluate(() => window.__hibiqSearch.active().getPlayerState())
    await p.keyboard.press('Space'); await p.waitForTimeout(900)
    if (was !== 1) console.log('SKIP Space: this browser never got the video playing')
    else ok((await p.evaluate(() => window.__hibiqSearch.active().getPlayerState())) === 2, 'Space still pauses the song')
  }
  if (name === 'circle') await p.mouse.dblclick(width / 2, 200)
  else await p.keyboard.press(name === 'retro' ? 'Escape' : 'H')
  await p.waitForTimeout(1100)
  const back = await p.evaluate(() => ({ nav: getComputedStyle(document.querySelector('.dock-nav')).visibility, video: getComputedStyle(document.querySelector('.yt-win')).opacity, menu: document.querySelector('#hibiq-menu.open') !== null }))
  ok(back.nav === 'visible' && back.video === '1' && !back.menu, `${name}: everything is back, the video too ${JSON.stringify(back)}`)
  ok(!errors.length, `${name}: no page errors ${errors.slice(0, 2).join(' | ')}`)
  await p.close()
}
await b.close()
process.exit(bad ? 1 : 0)
