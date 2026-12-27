// The startup film's frame times and the Q's pull in the real exe, at three window sizes.
//   node tests/rounds/r312-intro-q.mjs [out dir]
import { demo } from '../_demo.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'
const OUT = process.argv[2] ?? 'reference/3.12/rounds/intro-q'
mkdirSync(OUT, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const app = await launch('src-tauri/target/release/hibiq.exe', { env: { HIBIQ_TEST_HOOKS: '1' } })
const p = await app.page(isMain), errs = []
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.locator('.startup-intro').waitFor({ state: 'detached', timeout: 25000 }).catch(() => {})
await p.addInitScript(() => {
  const t = (window.__film = { n: [] })
  const f = (n) => { const on = document.querySelector('.startup-intro canvas[data-engine]'); if (on) { t.n.push(n); t.px = [on.width, on.height] } else if (t.n.length) { t.over = true; return } requestAnimationFrame(f) }
  requestAnimationFrame(f)
})
for (const [w, h] of [[1280, 800], [1920, 1040], [600, 900]]) {
  const d = await p.evaluate(() => devicePixelRatio)
  winSetRect(app.child.pid, 'HibiQ', 0, 0, w * d, h * d); await sleep(900)
  await p.evaluate(() => sessionStorage.clear()); await p.reload()
  await p.waitForFunction(() => window.__film?.over, null, { timeout: 25000 })
  const r = await p.evaluate(() => { const n = window.__film.n, d = n.slice(1).map((x, i) => x - n[i]), s = [...d].sort((a, b) => a - b); return { ms: Math.round(n.at(-1) - n[0]), fps: +(1000 / (d.reduce((a, b) => a + b) / d.length)).toFixed(1), p95: +s[Math.floor(s.length * .95)].toFixed(1), worst: +s.at(-1).toFixed(0), over34ms: d.filter((x) => x > 34).length, worstAt: Math.round(n[d.indexOf(s.at(-1))] - n[0]), drawn: window.__film.px, win: [innerWidth, innerHeight] } })
  console.log('    ', JSON.stringify(r))
  ok(r.p95 < 34 && r.ms < 9600, `${w}x${h}: the film runs smoothly`)
  await sleep(900); await demo(p).click(); await sleep(2500)
  await p.mouse.move(r.win[0] * .6, r.win[1] * .3); await sleep(500)
  const q = await p.locator('#qtab').boundingBox(), y = q.y + q.height / 2
  await p.mouse.move(100, y - 70, { steps: 6 })
  let held = false
  for (let i = 0; i < 15 && !held; i++) { held = await p.evaluate(() => document.documentElement.classList.contains('q-held')); await sleep(25) }
  if (held) await p.screenshot({ path: join(OUT, `${w}x${h}-held.png`) })
  await sleep(1300)
  ok(held && await p.locator('.qfan[data-open]').count() === 1, `${w}x${h}: the Q catches the pointer and opens`)
  await p.screenshot({ path: join(OUT, `${w}x${h}-open.png`) })
}
ok(!errs.length, `no errors ${[...new Set(errs)].slice(0, 3).join(' | ')}`)
await app.close()
process.exit(bad ? 1 : 0)
