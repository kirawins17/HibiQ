// Car edit: checks that every video in the Edits pool really plays in YouTube's embedded player
// (not removed, not private, embedding allowed, starts playing muted). Several players at a time on
// one page. Prints the ones that fail; exits 1 if any.
//   BASE=http://127.0.0.1:5173 node tests/caredit-embed.mjs [id ...]
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { BASE } from './url.mjs'
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
// a bare page on the dev origin (no app, so no hot reloads): just the player API
await p.route(BASE + '/embed-check', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' }))
await p.goto(BASE + '/embed-check')
const ids = process.argv.slice(2).length ? process.argv.slice(2) : [...readFileSync('src/styles/caredit/editsPool.ts', 'utf8').matchAll(/^ {2}E\('[^']*', '([^']+)'/gm)].map((m) => m[1])
const res = await p.evaluate(async (ids) => {
  await new Promise((ok) => { window.onYouTubeIframeAPIReady = ok; document.head.append(Object.assign(document.createElement('script'), { src: 'https://www.youtube.com/iframe_api' })) })
  const host = document.body.appendChild(document.createElement('div'))
  host.style.cssText = 'position:fixed;left:0;top:0;width:640px;height:360px;opacity:.01;pointer-events:none;z-index:-1'
  const one = (id) => new Promise((done) => {
    const el = host.appendChild(document.createElement('div'))
    let pl
    const end = (r) => { clearTimeout(t); try { pl.destroy() } catch {} done({ id, ...r }) }
    const t = setTimeout(() => end({ ok: false, why: 'never started (20 s)' }), 20000)
    pl = new YT.Player(el, { videoId: id, host: 'https://www.youtube-nocookie.com', width: 320, height: 180, playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1 },
      events: { onReady: (e) => { e.target.mute(); e.target.playVideo() }, onStateChange: (e) => e.data === 1 && end({ ok: true }), onError: (e) => end({ ok: false, why: 'error ' + e.data }) } })
  })
  const out = []
  let i = 0
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < ids.length) out.push(await one(ids[i++])) }))
  return out
}, ids)
const bad = res.filter((r) => !r.ok)
console.log(`${res.length - bad.length}/${res.length} play in the embedded player`)
for (const r of bad) console.log('FAIL', r.id, r.why)
await b.close()
process.exit(bad.length ? 1 : 0)
