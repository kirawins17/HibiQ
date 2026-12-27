// Is HibiQ smooth? Frame times in the real app on this PC's own graphics, normal against low power. Under a minute a mode.
//   node tests/lag.mjs <exe> [normal|low] [styles]      throwaway data, muted, never the installed app
import { demo } from './_demo.mjs'
import { launch, sleep } from './tauri-launch.mjs'
const [exe, mode = 'normal', styles = 'karaoke,ascii,aurora'] = process.argv.slice(2)
const app = await launch(exe, process.env.LAG_DATA ? { dataDir: process.env.LAG_DATA } : {}), w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
try {
  // counts as the window in use even when another one is in front: an unused window is held at 30 on purpose
  const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await w.evaluate((low) => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":7}'); s.state = { ...s.state, startupIntro: false, lowPower: low ? 'on' : 'auto' }; localStorage.setItem('hibiq.settings', JSON.stringify(s)) }, mode === 'low')
  await w.reload(); await w.locator('main.start').waitFor({ state: 'attached', timeout: 30000 }); await sleep(3500)
  const take = async (name) => {
    const r = await w.evaluate(() => new Promise((res) => { const d = []; let l = 0; const f = (t) => { if (l) d.push(t - l); l = t; d.reduce((a, b) => a + b, 0) < 3000 ? requestAnimationFrame(f) : res(d) }; requestAnimationFrame(f) }))
    const s = [...r].sort((a, b) => a - b), sum = r.reduce((a, b) => a + b, 0)
    console.log(`${mode.padEnd(7)}${name.padEnd(13)} ${(r.length * 1000 / sum).toFixed(0).padStart(4)} fps   95% within ${s[Math.floor(s.length * .95)].toFixed(1)} ms   worst ${s.at(-1).toFixed(0)} ms   over 50 ms: ${s.filter((x) => x > 50).length}`)
  }
  console.log(JSON.stringify(await w.evaluate(() => ({ size: [innerWidth, innerHeight, devicePixelRatio], lite: document.documentElement.hasAttribute('data-lite') }))))
  await take('start page')
  await demo(w).click(); await sleep(1500)
  for (const id of styles.split(',')) {
    await w.evaluate((s) => window.__hibiqSetStyle(s), id)
    await sleep(600); await w.waitForFunction(() => !document.querySelector('.sl[data-on]'), null, { timeout: 15000 }); await sleep(1500)
    await take(id)
  }
  for (const n of ['album opens', 'opens again']) { // from the press: a hitch here is a stutter in the flight
    const seen = take(n); await w.keyboard.press('v'); await seen; if (n === 'album opens') { await w.keyboard.press('v'); await sleep(2200) }
  }
  await take('album')
} finally { await app.close() }
process.exit(0)
