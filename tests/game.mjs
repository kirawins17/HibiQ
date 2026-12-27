// Ridgeline: the ad-break flow, then 10 runs of the game itself.
// Checks: prompt during an ad, Space opens it, gas drives, a head hit and an upside-down car end the
// run, one key restarts, the terrain differs every run, water slows the car and burns fuel faster,
// bridges sag under the car, coins and fuel cans are laid out, 60 fps, and when the ad ends the
// window tucks into the menu with the run kept, resumable from the menu's Game section.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
const errs = []
p.on('pageerror', (e) => errs.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)))
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
await p.addInitScript(() => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'karaoke' }, version: 5 })) } })
await p.goto('http://127.0.0.1:5173')
await demo(p).click()
await p.waitForTimeout(1500)
const setAd = (on) => p.evaluate((on) => window.__playback.getState().set({ ad: on }), on)
const g = () => p.evaluate(() => { const G = window.__game; return { x: G.x, y: G.y, a: G.a, state: G.state, reason: G.reason, fuel: G.fuel, dist: G.distance, running: G.running, seed: G.seed, vx: G.vx } })

await setAd(true)
await p.waitForTimeout(700)
ok(await p.locator('.game-prompt').isVisible(), 'ad break prompt appears')
await p.keyboard.press('Space')
await p.waitForTimeout(900)
ok(await p.locator('.game-canvas').isVisible(), 'Space opens Ridgeline')
const c = await p.evaluate(() => { const c = document.querySelector('.game-canvas'); return { w: c.width, cw: c.clientWidth, dpr: devicePixelRatio } })
ok(c.w === Math.round(c.cw * Math.min(2, c.dpr)), `drawn at screen resolution (${c.w} px for ${c.cw} css px)`)

// ---- 10 runs
const runs = []
for (let r = 0; r < 10; r++) {
  await p.keyboard.press('r')
  await p.waitForTimeout(250)
  const s0 = await g()
  const sig = await p.evaluate(() => { const T = window.__game.track; T.extend(400); return T.kinds.slice(0, 6).join(',') + '|' + [100, 200, 300].map((x) => (T.heightAt(x) ?? -99).toFixed(2)).join(',') })
  await p.keyboard.down('ArrowRight')
  await p.waitForTimeout(2200)
  await p.keyboard.up('ArrowRight')
  await p.waitForTimeout(300)
  const s1 = await g()
  runs.push({ seed: s0.seed, sig, start: s0.state, moved: s1.x - s0.x, state: s1.state })
  if (r === 2) await p.screenshot({ path: 'reference/game-run.png' })
}
ok(runs.every((r) => r.start === 'ready'), 'R restarts into a fresh ready run every time')
ok(runs.filter((r) => r.moved > 8).length >= 8, `gas drives the car forward (${runs.map((r) => r.moved.toFixed(0)).join(', ')} m in 2.2 s)`)
ok(new Set(runs.map((r) => r.sig)).size === 10, 'the terrain is different in all 10 runs')
const kinds = await p.evaluate(() => { const T = window.__game.track; T.extend(3000); const k = {}; T.kinds.forEach((x) => (k[x] = (k[x] ?? 0) + 1)); return { k, water: T.water.length, bridges: T.bridges.length, rocks: T.rocks.length, gaps: T.gaps.length, coins: T.coins.length, fuel: T.fuel.length } })
console.log('3 km of track:', JSON.stringify(kinds))
ok(['hills', 'rocks', 'pothole', 'ramp', 'bridge', 'water'].every((k) => kinds.k[k] > 0), 'hills, rock fields, potholes, ramps over gaps, bridges and water all appear')
ok(kinds.coins > 150 && kinds.fuel >= 12, `${kinds.coins} coins and ${kinds.fuel} fuel cans over 3 km`)

// ---- head hit: drop the car on its roof
await p.keyboard.press('r')
await p.waitForTimeout(200)
await p.keyboard.down('ArrowRight'); await p.waitForTimeout(150); await p.keyboard.up('ArrowRight')
await p.evaluate(() => { const G = window.__game; G.place(G.x, (G.track.heightAt(G.x) ?? 0) + 1.8, Math.PI) })
await p.waitForTimeout(1500)
const s = await g()
ok(s.state === 'crash' && (s.reason === 'head' || s.reason === 'flip'), `landing on the roof ends the run (${s.state}: ${s.reason})`)
await p.screenshot({ path: 'reference/game-crash.png' })
ok(Number(await p.evaluate(() => localStorage.getItem('hibiq.ridge.best'))) > 0, 'best distance saved')
await p.keyboard.press('Space')
await p.waitForTimeout(200)
ok((await g()).state === 'ready', 'Space starts a new run straight away')
await p.keyboard.down('ArrowRight'); await p.waitForTimeout(150); await p.keyboard.up('ArrowRight')
await p.evaluate(() => { const G = window.__game; G.place(G.x, (G.track.heightAt(G.x) ?? 0) + 1.8, Math.PI) })
await p.waitForTimeout(1500)
await p.locator('.game-canvas').click()
await p.waitForTimeout(200)
ok((await g()).state === 'ready', 'a click on the game restarts a finished run')

