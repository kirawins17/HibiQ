// The loader between two styles: the Q goes to the middle, never two styles at once, the right one ends up on, quick picks end on the last.
//   node tests/style-loader.mjs [url] [chromium|msedge|webkit] [picture folder]
import { demo } from './_demo.mjs'
import * as pw from 'playwright'
import { mkdirSync } from 'node:fs'
const [url = 'http://127.0.0.1:5341', engine = 'msedge', pics] = process.argv.slice(2); if (pics) mkdirSync(pics, { recursive: true })
const b = engine === 'webkit' ? await pw.webkit.launch() : await pw.chromium.launch({ channel: engine === 'msedge' ? 'msedge' : undefined, args: ['--mute-audio', ...(engine === 'msedge' ? ['--use-angle=d3d11'] : [])] })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
for (const [mode, extra] of [['full', {}], ['reduced', { reducedMotion: 'on' }]]) {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 860 } })).newPage(), errs = []
  p.on('pageerror', (e) => (engine === 'webkit' && /AudioContext/.test(e)) || errs.push(String(e).slice(0, 200)))
  await p.route(/__nowplaying/, (r) => r.abort())
  await p.addInitScript((x) => { localStorage.setItem('hibiq.welcomed', '1'); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { startupIntro: false, lowPower: 'off', reducedMotion: 'off', ...x }, version: 6 })) }, extra)
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 }); await demo(p).click(); await p.waitForTimeout(3500)
  const go = (id) => p.evaluate((s) => window.__hibiqSetStyle(s), id), done = () => p.waitForFunction(() => !document.querySelector('.sl'), null, { timeout: 30000 })
  await go('karaoke'); await p.waitForTimeout(2500); await done()
  for (const id of ['neon', 'vinyl', 'aurora', 'karaoke']) {
    const w = p.evaluate((id) => new Promise((r) => { const t0 = performance.now(), s = { most: 0, seen: false, mid: 1e9, dark: 0 }; const f = () => { const l = document.querySelector('.sl'), q = document.querySelector('.sl-q img'); s.most = Math.max(s.most, document.querySelectorAll('.style-wrap').length); if (l) { s.seen = true; s.dark = Math.max(s.dark, +getComputedStyle(l, '::before').opacity); if (q) { const o = q.getBoundingClientRect(); s.mid = Math.min(s.mid, Math.hypot(o.x + o.width / 2 - innerWidth / 2, o.y + o.height / 2 - innerHeight / 2)) } } const T = performance.now() - t0; if (s.seen && !l && T > 300) r({ ...s, ms: Math.round(T) }); else if (T > 25000) r({ ...s, ms: -1 }); else requestAnimationFrame(f) }; requestAnimationFrame(f); window.__hibiqSetStyle(id) }), id)
    if (pics && mode === 'full') for (const [k, ms] of [['a', 230], ['b', 420], ['c', 900]]) { await p.waitForTimeout(k === 'a' ? ms : ms / 2); await p.screenshot({ path: `${pics}/${id}-${k}.png` }) }
    const s = await w; ok(s.ms > 0 && s.most === 1 && s.mid < 3 && s.dark > .9 && await p.evaluate(() => document.querySelector('.style-wrap')?.dataset.id) === id, `${mode} ${id}: ${JSON.stringify(s)}`) }
  for (const id of ['koi', 'depth', 'paint', 'ladder']) { await go(id); await p.waitForTimeout(140) } await p.waitForTimeout(500); await done()
  ok(await p.evaluate(() => [...document.querySelectorAll('.style-wrap')].map((e) => e.dataset.id).join()) === 'ladder', `${mode}: quick picks end on the last one`)
  await go('neon'); await p.waitForTimeout(150); await go('ladder'); await p.waitForTimeout(1500); { const o = await p.evaluate(() => [document.querySelector('.style-wrap')?.dataset.id, !!document.querySelector('.sl'), document.documentElement.hasAttribute('data-qload')].join()); ok(o === 'ladder,false,false', `${mode}: changing your mind goes back, and the Q is home (${o})`) }
  ok(await p.evaluate(() => { const t = document.createElement('div'); t.className = 'yt-win'; document.body.append(t); const z = +getComputedStyle(t).zIndex; t.remove(); return z > 90 }), `${mode}: the YouTube player lies above the loader`)
  ok(!errs.length, `${mode}: no errors ${errs.join(' | ')}`); await p.context().close()
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
