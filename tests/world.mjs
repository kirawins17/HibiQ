// The valley inside the Click Wheel: opens from the player, shows HibiQ's song and lines, answers its keys, and leaves nothing behind.
//   BASE=http://127.0.0.1:5341 node tests/world.mjs <out>
import { demo } from './_demo.mjs'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const out = process.argv[2] ?? 'reference/3.13/world', BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
const errs = []; let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/ERR_FAILED/.test(m.text()) && errs.push(m.text()))
await p.route(/__nowplaying/, (r) => r.abort())
await p.addInitScript(() => { const k = 'glow-lyrics'; void k; localStorage.setItem('vespera.place', 'null'); localStorage.setItem('vespera.gfx', 'medium') })
await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1500)
await p.evaluate(() => window.__hibiqSetStyle('ipod')); await p.waitForSelector('.ipod-lcd'); await p.waitForTimeout(1500)
await p.mouse.move(640, 300); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/1-player.png` })
await p.locator('.ipod-menu').click(); await p.waitForTimeout(330); await p.screenshot({ path: `${out}/2-zoom.png` })
const look = () => p.evaluate(() => document.querySelector('.world iframe')?.contentWindow.vespera?.look() ?? null)
const t0 = Date.now(); let l
while (Date.now() - t0 < 60000) { l = await look(); if (l?.line) break; await p.waitForTimeout(250) }
const f = p.frames().find((x) => /vespera/.test(x.url()))
await f.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 60000 }); await p.waitForTimeout(2500)
l = await look(); const want = await p.evaluate(() => document.querySelector('.ipod-lcd').getAttribute('aria-label'))
console.log(l, want)
ok(l.title === 'Glasshouse Hours', 'it plays the song HibiQ plays')
let same = false
for (let i = 0; i < 12 && !same; i++) { same = await p.evaluate(() => { const g = document.querySelector('.world iframe').contentWindow.vespera.look().line; return !!g && document.querySelector('.ipod-lcd').getAttribute('aria-label').endsWith(g) }); await p.waitForTimeout(60) }
ok(same, 'the floating line is the one being sung')
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.qdial, #qtab')).visibility) === 'hidden', 'the rest of HibiQ is out of the way')
await p.screenshot({ path: `${out}/3-valley.png` })
await p.keyboard.down('w'); await p.waitForTimeout(3000); await p.keyboard.up('w')
const m = await look(); ok(Math.hypot(m.x - l.x, m.z - l.z) > 3, 'W walks')
await p.screenshot({ path: `${out}/4-walk.png` })
await p.keyboard.press('p'); await p.waitForTimeout(500); ok(!(await look()).playing, 'P pauses the song')
const still = (await p.evaluate(() => document.querySelector('audio')?.paused)); void still
await p.keyboard.press('p'); await p.waitForTimeout(500); ok((await look()).playing, 'and P plays it again')
await p.waitForTimeout(5000); const n = await look(); ok(n.line && n.line !== l.line && n.fallen > 0, `lines go on and the old ones fall (${n.fallen}), ${n.fps.toFixed(0)} fps`)
await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/5-back.png` }); await p.waitForTimeout(1200)
ok(await p.locator('.world').count() === 0 && p.frames().every((x) => !/vespera/.test(x.url())), 'Esc comes back and the valley is gone from memory')
ok(await p.evaluate(() => !document.querySelector('.app').classList.contains('in-world')), 'HibiQ is back')
await p.getByRole('button', { name: /Walk into Vespera, the valley/ }).click(); await p.waitForTimeout(2500)
await p.evaluate(() => window.__hibiqSetStyle('karaoke')); const t1 = Date.now(); await p.waitForFunction(() => !document.querySelector('.world'), null, { timeout: 20000 }).catch(() => {}); console.log('closed after', Date.now() - t1, 'ms')
ok(await p.locator('.world').count() === 0, 'another style closes it')
ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`)
await b.close(); process.exit(bad ? 1 : 0)
