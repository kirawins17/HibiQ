// Inside Vespera a song change leaves you there: through the next song's loading, through a moment with no song at all, and with the same valley (not a new one).
//   BASE=http://127.0.0.1:5341 node tests/hush-song-315.mjs
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
const errs = []; let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => localStorage.setItem('vespera.gfx', 'low'))
await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1500)
await p.evaluate(() => window.__hibiqSetStyle('ipod')); await p.waitForSelector('.ipod-lcd'); await p.waitForTimeout(1200)
await p.locator('.ipod-menu').click()
await p.waitForFunction(() => document.querySelector('.world iframe')?.contentWindow.vespera?.look()?.title, null, { timeout: 60000 })
const f = p.frames().find((x) => /vespera/.test(x.url()))
await f.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 60000 })
await p.evaluate(async () => {
  const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /state\/playback\.ts/.test(n))
  window.__pb = (await import(url)).usePlayback
  window.__was = window.__pb.getState()
  window.__game = document.querySelector('.world iframe').contentWindow
  window.__game.__same = true
})
const same = () => p.evaluate(() => { const w = document.querySelector('.world iframe')?.contentWindow; return !!w && w.__same === true && document.querySelector('.app').classList.contains('in-world') })
const title = () => p.evaluate(() => document.querySelector('.world iframe')?.contentWindow.vespera?.look().title ?? null)
await p.evaluate(() => { const s = window.__was; window.__pb.getState().set({ track: { ...s.track, id: 'next', title: 'The Next Song' }, lyrics: { status: 'loading' } }) })
await p.waitForTimeout(1500)
ok(await p.locator('.ipod-lcd').count() === 0, 'while the next song loads the player itself is off the page (so this test means something)')
ok(await same(), 'the valley stays while the next song loads')
ok(await title() === 'The Next Song', 'and shows the new song')
await p.evaluate(() => window.__pb.getState().set({ lyrics: window.__was.lyrics })); await p.waitForTimeout(1200)
ok(await same(), 'and once its lyrics are in')
await p.evaluate(() => window.__pb.getState().set({ track: null, lyrics: { status: 'idle' } })); await p.waitForTimeout(1500)
ok(await same(), 'and with no song for a moment')
await p.evaluate(() => window.__pb.getState().set({ track: window.__was.track, lyrics: { status: 'none' } })); await p.waitForTimeout(900)
ok(await same(), 'and with a song that has no lyrics')
await p.evaluate(() => window.__pb.getState().set({ lyrics: window.__was.lyrics })); await p.waitForTimeout(1000)
const at = await p.evaluate(() => document.querySelector('.world iframe')?.contentWindow.vespera.look())
await p.keyboard.down('w'); await p.waitForTimeout(1500); await p.keyboard.up('w')
const to = await p.evaluate(() => document.querySelector('.world iframe')?.contentWindow.vespera.look())
ok(at && to && Math.hypot(to.x - at.x, to.z - at.z) > 1, 'the keys are still the game\'s')
await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(1600)
ok(await p.locator('.world').count() === 0, 'Esc still leaves')
await p.locator('.ipod-menu').click({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(1500)
await p.evaluate(() => window.__hibiqSetStyle('karaoke')); await p.waitForTimeout(2500)
ok(await p.locator('.world').count() === 0, 'another style closes it')
ok(!errs.length, `no page errors ${errs.slice(0, 2)}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
