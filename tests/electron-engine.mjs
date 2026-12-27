// Drive's engine in the desktop app, with real mouse input: one click turns it on, the city stays,
// hovering drops the volume and cars, and neither a remount (a new song) nor HibiQ's own media session
// changes anything. Reads Windows media sessions; never controls a player.
import { demo } from './_demo.mjs'
import { _electron as electron } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
// what the bridge would follow, limited to HibiQ's own media session (the first status line it prints)
const bridge = (f) => new Promise((res) => {
  const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', f, '-App', 'glowlyrics'])
  let buf = ''
  c.stdout.on('data', (d) => { buf += d; const l = buf.split(String.fromCharCode(10)).find((x) => x.startsWith('{') && x.trim().endsWith('}')); if (l) { res(JSON.parse(l)); c.kill() } })
  setTimeout(() => { c.kill(); res(null) }, 12000)
})
const app = await electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'glow-test-profile-'))], env: { ...process.env, HIBIQ_DEV_URL: '', HIBIQ_BRIDGE_APP: process.env.LIVE ? '' : 'no-such-player' } })
const w = await app.firstWindow()
const errs = []
w.on('pageerror', (e) => errs.push(String(e)))
await w.waitForTimeout(3000)
if (!process.env.LIVE) await demo(w).click()
else { // follow the real player, read only
  await w.evaluate(() => localStorage.setItem('hibiq.lastSource', 'desktop')); await w.reload(); await w.waitForTimeout(6000)
}
const probe = () => w.evaluate(() => { const p = window.__hibiqProbe(); return `${p.mode} ${p.lyrics} playing:${p.playing}` })
console.log('source', await probe())
await w.evaluate(() => window.__hibiqSetStyle('drive'))
await w.waitForSelector('.drive', { timeout: 30000 })
await w.waitForTimeout(9000)
const city = () => w.locator('.dc-city b').innerText()
const eng = () => w.evaluate(() => ({ ...window.__driveEngine }))
const btn = w.locator('.dc-engine > button')
const over = async () => { await w.mouse.move(600, 400); await w.mouse.move(610, 410); await btn.hover(); await w.waitForTimeout(450) }
let c0 = await city()
ok(!(await w.locator('.dc-card').isVisible()), 'volume is hidden until hovered')
await over()
ok(await w.locator('.dc-card').isVisible(), 'hovering the engine button drops the volume below it')
const a = await btn.boundingBox(), d = await w.locator('.dc-card').boundingBox()
ok(d.y >= a.y + a.height && Math.abs(d.x - a.x) < 4, 'the panel sits underneath the button')
await w.screenshot({ path: 'reference/drive-engine.png' })
await btn.click()
await w.waitForTimeout(1500)
let e = await eng()
ok(e.running && e.gain > 0 && (await btn.innerText()).includes('Engine on'), `one click turns it on (gain ${e.gain.toFixed(3)})`)
await w.waitForTimeout(6000)
ok((await city()) === c0, `city stays ${c0}`)
// volume
const s = await w.locator('.dc-vol input').boundingBox()
await w.mouse.click(s.x + s.width - 3, s.y + s.height / 2); await w.waitForTimeout(500)
const loud = (await eng()).gain
await w.mouse.click(s.x + 3, s.y + s.height / 2); await w.waitForTimeout(500)
const quiet = (await eng()).gain
ok(loud > 0.2 && quiet < 0.01, `volume works (${quiet.toFixed(4)} to ${loud.toFixed(3)})`)
await w.mouse.click(s.x + s.width * 0.6, s.y + s.height / 2)
const starts = {}
let sameCity = true // a city with one clip moves on by itself when it ends, so check each click, not the whole run
for (const [n, id] of [['Lexus LFA', 'lfa'], ['Honda S2000', 's2k'], ['Skyline GT-R R34', 'r34'], ['Aventador SVJ', 'svj'], ['2JZ', '2jz'], ['BMW 330i', 'bmw'],
  ['Lexus LFA', 'lfa'], ['Honda S2000', 's2k'], ['Skyline GT-R R34', 'r34'], ['BMW 330i', 'bmw'], ['Lexus LFA', 'lfa'], ['Aventador SVJ', 'svj']]) {
  const before = await city(); await over(); await w.locator('.dc-car', { hasText: n }).click(); await w.waitForTimeout(1200)
  if ((await city()) !== before) sameCity = false
  e = await eng()
  ok(e.running && e.car === id && e.gain > 0, `${n} plays after one click (starts ${e.start.toFixed(2)} s into its recording)`)
  ;(starts[id] ??= []).push(e.start)
}
for (const [id, s] of Object.entries(starts)) if (s.length > 1) ok(new Set(s.map((v) => v.toFixed(2))).size > 1, `${id} starts at a new point each time it is picked (${s.map((v) => v.toFixed(2)).join(', ')})`)
await over(); await w.screenshot({ path: 'reference/drive-engine-six.png' })
ok(sameCity, 'city unchanged by switching cars')
c0 = await city()
await w.waitForTimeout(2500)
// the bridge while Glow itself counts as a player
const mine = await bridge('tools/smtc-bridge.ps1')
if (existsSync('reference/bridge-old.ps1')) console.log('bridge before the fix:', JSON.stringify(await bridge('reference/bridge-old.ps1')).slice(0, 200))
console.log('bridge now:', JSON.stringify(mine)?.slice(0, 160))
ok(mine?.ok && !mine.title && !mine.appId, 'the bridge ignores Glow itself')
// album view takes the style off screen and back, as a new song does
for (let i = 0; i < 3; i++) { await w.keyboard.press('v'); await w.waitForTimeout(1800); ok((await w.locator('.drive').count()) === 0, 'drive left the screen'); await w.keyboard.press('v'); await w.waitForSelector('.drive'); await w.waitForTimeout(3000)
  e = await eng(); ok((await city()) === c0 && e.running && e.car === 'svj', `back in ${await city()} with the engine on`) }
c0 = await city()
for (let i = 0; i < 5; i++) { const on = (await eng()).running; await over(); await btn.click(); await w.waitForTimeout(700); ok((await eng()).running === !on && (await city()) === c0, `click ${i + 1} toggles ${on ? 'off' : 'on'}`) }
console.log('source', await probe())
ok(!errs.length, 'no page errors ' + errs[0])
await app.close()
process.exit(fails ? 1 : 0)
