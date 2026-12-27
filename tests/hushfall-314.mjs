// Vespera 3.14: the graphics question, the working iPod, the corner menu, double Esc, and two people of one group walking together.
//   node tests/vespera-314.mjs   (dev server on 5341)
import { demo } from './_demo.mjs'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const out = 'reference/3.14/vespera', BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] })
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } })
let bad = 0; const errs = []
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const start = async () => {
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/ERR_FAILED|404/.test(m.text()) && errs.push(m.text()))
  p.on('framenavigated', (x) => console.log('   nav', x.url().slice(0, 80)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript(() => { window.__imp = (f) => import(performance.getEntriesByType('resource').map((r) => r.name).find((n) => new URL(n).pathname === f) ?? f); performance.setResourceTimingBufferSize(4000); window.__hibiqRoomNet = { latency: [20, 60], loss: 0.01 } })
  await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1500)
  await p.evaluate(() => window.__hibiqSetStyle('ipod')); await p.waitForSelector('.ipod-lcd'); await p.waitForTimeout(1200)
  return p
}
const enter = async (p) => { await p.mouse.move(640, 300); await p.waitForTimeout(500); await p.locator('.ipod-menu').click(); const el = await p.waitForSelector('.world iframe', { timeout: 20000 }); const f = await el.contentFrame(); await f.waitForFunction(() => window.vespera?.look, null, { timeout: 60000 }); return f }
const ready = (f) => f.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 90000 })
const look = (f) => f.evaluate(() => window.vespera.look())
const key = async (p, k, n = 1) => { for (let i = 0; i < n; i++) { await p.keyboard.press(k); await p.waitForTimeout(120) } }
const wheel = async (p, n) => { for (let i = 0; i < Math.abs(n); i++) { await p.mouse.wheel(0, Math.sign(n) * 100); await p.waitForTimeout(90) } }

