// Shots of the Ku Lo Sa scene at given seconds: node tests/kulosa-look.mjs 1920x1080 5,20,45
import { chromium } from 'playwright'
import { boot, play, COLLAB } from './kulosa-lib.mjs'
const [w, h] = (process.argv[2] ?? '1920x1080').split('x').map(Number)
const secs = (process.argv[3] ?? '5,20,45').split(',').map(Number)
const b = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const p = await b.newPage({ viewport: { width: w, height: h } })
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto('http://127.0.0.1:5364', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2500)
await boot(p)
for (const s of secs) {
  await play(p, COLLAB, s - 1.5); await p.waitForTimeout(1500)
  await p.evaluate((s) => { window.__k.clock.sync(s * 1000, false, performance.now(), true); window.__k.eggs.useEggStage.setState({ badge: null }) }, s)
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${process.env.LOOK_DIR ?? "tests/shots/kulosa"}/look-${w}x${h}-${s}.png` })
}
console.log(await p.evaluate(() => [document.querySelector('.kulosa')?.dataset.phase, document.querySelector('.kl-fallback')?.hidden]), errs.slice(0, 6))
await b.close()
