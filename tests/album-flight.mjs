// The album cover leaves from the player's own cover and goes back into it, whichever player is on.
//   node tests/album-flight.mjs      (URL=http://127.0.0.1:5341)
import { launch, open, play, album } from './album-lib.mjs'
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await launch()
for (const player of ['bar', 'circle', 'retro']) { // one at a time: a dropped frame hides the start of the flight
  const p = await open(b, [1280, 800], { player })
  await play(p, 'square'); await p.waitForTimeout(1500)
  // once there and back first: the very first opening drops frames in the dev build (tests/lag.mjs times it in the app)
  await album(p); await p.locator('.av-cover').click(); await p.waitForTimeout(2200)
  /** how far the big cover's middle is from the player's, frame by frame, while it can be seen */
  const watch = () => p.evaluate(() => new Promise((res) => {
    const out = [], t0 = performance.now(), mid = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }
    const f = () => {
      const c = document.querySelector('.av-cover'), d = document.querySelector('.dock-art, .rd-art, .cp-press')
      if (c && d && +getComputedStyle(c).opacity > 0.02) { const [x, y] = mid(c), [u, v] = mid(d); out.push(Math.hypot(x - u, y - v)) }
      performance.now() - t0 < 1900 ? requestAnimationFrame(f) : res(out)
    }
    f()
  }))
  let w = watch(); await p.keyboard.press('v'); const go = await w
  ok(go[0] < 30, `${player}: the cover leaves from the player (${go[0]?.toFixed(0)} px away)`)
  await album(p, 900)
  w = watch(); await p.locator('.av-cover').click(); const back = await w
  ok(back.at(-1) < 60 && back[0] > 200, `${player}: and goes back into it (${back[0]?.toFixed(0)} to ${back.at(-1)?.toFixed(0)} px away)`)
  ok(!p.errs.length, `${player}: no errors ${p.errs.slice(0, 2).join(' | ')}`)
  await p.context().close()
}
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
