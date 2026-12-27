// The tags under the song (source, lyric sync) must never touch the seek row or its times, at any
// width from 360 to 1920, in HibiQ's YouTube player and when following an app with a long name.
// Needs the Vite dev server. usage: PORT=5321 node tests/bar-tags.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { BASE } from './url.mjs'
const item = { videoId: 'fHI8X4OXluQ', title: 'Blinding Lights', artist: 'The Weeknd', rawTitle: 'Blinding Lights', channel: 'The Weeknd - Topic', thumb: 'https://i.ytimg.com/vi/fHI8X4OXluQ/mqdefault.jpg', durationMs: 200000 }
const widths = [360, 400, 480, 560, 640, 700, 768, 820, 900, 1000, 1024, 1100, 1180, 1280, 1366, 1440, 1600, 1920]
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
let fails = 0
for (const scene of ['youtube', 'desktop']) {
  const p = await b.newPage({ viewport: { width: 1366, height: 800 } })
  await p.addInitScript(() => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', startupIntro: false }, version: 5 })); window.__hibiqEndlessResolve = async () => null })
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(1500)
  if (scene === 'youtube') {
    await p.evaluate((a) => window.__hibiqSearch.playNow(a), item)
    await p.waitForTimeout(4000)
  } else {
    await p.evaluate(async () => {
      const { usePlayback } = await import('/src/state/playback.ts')
      const s = usePlayback.getState()
      usePlayback.setState({
        mode: 'desktop', playing: true,
        track: { ...s.track, id: 'desktop:test', title: 'Midnight City', artist: 'M83', durationMs: 243000 },
        media: { appName: 'Some Very Long Music Player Name', controls: { play: true, pause: true, seek: true, next: true, prev: true, shuffle: true, repeat: true }, shuffle: false, repeat: 'off', volume: 0.7, muted: false, durationMs: 243000 },
      })
    })
    await p.waitForTimeout(800)
  }
  for (const w of widths) {
    await p.setViewportSize({ width: w, height: 800 })
    await p.mouse.move(w / 2, 400); await p.mouse.move(w / 2, 740)
    await p.waitForTimeout(250)
    const r = await p.evaluate(() => {
      const box = (el) => el && el.getBoundingClientRect()
      const row = document.querySelector('.transport .dock-source')
      const seek = box(document.querySelector('.transport .transport-seek'))
      if (!row) return { none: true }
      const rb = box(row)
      const tags = [...row.children].map((el) => ({ c: el.className.split(' ')[0], b: box(el), t: el.textContent.trim() }))
      const shown = tags.filter((x) => x.b.top < rb.bottom - 1 && x.b.width > 0)
      const bad = []
      for (const x of shown) {
        if (seek && x.b.right > seek.left - 2 && x.b.bottom > seek.top && x.b.top < seek.bottom) bad.push(`${x.c} overlaps seek`)
        if (seek && x.b.right > seek.left - 2) bad.push(`${x.c} reaches the seek column (${Math.round(x.b.right)} > ${Math.round(seek.left)})`)
        if (x.b.right > rb.right + 0.5) bad.push(`${x.c} spills out of its row`)
      }
      if (shown.length === 2 && shown[0].b.left < shown[1].b.right && shown[1].b.left < shown[0].b.right) bad.push('tags overlap each other')
      return { shown: shown.map((x) => x.t), bad }
    })
    const ok = r.none || r.bad.length === 0
    if (!ok) fails++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${scene} ${w}: ${r.none ? 'no tag row (compact)' : `[${r.shown.join(' | ')}] ${r.bad.join('; ')}`}`)
  }
  if (scene === 'youtube') await p.screenshot({ path: 'reference/bar361/tags-1920.png', clip: { x: 0, y: 650, width: 1920, height: 150 } })
  await p.close()
}
await b.close()
process.exit(fails ? 1 : 0)