const a = await start(); let f = await enter(a)
// ---- the question
await f.waitForSelector('#ask:not([hidden])'); await a.waitForTimeout(6000)
ok(await f.locator('#start:not(.off)').count() === 1, 'it waits for Low or Medium'); await a.screenshot({ path: `${out}/1-ask.png` })
await f.locator('#g-med').click(); await ready(f); await a.waitForTimeout(2500)
ok((await look(f)).gfx === 'medium' && await a.evaluate(() => localStorage.getItem('vespera.gfx')) === 'medium', 'Medium is used and remembered')
await a.screenshot({ path: `${out}/2-valley.png` })
// ---- the iPod
await a.evaluate(async () => { const m = await window.__imp('/src/ui/search/player.ts'); m.usePlayer.setState({ queue: Array.from({ length: 12 }, (_, i) => ({ qid: 'q' + i, videoId: 'none' + i, title: ['Glasshouse Hours', 'Paper Lanterns', 'Low Tide', 'A Very Long Song Name That Cannot Fit On One Line'][i % 4] + ' ' + (i + 1), artist: 'Test artist', rawTitle: '', channel: '', thumb: '', durationMs: 200000 })), index: 2 }); const pb = await window.__imp('/src/state/playback.ts'); window.__mode = pb.usePlayback.getState().mode; pb.usePlayback.setState({ mode: 'mix' }) })
await a.evaluate(async () => { const m = await window.__imp('/src/ui/search/player.ts'); m.usePlayer.setState({ index: 3 }); m.usePlayer.setState({ index: 2 }) })
await a.mouse.move(400, 300)
let l = await look(f); ok(l.screen === 'lyrics', 'it opens on the lyrics')
await key(a, 'r'); await a.waitForTimeout(700); l = await look(f); ok(l.up, 'R holds it up'); await a.screenshot({ path: `${out}/3-up-lyrics.png` })
await wheel(a, 3); l = await look(f); ok(l.browse >= 0, `the wheel scrolls the lyrics (${l.browse})`); await a.waitForTimeout(200); await a.screenshot({ path: `${out}/4-up-words.png` })
await key(a, 'Backspace'); l = await look(f); ok(l.screen === 'menu', 'MENU goes back'); await a.waitForTimeout(200); await a.screenshot({ path: `${out}/5-up-menu.png` })
await wheel(a, 5); await key(a, 'Enter'); l = await look(f); ok(l.screen === 'songs' && l.sel.songs === 2, 'Songs opens on the song playing'); await wheel(a, 2); await a.waitForTimeout(200); l = await look(f); ok(l.sel.songs === 4, 'one notch, one song'); await a.screenshot({ path: `${out}/6-up-songs.png` })
// the face of the wheel under the mouse: find it from where the game says each part is
const part = (name) => f.evaluate((n) => window.__podPoint(n), name)
let c = await part('menu'); await a.mouse.click(c.x, c.y); await a.waitForTimeout(150); ok((await look(f)).screen === 'menu', 'a click on MENU works')
const w0 = (await look(f)).sel.menu; const r = await part('ring'); await a.mouse.move(r.x + r.r, r.y); await a.mouse.down(); for (let k = 1; k <= 12; k++) { const g = -k * 0.14; await a.mouse.move(r.x + r.r * Math.cos(g), r.y + r.r * Math.sin(g)); await a.waitForTimeout(16) } await a.mouse.up()
const w1 = (await look(f)).sel.menu; ok(w1 < w0, `turning the wheel with the mouse scrolls (${w0} to ${w1})`)
await wheel(a, -5); c = await part('center'); await a.mouse.click(c.x, c.y); await a.waitForTimeout(400); l = await look(f); ok(l.screen === 'now', 'the centre button selects'); await a.screenshot({ path: `${out}/7-up-now.png` })
await wheel(a, 3); l = await look(f); ok(l.scrub != null, 'the wheel moves through the song'); const to = l.scrub
await a.evaluate(async () => { const pb = await window.__imp('/src/state/playback.ts'); pb.usePlayback.setState({ mode: window.__mode }) })
await key(a, 'Enter'); await a.waitForTimeout(250); const pos = await a.evaluate(async () => (await window.__imp('/src/core/clock.ts')).clock.position() / 1000); ok(Math.abs(pos - to) < 1.5, `and the centre goes there (${to.toFixed(0)} s, song at ${pos.toFixed(0)} s)`)
await a.evaluate(async () => { const m = await window.__imp('/src/ui/search/player.ts'); m.usePlayer.setState({ queue: [], index: -1 }) }); await key(a, 'Backspace'); await wheel(a, 5); await key(a, 'Enter'); await a.waitForTimeout(250); await a.screenshot({ path: `${out}/8-up-empty.png` })
await key(a, 'g'); await a.waitForTimeout(900); l = await look(f); ok(l.pocket && !l.up, 'G puts it away'); await a.screenshot({ path: `${out}/9-away.png` }); await key(a, 'g'); await a.waitForTimeout(900); ok(!(await look(f)).pocket, 'and G brings it back')
// ---- the corner menu
await key(a, 'Tab'); await a.waitForTimeout(300); const box = await f.locator('#menu').boundingBox(); ok(box.x < 40 && box.y > 730, 'the menu sits bottom left'); ok(await f.evaluate(() => document.querySelector('#sheet').contains(document.activeElement)), 'Tab opens it with the keys on its first button'); await a.screenshot({ path: `${out}/10-menu.png` })
await f.locator('#gfx').click(); ok((await look(f)).gfx === 'low', 'graphics change in the menu'); await f.locator('#gfx').click(); ok((await look(f)).gfx === 'medium', 'and back')
await key(a, 'Escape'); ok(await f.locator('#sheet').isHidden() && await a.locator('.world').count() === 1, 'Esc closes the menu, not the valley'); await a.waitForTimeout(1800)
// ---- double Esc
await key(a, 'Escape'); ok(await a.locator('.world').count() === 1 && await f.locator('#esc.on').count() === 1, 'one Esc stays and says so'); await a.screenshot({ path: `${out}/11-esc.png` })
await a.waitForTimeout(1900); await key(a, 'Escape'); ok(await a.locator('.world').count() === 1, 'a late second Esc does not leave'); await key(a, 'Escape'); await a.waitForTimeout(1800); ok(await a.locator('.world').count() === 0, 'two quick ones leave')

