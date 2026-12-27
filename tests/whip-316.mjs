// 3.16: Whiplash's topography on every colour set, and the ad break notice in the middle.
import { demo } from './_demo.mjs'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const OUT = 'reference/3.16/small'; mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio'] })
const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.route(/__nowplaying/, (r) => r.abort())
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5341}`); await demo(p).click(); await p.waitForTimeout(2000)
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); console.log(c ? 'ok  ' : 'FAIL', m) }
await p.evaluate(() => window.__settings.getState().setStyle('ladder')); await p.waitForTimeout(2500)
const ids = await p.evaluate(async () => (await import('/src/styles/whiplash-layout.ts')).WHIPLASH_SETS.map((s) => s.id))
for (const id of ['album', ...ids]) {
  await p.evaluate((id) => localStorage.setItem('hibiq.whiplash.colours', id), id)
  await p.evaluate(() => window.__settings.getState().setStyle('karaoke')); await p.waitForTimeout(400)
  await p.evaluate(() => window.__settings.getState().setStyle('ladder')); await p.waitForTimeout(1600)
  const n = await p.locator('.wl-topo path').count()
  ok(n === 1, `${id}: topography drawn`)
  await p.screenshot({ path: `${OUT}/whip-${id}.jpg`, quality: 60 })
}
// the ad break notice (the app's own copy of the store: the module URL it was loaded with)
const PB = `const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/state/playback.ts')); return (await import(u)).usePlayback`
await p.evaluate(`(async () => { ${PB} })().then((s) => s.setState({ ad: true }))`); await p.waitForTimeout(900)
const r = await p.locator('.game-prompt').boundingBox()
ok(r && Math.abs(r.x + r.width / 2 - 640) < 4 && r.y + r.height / 2 > 420 && r.y + r.height / 2 < 520, `ad notice centred, a little low ${JSON.stringify(r)}`)
await p.screenshot({ path: `${OUT}/ad.png` })
await p.waitForTimeout(6000)
ok(await p.locator('.game-prompt').isVisible(), 'ad notice still there after 6 s')
await p.evaluate(`(async () => { ${PB} })().then((s) => s.setState({ ad: false }))`); await p.waitForTimeout(800)
ok(!(await p.locator('.game-prompt').count()), 'ad notice goes when the ad ends')
ok(!errs.length, `no page errors ${errs.join(' | ')}`)
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS')
await b.close()
