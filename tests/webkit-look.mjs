// HibiQ in WebKit, the engine family of a Mac's web view: the edge glow fades without a step, the glass is frosted, the menu and
// Vespera draw. (No sound here: this WebKit build has no Web Audio; that needs a Mac.)   node tests/webkit-look.mjs [url] [outdir]
import { webkit } from 'playwright'
import { mkdirSync } from 'node:fs'
import { BASE } from './url.mjs'
import { demo } from './_demo.mjs'
import { silent } from './_silent.mjs'
const out = process.argv.slice(2).find((a) => !/^https?:/.test(a)) ?? 'reference/mac/webkit'; mkdirSync(out, { recursive: true })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
const b = await webkit.launch(), p = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.route(/__nowplaying/, (r) => r.abort())
await silent(p); await p.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }))
await p.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }); await demo(p).click(); await p.waitForTimeout(4000)
// the glow's own mask, read straight across from the left edge inwards
const step = await p.evaluate(async () => { const u = getComputedStyle(document.querySelector('.edge-light:not(.edge-bloom, .edge-core, .edge-depth)')).maskImage || getComputedStyle(document.querySelector('.edge-light')).webkitMaskImage, im = new Image(); im.src = u.slice(5, -2); await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, im.height >> 1, 300, 1).data; let m = 0; for (let x = 12; x < 299; x++) m = Math.max(m, Math.abs(d[x * 4 + 3] - d[(x + 1) * 4 + 3])); return m })
ok(step < 14, `the edge glow fades with no step in it (largest ${step} of 255 from one pixel to the next)`)
await p.mouse.move(640, 740); await p.waitForTimeout(500); ok(/blur/.test(await p.locator('.transport').evaluate((e) => { const s = getComputedStyle(e); return s.backdropFilter || s.webkitBackdropFilter || '' })), 'the player bar is frosted glass'); await p.screenshot({ path: `${out}/app.png` })
await p.keyboard.press('Escape'); await p.waitForTimeout(1500); await p.locator('.ks-strip').click(); await p.waitForTimeout(1900); ok(await p.locator('.ks[data-open]').count() === 1, 'the menu opens'); await p.screenshot({ path: `${out}/menu.png` })
await p.goto(`${BASE}/vespera/index.html?dbg&novm&low`, { waitUntil: 'domcontentloaded' }); const v = await p.waitForFunction(() => window.__scene && window.__cam, null, { timeout: 60000 }).then(() => true, () => false); await p.waitForTimeout(4000); ok(v, 'Vespera starts'); await p.screenshot({ path: `${out}/vespera.png` })
ok(!errs.length, `no page errors ${errs.slice(0, 3).join(' | ')}`); await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0)