// ---- water: same throttle, faster fuel burn, slower car
const burn = async (where) => {
  await p.keyboard.press('r')
  await p.waitForTimeout(150)
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(100)
  const pos = await p.evaluate((where) => {
    const G = window.__game, T = G.track
    T.extend(4000)
    const w = T.water[0]
    const x = where === 'water' ? (w.x0 + w.x1) / 2 - 1 : 30
    G.place(x, (T.heightAt(x) ?? 0) + 0.9, 0)
    G.fuel = 100
    return x
  }, where)
  await p.waitForTimeout(1000)
  const r = await p.evaluate(() => ({ fuel: window.__game.fuel, wet: window.__game.inWater, x: window.__game.x }))
  await p.keyboard.up('ArrowRight')
  return { used: 100 - r.fuel, wet: r.wet, moved: r.x - pos }
}
const dry = await burn('dry')
const wet = await burn('water')
await p.screenshot({ path: 'reference/game-water.png' })
ok(wet.used > dry.used * 2.2, `water burns fuel faster (${wet.used.toFixed(1)} vs ${dry.used.toFixed(1)} per second of gas)`)
ok(wet.moved < dry.moved, `water slows the car (${wet.moved.toFixed(1)} m vs ${dry.moved.toFixed(1)} m)`)

// ---- bridge: park on the middle, the planks sag
await p.keyboard.press('r')
await p.waitForTimeout(150)
await p.keyboard.down('ArrowRight'); await p.waitForTimeout(100); await p.keyboard.up('ArrowRight')
const sag = await p.evaluate(async () => {
  const G = window.__game, T = G.track
  T.extend(4000)
  const br = T.bridges[0]
  const x = (br.x0 + br.x1) / 2
  G.place(x, br.y + 1.1, 0)
  await new Promise((r) => setTimeout(r, 1500))
  const planks = G.bridgeBodies[0].planks
  const mid = planks[Math.floor(planks.length / 2)].getPosition().y
  return { rest: br.y, mid, carY: G.y, state: G.state }
})
await p.screenshot({ path: 'reference/game-bridge.png' })
ok(sag.mid < sag.rest - 0.08 && sag.carY > sag.rest - 1 && sag.state !== 'crash', `the bridge sags under the car and holds it (middle plank ${(sag.rest - sag.mid).toFixed(2)} m down)`)

// ---- frame rate while driving
await p.keyboard.press('r')
await p.keyboard.down('ArrowRight')
const fps = await p.evaluate(() => new Promise((r) => { const ts = []; const s = performance.now(); const f = (t) => { ts.push(t); t - s < 3000 ? requestAnimationFrame(f) : r(Math.round((ts.length - 1) * 1000 / (ts.at(-1) - ts[0]))) }; requestAnimationFrame(f) }))
await p.keyboard.up('ArrowRight')
ok(fps >= 55, `${fps} fps while driving`)

// ---- the ad ends: the window tucks into the menu, the run pauses, the menu resumes it
await setAd(false)
await p.waitForTimeout(1300)
ok((await p.locator('.game-canvas').count()) === 0, 'ad over: the game tucks into the menu')
const paused = await g()
ok(!paused.running, 'and is paused')
await p.waitForTimeout(600)
ok(Math.abs((await g()).x - paused.x) < 0.01, 'nothing moves while paused')
await p.mouse.move(600, 400)
await p.waitForTimeout(300)
await p.keyboard.press('p')
await p.waitForTimeout(900)
await p.getByRole('tab', { name: 'App' }).click()
await p.waitForTimeout(300)
const facts = (await p.locator('.mn-game .panel-facts').textContent()).replace(/\s/g, '')
ok(/Best\d+m/.test(facts) && /Thisrun\d+m/.test(facts), 'Game section shows best and this run: ' + facts)
await p.getByRole('button', { name: /Resume/ }).click()
await p.waitForTimeout(1000)
const back = await g()
ok(back.running && back.seed === paused.seed && back.x >= paused.x - 0.5, 'Resume continues the same run')
await p.keyboard.press('Escape')
await p.waitForTimeout(900)
ok(errs.length === 0, 'no console errors ' + errs.slice(0, 2).join(' | '))
await b.close()
process.exit(fails ? 1 : 0)
