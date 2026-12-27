// The app must not be seen behind the film before the film lifts: looked at on every frame of a cold start.
//   URL=http://127.0.0.1:5341 node tests/intro-peek.mjs
import { chromium } from 'playwright'
const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
for (let i = 0; i < 3; i++) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => {
    localStorage.setItem('hibiq.force-intro', '1')
    window.__peek = []
    const look = () => {
      const c = document.querySelector('.startup-intro canvas')
      const film = c?.parentElement
      if (film) window.__peek.push([performance.now(), film.hasAttribute('data-lift'), getComputedStyle(document.getElementById('root')).visibility, getComputedStyle(film).backgroundColor])
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await p.goto(process.env.URL || 'http://127.0.0.1:5341')
  await p.waitForSelector('.startup-intro')
  await p.waitForTimeout(6500)
  const r = await p.evaluate(() => {
    const f = window.__peek, up = f.filter((x) => x[1])
    // before the lift the film's own ground is solid, so nothing behind it can show
    return { frames: f.length, shown: f.filter((x) => !x[1] && !/^rgb\(/.test(x[3])).length, hidden: f.filter((x) => x[2] === 'hidden').length, lift: up.length, after: document.getElementById('root').getAttribute('style') }
  })
  const ok = r.frames > 100 && r.shown === 0 && r.hidden > 100 && r.lift > 10 && !r.after
  if (!ok) bad++
  console.log(ok ? 'PASS' : 'FAIL', 'the app stays unseen until the film lifts, and is whole after it', JSON.stringify(r))
  await p.close()
}
await b.close(); process.exit(bad ? 1 : 0)