// ---- a group
ok(await a.locator('.group-icon').count() === 0, 'no group icon alone')
const code = await a.evaluate(async () => (await window.__imp('/src/core/room.ts')).createRoom('Ava', { hamster: 'blank', backdrop: 'sunny' })); await a.waitForTimeout(400)
ok(await a.locator('.group-icon').count() === 0, 'nor in a group of one')
const z = await start(); await z.evaluate(async (code) => { const av = await window.__imp('/src/core/avatars.ts'); await (await window.__imp('/src/core/room.ts')).joinRoom(code, 'Noor', { hamster: av.HAMSTERS[3].id, backdrop: 'night' }) }, code); await z.waitForTimeout(1500)
ok(await z.locator('.group-icon').count() === 1, 'with two, the icon shows')
await z.mouse.move(640, 300); await z.locator('.gi-btn').hover(); await z.waitForTimeout(300); ok(await z.locator('.gi-people li').count() === 2, 'hover shows both'); await z.screenshot({ path: `${out}/12-group-hibiq.png` })
await a.bringToFront(); f = await enter(a); await ready(f); ok(await f.locator('#ask').isHidden(), 'it does not ask again')
await z.bringToFront(); const g = await enter(z); await ready(g); await z.waitForTimeout(3000)
await a.bringToFront(); await a.waitForTimeout(1500)
let pa = (await look(f)).people, pz = (await look(g)).people; console.log(pa, pz)
ok(pa.length === 1 && pa[0].name === 'Noor' && pz.length === 1 && pz[0].name === 'Ava', 'each sees the other, by name')
await z.locator('.gi-btn').hover().catch(() => {}); await z.waitForTimeout(300); await z.screenshot({ path: `${out}/13-group-vespera.png` })
// Noor walks; Ava watches the steps
await z.bringToFront(); await g.evaluate(() => { window.focus() })
const hold = (fr, code, on) => fr.evaluate(([c, o]) => dispatchEvent(new KeyboardEvent(o ? 'keydown' : 'keyup', { code: c, bubbles: true })), [code, on])
await f.evaluate(() => { const t0 = performance.now(), s = (window.__seen = []); const step = () => { const p = window.vespera.look().people[0]; if (p && s.at(-1)?.[0] !== p.t - t0) s.push([p.t - t0, p.x, p.z]); if (performance.now() - t0 < 5000) requestAnimationFrame(step) }; step() })
await hold(g, 'KeyW', true); await z.waitForTimeout(3500); await hold(g, 'KeyW', false); await z.waitForTimeout(2000); await hold(g, 'KeyS', true); await z.waitForTimeout(2300); await hold(g, 'KeyS', false); await z.waitForTimeout(900)
const path = await f.evaluate(() => window.__seen), steps = path.slice(1).map((q, i) => [Math.hypot(q[1] - path[i][1], q[2] - path[i][2]), q[0] - path[i][0]])
const total = steps.reduce((n, s) => n + s[0], 0), moving = steps.filter((s) => s[0] > 0.002), jump = Math.max(...path.map((q, i) => { const e = path.slice(i).find((x) => x[0] - q[0] >= 100); return e ? Math.hypot(e[1] - q[1], e[2] - q[2]) / (e[0] - q[0]) * 1000 : 0 })) /* m/s over 100 ms */, stalls = (() => { const i0 = steps.findIndex((s) => s[0] > 0.002), i1 = steps.findIndex((_, i) => steps.slice(0, i).reduce((n, s) => n + s[0], 0) > total * 0.95) /* not the slowing down at the end */; return steps.slice(i0, i1).filter((s) => s[0] < 0.0005).length / Math.max(1, i1 - i0) })()
console.log({ frames: path.length, total: +total.toFixed(1), moving: moving.length, fastest: +jump.toFixed(1), stalls: +stalls.toFixed(3) })
ok(total > 8, 'Ava sees Noor walk'); ok(jump < 10 && stalls < 0.05, 'and Noor moves smoothly, with no jumps or stops')
const end = await look(g), seen = (await look(f)).people[0]; ok(Math.hypot(end.x - seen.x, end.z - seen.z) < 0.4, 'and ends where Noor really stands')
await a.bringToFront(); await f.evaluate(() => window.__face?.()); await a.waitForTimeout(1500); await a.screenshot({ path: `${out}/14-friend.png` })
console.log('fps', (await look(f)).fps.toFixed(0))
await z.bringToFront(); await key(z, 'Escape', 2); await z.waitForTimeout(2500); ok((await look(f)).people.length === 0, 'when Noor leaves, the forest person goes')
ok(!errs.length, `no page errors ${errs.slice(0, 4).join(' | ')}`)
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
