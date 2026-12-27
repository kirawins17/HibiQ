// Spiral and Depth: every letter drawn, after a cold start, after style switches, and in the app.
// Reads back what is lit: a line being sung must light the middle of the screen, with no lost-context warnings.
import { demo } from './_demo.mjs'
import { chromium, _electron as electron } from '@playwright/test'
import { spawnSync } from 'node:child_process'
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const URL_ = process.env.URL ?? 'http://127.0.0.1:5341'
const set = (st) => { const s = JSON.parse(localStorage.getItem('hibiq.settings') ?? '{"state":{},"version":5}'); s.state.style = st; localStorage.setItem('hibiq.settings', JSON.stringify(s)) }
const watch = (p) => { const e = []; p.on('pageerror', (x) => e.push(x.message.slice(0, 200))); p.on('console', (m) => /lost WebGL|Context Lost/i.test(m.text()) && e.push(m.text().slice(0, 160))); return e }
const lit = async (p, f) => { await p.screenshot({ path: f }); const o = spawnSync('ffmpeg', ['-v', 'info', '-i', f, '-vf', 'crop=iw*0.8:ih*0.6,signalstats,metadata=print:key=lavfi.signalstats.YMAX', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; return +(o.match(/YMAX=([\d.]+)/)?.[1] ?? 0) }
const check = async (p, name, e) => { const v = []; for (let i = 1; i <= 6; i++) { await p.waitForTimeout(2200); v.push(await lit(p, `reference/spiral-${name}-${i}.png`)) } ok(v.filter((x) => x > 200).length >= 4, `${name}: lyrics lit (${v.join(', ')})`); ok(!e.length, `${name}: no errors or lost contexts ${[...new Set(e)].join(' | ')}`) }
const play = async (p) => { if ((await p.evaluate(() => window.__hibiqProbe?.().mode)) === 'none') await demo(p).click() }
const IDS = { Aurora: 'aurora', 'Vinyl room': 'vinyl', Depth: 'classic-depth', 'Koi pond': 'koi', Particles: 'particles', Spiral: 'depth' }
const to = async (p, n) => { await p.evaluate((id) => window.__hibiqSetStyle(id), IDS[n]); await p.waitForTimeout(2500) }
const b = await chromium.launch({ channel: 'chromium', args: ['--mute-audio', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
{ const p = await b.newPage({ viewport: { width: 1600, height: 900 } }), e = watch(p)
  await p.addInitScript(() => { window.__ctx = new Set(); const o = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, a) { const c = o.call(this, t, a); if (c && /webgl/.test(t)) window.__ctx.add(c); return c } })
  // OLD=1 puts the old sweep back: the test must fail then
  if (process.env.OLD) await p.route(/core\/gpu\.ts/, async (r) => { const x = await r.fetch(); const t = await x.text(), n = t.replace('shown.has(gl)', 'true'); if (n === t) throw new Error('OLD did not apply'); await r.fulfill({ response: x, body: n }) })
  await p.goto(URL_); await p.evaluate(set, 'depth'); await p.reload(); await p.waitForTimeout(2000); await play(p); await check(p, 'cold', e)
  for (const n of ['Aurora', 'Vinyl room', 'Depth', 'Koi pond', 'Particles', 'Spiral', 'Vinyl room', 'Spiral']) await to(p, n)
  await check(p, 'switched', e)
  const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 3000 ? requestAnimationFrame(f) : r(Math.round(n / 3)) }; requestAnimationFrame(f) }))
  ok(fps >= 55, `${fps} fps`); { await p.waitForTimeout(2000); const n = await p.evaluate(() => [...window.__ctx].filter((c) => !c.isContextLost()).length); ok(n <= 6, `${n} live WebGL contexts after 8 switches (browser limit 16)`) }; await to(p, 'Depth'); await check(p, 'classic', e); await p.close() }
await b.close()
const app = await electron.launch({ args: ['.', '--mute-audio', `--user-data-dir=${process.env.TEMP}/hibiq-test-profile`], env: { ...process.env, HIBIQ_DEV_URL: '' } })
const w = await app.firstWindow(), e = watch(w); await w.waitForTimeout(2000); await w.evaluate(set, 'depth'); await w.reload(); await w.waitForTimeout(2500); await play(w); await check(w, 'app', e); for (const n of ['Aurora', 'Vinyl room', 'Depth', 'Particles', 'Spiral']) await to(w, n); await check(w, 'app-switched', e); await app.close()
process.exit(fails ? 1 : 0)
