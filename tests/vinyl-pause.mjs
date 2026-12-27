// Vinyl room: lifting the record off the platter pauses the music, putting it back resumes it.
// Desktop mode is faked with a stub window.hibiq so the real player is never touched; demo mode
// checks the local clock path. PORT=5182 node tests/vinyl-pause.mjs
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const URL = `http://127.0.0.1:${process.env.PORT ?? 5173}`
const b = await chromium.launch({ args: ['--mute-audio'] })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const errs = []

async function open(stub) {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, recordVideo: stub ? undefined : { dir: 'reference/clips/s9-vinyl', size: { width: 1280, height: 720 } } })
  const p = await ctx.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => errs.push(String(e)))
  // the now-playing bridge can pause every other player on the PC: keep it out of reach
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((stub) => {
    localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'vinyl' }, version: 5 }))
    if (stub) {
      window.__cmds = []
      window.hibiq = { shell: true, command: async (c) => { window.__cmds.push(c.cmd); return true }, onNowPlaying: () => () => {}, onShell: () => () => {}, publishStyles() {}, toggleMini() {}, expand() {} }
    }
  }, stub)
  await p.goto(URL)
  await demo(p).click()
  await p.waitForTimeout(2000)
  return { p, ctx }
}
async function drag(p, to) {
  const r = await p.locator('.vt-rwrap').boundingBox()
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2
  await p.mouse.move(cx, cy)
  await p.mouse.down()
  await p.mouse.move(to.x, to.y, { steps: 18 })
  await p.waitForTimeout(150)
  await p.mouse.up()
}
const state = async (p) => { try { return await p.locator('.vinyl-top').evaluate((e) => e.dataset.rec, null, { timeout: 4000 }) } catch { await p.screenshot({ path: 'reference/s9-vinyl-gone.png' }); return 'GONE ' + (await p.evaluate(() => JSON.stringify(window.__playback.getState().mode) + document.body.innerText.slice(0, 80))) } }

// 1. desktop mode: system media session commands
{
  const { p, ctx } = await open(true)
  await p.evaluate(() => window.__playback.getState().set({ mode: 'desktop', media: { appName: 'Test', controls: { play: true, pause: true }, shuffle: null, repeat: null, volume: null, muted: null, durationMs: 1000 } }))
  await p.waitForTimeout(300)
  const home = await p.locator('.vt-platter').boundingBox()
  await drag(p, { x: home.x + home.width + 330, y: home.y + 40 })
  await p.waitForTimeout(3000)
  ok((await state(p)) === 'rest', 'record rests on the table')
  ok(JSON.stringify(await p.evaluate(() => window.__cmds)) === '["pause"]', 'lifting sent exactly one pause: ' + JSON.stringify(await p.evaluate(() => window.__cmds)))
  await p.screenshot({ path: 'reference/s9-vinyl-lifted.png' })
  await drag(p, { x: home.x + home.width / 2, y: home.y + home.height / 2 })
  await p.waitForTimeout(3000)
  { const st = await state(p); ok(st === 'home', 'record is back on the platter: ' + st) }
  ok(JSON.stringify(await p.evaluate(() => window.__cmds)) === '["pause","play"]', 'putting back sent play: ' + JSON.stringify(await p.evaluate(() => window.__cmds)))
  // a tap without moving does nothing
  const r = await p.locator('.vt-rwrap').boundingBox()
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2)
  ok((await p.evaluate(() => window.__cmds.length)) === 2, 'a tap sends nothing')
  // no pause control: nothing sent
  await p.evaluate(() => window.__playback.getState().set({ media: { appName: 'Test', controls: {}, shuffle: null, repeat: null, volume: null, muted: null, durationMs: 1000 } }))
  await drag(p, { x: home.x + home.width + 330, y: home.y + 40 })
  await p.waitForTimeout(1200)
  ok((await p.evaluate(() => window.__cmds.length)) === 2, 'no commands when the player offers no pause control')
  await ctx.close()
}
// 2. demo mode: the local clock pauses and resumes (recorded)
{
  const { p, ctx } = await open(false)
  const playing = () => p.evaluate(() => window.__playback.getState().playing)
  const home = await p.locator('.vt-platter').boundingBox()
  ok(await playing(), 'demo is playing')
  await drag(p, { x: home.x + home.width + 330, y: home.y + 60 })
  await p.waitForTimeout(2500)
  ok(!(await playing()), 'lifting paused the demo')
  await p.screenshot({ path: 'reference/s9-vinyl-away.png' })
  await drag(p, { x: home.x + home.width / 2, y: home.y + home.height / 2 })
  await p.waitForTimeout(2500)
  ok(await playing(), 'putting it back resumed the demo')
  await p.screenshot({ path: 'reference/s9-vinyl-home.png' })
  // fps
  const fps = () => p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3) }; requestAnimationFrame(f) }))
  console.log('fps normal', await fps())
  const cdp = await ctx.newCDPSession(p)
  await p.setViewportSize({ width: 1366, height: 768 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  console.log('fps low (4x, 1366x768)', await fps())
  await ctx.close()
}
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors')
await b.close()
process.exit(fails ? 1 : 0)
