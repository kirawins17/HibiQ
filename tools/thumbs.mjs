// Pre-renders a preview thumbnail for every style (public/thumbs/<id>.webp, 960x540 so the menu stays
// crisp at 2x), so the style picker shows live-looking previews without loading or running any style.
// Every thumbnail is the same moment of the silent demo dressed as "Never Gonna Give You Up" by Rick Astley:
// its title, artist, album and cover (looked up on iTunes Search when this runs), with the song's title as
// the chorus line. The demo's other lines are HibiQ's own words: the title is the only line of the song shown.
// Runs side by side when given separate lists of ids.
//   BASE=http://127.0.0.1:5173 node tools/thumbs.mjs [id,id]     (dev server running, ffmpeg on PATH)
// The style list is read from src/state/settings.ts, so new styles are picked up automatically.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const all = [...readFileSync('src/state/settings.ts', 'utf8').match(/STYLE_IDS = \[([\s\S]*?)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1])
const ids = process.argv[2]?.split(',') ?? all
const TARGET = 29.4 // seconds into the demo: the chorus line, about two thirds sung
// phone styles read best once the chorus message has fully arrived
// one-word-at-a-time styles are caught on a word, not between two
const AT = { reel: 31, 'classic-reel': 31, notify: 31.2, lock: 30.6, pass: 30.6, ladder: 28.9, 'classic-kinetic': 28.9, paint: 31.2, typegarden: 30.7 }
// scenes that need longer to settle (shaders warming, history to build up, a video edit to start)
const WARM = { aurora: 9000, caredit: 7000, vinyl: 7000, depth: 7000, 'classic-depth': 7000, constellation: 7000, branches: 7000, typegarden: 7000, koi: 7000, paint: 7000 }
// styles that show the song's history look best with earlier lines already in: they play through
// from just before the verse instead of jumping straight to the chorus
const HISTORY = new Set(['reel', 'classic-reel', 'constellation', 'branches', 'typegarden', 'paint', 'depth'])
const SONG = { title: 'Never Gonna Give You Up', artist: 'Rick Astley', album: 'Whenever You Need Somebody' }
const found = (await (await fetch('https://itunes.apple.com/search?term=rick+astley+never+gonna+give+you+up&entity=song&limit=25')).json()).results
const hit = found.find((r) => r.trackName === SONG.title && r.artistName === SONG.artist && r.collectionName.startsWith(SONG.album)) // not a remix or a cover version
if (!hit) throw new Error('iTunes returned no cover for the thumbnails: check the connection and run again')
const COVER = hit.artworkUrl100.replace('100x100bb', '600x600bb')
// the demo module, served with the song's names and cover in place of the demo's
const dressDemo = async (route) => {
  const res = await route.fetch()
  const js = (await res.text())
    .replaceAll('Glasshouse hours, nothing breaks tonight', SONG.title.replace('Gonna Give You Up', 'gonna give you up'))
    .replaceAll('Glasshouse Hours', SONG.title).replaceAll('HibiQ demo', SONG.artist).replaceAll('Demo reel', SONG.album)
  await route.fulfill({ response: res, body: `${js}\ndemoArt = () => ${JSON.stringify(COVER)};\n` })
}
mkdirSync('public/thumbs', { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
for (const id of ids) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 })
  const p = await ctx.newPage()
  await p.addInitScript((id) => {
    localStorage.clear()
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: id, startupIntro: false }, version: 6 }))
  }, id)
  await p.route(/__nowplaying/, (r) => r.abort()) // never reach the real players on this PC
  await p.route(/\/src\/core\/demo\.ts/, dressDemo)
  await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 })
  // no app chrome in the picture, nor the edge light (its colours are the listener's choice, not the style's); Drive's street video and Car edit's creator videos (someone else's
  // footage) are left out too
  await p.addStyleTag({ content: '.transport,.dock-nav,.qtab-btn,.menu-btn,.sfx,.sfx-wrap,.sp-open,.recheck,.drive-chip,.drive-credit,.ce-tag,.island,.style-pending,.notice,.toast,.drive-intro,.ci,.circle-player,.lyrics-pill,.game-prompt,.tg-toggle,.ipod-finish,.lq,.code-cam,.qdial,.edge,.edge-light,.topo,.mini-q,.fps{display:none!important} .drive iframe,.drive video{visibility:hidden!important} .drive{background:radial-gradient(120% 80% at 50% 70%,#3a1014,#07060b)!important} .ed-slot{visibility:hidden!important} .caredit{background:radial-gradient(34% 3% at 24% 40%,#ff3b4a,transparent),radial-gradient(34% 3% at 76% 40%,#ff3b4a,transparent),radial-gradient(60% 1.2% at 50% 40%,#ff8a7a,transparent),radial-gradient(90% 40% at 50% 46%,#8e1020aa,transparent),radial-gradient(120% 80% at 50% 100%,#3a0812,#07060b 70%)!important}' })
  await p.waitForFunction(() => window.__playback)
  await p.waitForTimeout(800)
  await p.evaluate(() => dispatchEvent(new Event('hibiq-demo')))
  await p.waitForFunction(() => window.__playback.getState().mode === 'demo')
  const warm = WARM[id] ?? 4500
  // land on TARGET when the wait is over: history styles play into it, the rest jump near it
  const settle = HISTORY.has(id) ? Math.max(warm, 9000) : 2200
  await p.waitForTimeout(Math.max(0, warm - settle))
  await p.evaluate(async (at) => {
    const { clock } = await import('/src/core/clock.ts')
    clock.sync(at * 1000, true, performance.now(), true)
  }, (AT[id] ?? TARGET) - settle / 1000)
  if (await p.evaluate(() => window.__playback.getState().track?.artist) !== SONG.artist) throw new Error(`${id}: the demo was not dressed`)
  await p.mouse.move(1279, 719)
  await p.waitForTimeout(settle)
  await p.screenshot({ path: `public/thumbs/${id}.png` })
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `public/thumbs/${id}.png`, '-vf', 'scale=960:540:flags=lanczos', '-c:v', 'libwebp', '-quality', '86', '-compression_level', '6', `public/thumbs/${id}.webp`])
  rmSync(`public/thumbs/${id}.png`)
  await ctx.close()
  console.log(id)
}
await b.close()
