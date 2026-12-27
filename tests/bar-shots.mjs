// The Bar look in three sources (demo, HibiQ's own YouTube player, following this PC), at 1366 and
// 768 wide, for before/after comparisons. Needs the Vite dev server (it sets the playback store
// directly for the "Follow this PC" case, since a test must not follow the owner's real player).
// usage: PORT=5321 node tests/bar-shots.mjs <label>
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
const label = process.argv[2] || 'after'
const dir = `reference/bar361/${label}`
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const errs = []
const item = { videoId: 'fHI8X4OXluQ', title: 'Blinding Lights', artist: 'The Weeknd', rawTitle: 'Blinding Lights', channel: 'The Weeknd - Topic', thumb: 'https://i.ytimg.com/vi/fHI8X4OXluQ/mqdefault.jpg', durationMs: 200000 }
const next = { ...item, videoId: '4NRXx6U8ABQ', title: 'Save Your Tears', thumb: 'https://i.ytimg.com/vi/4NRXx6U8ABQ/mqdefault.jpg' }
for (const [w, h] of [[1366, 768], [768, 1024]]) {
  for (const scene of ['demo', 'youtube', 'desktop']) {
    const p = await b.newPage({ viewport: { width: w, height: h } })
    p.on('pageerror', (e) => errs.push(`${scene} ${w} ${e.message}`))
    await p.addInitScript(() => { localStorage.setItem('hibiq.settings', JSON.stringify({ state: { player: 'bar', startupIntro: false }, version: 5 })); window.__hibiqEndlessResolve = async () => null })
    await p.goto(BASE)
    await demo(p).click()
    await p.waitForTimeout(1500)
    if (scene === 'youtube') {
      await p.evaluate(([a, n]) => { window.__hibiqSearch.playNow(a); window.__hibiqSearch.addToQueue(n) }, [item, next])
      await p.waitForTimeout(5000)
    }
    if (scene === 'desktop') {
      await p.evaluate(async () => {
        const { usePlayback } = await import('/src/state/playback.ts')
        const s = usePlayback.getState()
        usePlayback.setState({
          mode: 'desktop', playing: true,
          track: { ...s.track, id: 'desktop:test', title: 'Midnight City', artist: 'M83', album: 'Hurry Up, We\'re Dreaming', durationMs: 243000 },
          media: { appName: 'Spotify', controls: { play: true, pause: true, seek: true, next: true, prev: true, shuffle: true, repeat: true }, shuffle: true, repeat: 'list', volume: 0.7, muted: false, durationMs: 243000 },
        })
      })
      await p.waitForTimeout(800)
    }
    await p.mouse.move(w / 2, h / 2); await p.mouse.move(w / 2, h - 60)
    await p.waitForTimeout(700)
    await p.screenshot({ path: `${dir}/${scene}-${w}.png` })
    await p.screenshot({ path: `${dir}/${scene}-${w}-bar.png`, clip: { x: 0, y: h - (w < 900 ? 150 : 130), width: w, height: w < 900 ? 150 : 130 } })
    if (scene !== 'demo') {
      await p.getByRole('button', { name: 'More controls' }).click()
      await p.waitForTimeout(500)
      await p.screenshot({ path: `${dir}/${scene}-${w}-more.png` })
    }
    await p.close()
  }
}
console.log(errs.length ? errs.join('\n') : 'no page errors')
await b.close()
