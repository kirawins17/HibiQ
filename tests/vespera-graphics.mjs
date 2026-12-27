// Vespera's three settings: each starts without a shader error, Low holds 60, the menu goes round, the first question offers all three,
// and nobody sits inside their seat.   node tests/vespera-graphics.mjs [chromium|webkit]   (dev server on 5341, or BASE)
import * as pw from 'playwright'
const engine = process.argv[2] ?? 'chromium', BASE = process.env.BASE ?? 'http://127.0.0.1:5341', web = engine === 'webkit'
const b = await pw[engine].launch(web ? {} : { channel: 'msedge', args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const open = async (gfx, q = '') => { const p = await (await b.newContext({ viewport: { width: web ? 480 : 1600, height: web ? 270 : 900 } })).newPage(), errs = []
  await p.route(/__nowplaying/, (r) => r.abort()); p.on('pageerror', (e) => (web && /AudioContext/.test(e.message)) || errs.push(e.message.slice(0, 200))); p.on('console', (m) => { if (/Shader Error|GL_INVALID|ERROR: 0:/.test(m.text())) errs.push(m.text().slice(0, 300)) })
  if (gfx) await p.addInitScript((g) => { if (!localStorage.getItem('vespera.gfx')) localStorage.setItem('vespera.gfx', g) }, gfx)
  const t0 = Date.now(); await p.goto(`${BASE}/vespera/index.html${q}`, { waitUntil: 'domcontentloaded', timeout: 120000 }); return { p, errs, t0 } }
const door = (p) => p.waitForFunction(() => document.querySelector('#start').classList.contains('off'), null, { timeout: 150000 })
for (const g of ['low', 'medium', 'high']) {
  const { p, errs, t0 } = await open(g, '?dbg'); await door(p); const took = ((Date.now() - t0) / 1000).toFixed(1); await p.waitForTimeout(5000)
  const d = await p.evaluate(() => window.__dbg())
  ok(d.tier === g && !errs.length, `${g}: ready in ${took} s, no shader errors ${errs.slice(0, 2).join(' | ')}`)
  if (!web && g === 'low') { const s = await p.evaluate(() => new Promise((r) => { const t = []; let l = performance.now(); const f = (n) => { t.push(n - l); l = n; t.length < 400 ? requestAnimationFrame(f) : r(t.slice(10)) }; requestAnimationFrame(f) })); const slow = s.filter((x) => x > 18).length; ok(slow / s.length < .02, `low: ${(1000 / (s.reduce((a, c) => a + c) / s.length)).toFixed(0)} frames a second, ${slow} of ${s.length} slower than 60`) }
  if (g === 'low') { ok(d.tris < 4e6, `low: ${(d.tris / 1e6).toFixed(1)} million triangles`)
    for (const next of ['medium', 'high', 'low']) { await p.evaluate(() => document.querySelector('#gfx').click()); await p.waitForFunction((n) => window.__dbg().tier === n && document.querySelector('#toast').textContent.toLowerCase().startsWith(n), next, { timeout: 120000 }).catch(() => {}); ok(await p.evaluate(() => window.__dbg().tier) === next && await p.evaluate(() => localStorage.getItem('vespera.gfx')) === next, `the menu goes on to ${next}`) }
    ok(!errs.length, `changing it breaks no shader ${errs.slice(0, 2).join(' | ')}`) }
  if (g === 'medium') { const r = await p.evaluate(() => { const out = []; window.__seats.forEach((s, i) => { window.__go(s.x + .1, s.z + .1); window.__sitAt(i); const y = s.y + .45, g = window.__ground(s.x, s.z); out.push([i, +(y - g).toFixed(2)]) }); return out }); await p.waitForTimeout(400)
    ok(r.every(([, h]) => h > -.06 && h < 2.2), `every one of ${r.length} seats is on or above its ground ${JSON.stringify(r.filter(([, h]) => h <= -.06 || h >= 2.2))}`) }
  await p.context().close()
}
{ const { p } = await open(null); await p.waitForFunction(() => !document.querySelector('#ask').hidden, null, { timeout: 90000 }); ok((await p.locator('#ask button b').allTextContents()).join() === 'Low,Medium,High', 'the first question offers Low, Medium and High'); await p.locator('#g-high').click(); await door(p); ok(await p.evaluate(() => window.__dbg?.().tier) === 'high', 'and High is what you get'); await p.context().close() }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
