// Car edit: finds videos in the pool with black bars burned into the picture (letterbox or pillarbox),
// six at a time in a grid of embedded players. A dark scene can read as a bar, so it prints the suspects
// and writes a contact sheet to reference/caredit/bars-<n>.png for a look.
//   BASE=http://127.0.0.1:5173 node tests/caredit-bars.mjs [id ...]
import { chromium } from '@playwright/test'
import { readFileSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { BASE } from './url.mjs'
mkdirSync('reference/caredit/bars', { recursive: true })
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1920, height: 720 } })
await p.route(BASE + '/embed-check', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;background:#f0f">' }))
await p.goto(BASE + '/embed-check')
const ids = process.argv.slice(2).length ? process.argv.slice(2) : [...readFileSync('src/styles/caredit/editsPool.ts', 'utf8').matchAll(/^ {2}E\('[^']*', '([^']+)'/gm)].map((m) => m[1])
await p.evaluate(() => new Promise((ok) => { window.onYouTubeIframeAPIReady = ok; document.head.append(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' })) }))
const sus = []
for (let i = 0; i < ids.length; i += 6) {
  const batch = ids.slice(i, i + 6)
  const states = await p.evaluate(async (batch) => {
    document.body.innerHTML = ''
    return Promise.all(batch.map((id, k) => new Promise((done) => {
      const el = document.body.appendChild(document.createElement('div'))
      el.style.cssText = `position:absolute;left:${(k % 3) * 640}px;top:${Math.floor(k / 3) * 360}px;width:640px;height:360px`
      const t = setTimeout(() => done('timeout'), 25000)
      new YT.Player(el, { videoId: id, host: 'https://www.youtube-nocookie.com', width: 640, height: 360, playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, modestbranding: 1, start: 8 },
        events: { onReady: (e) => { e.target.mute(); e.target.playVideo() }, onStateChange: (e) => e.data === 1 && (clearTimeout(t), done('ok')), onError: (e) => (clearTimeout(t), done('error ' + e.data)) } })
    })))
  }, batch)
  await p.waitForTimeout(6000) // past the title card
  const f = `reference/caredit/bars/${i}.png`
  await p.screenshot({ path: f })
  batch.forEach((id, k) => {
    if (states[k] !== 'ok') return console.log('NOPLAY', id, states[k])
    const x = (k % 3) * 640, y = Math.floor(k / 3) * 360
    const out = spawnSync('ffmpeg', ['-v', 'info', '-i', f, '-filter_complex', `[0]split=4[a][b][c][d];[a]crop=24:200:${x + 4}:${y + 80},signalstats,metadata=print:key=lavfi.signalstats.YMAX[x];[b]crop=24:200:${x + 612}:${y + 80},signalstats,metadata=print:key=lavfi.signalstats.YMAX[y];[c]crop=300:14:${x + 170}:${y + 4},signalstats,metadata=print:key=lavfi.signalstats.YMAX[z];[d]crop=300:14:${x + 170}:${y + 342},signalstats,metadata=print:key=lavfi.signalstats.YMAX[w]`, '-map', '[x]', '-f', 'null', '-', '-map', '[y]', '-f', 'null', '-', '-map', '[z]', '-f', 'null', '-', '-map', '[w]', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
    const m = [...out.matchAll(/YMAX=(\d+)/g)].map((q) => +q[1])
    if (m.length === 4 && ((m[0] < 30 && m[1] < 30) || (m[2] < 30 && m[3] < 30))) { sus.push(id); console.log('BARS?', id, m.join(','), `${f} cell ${k}`) }
  })
}
console.log(`${sus.length} suspects of ${ids.length}: ${sus.join(' ')}`)
await b.close()
