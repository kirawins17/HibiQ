// Vespera's cave, with snow falling: pictures from outside the mouth to the grotto, and a check of every cave lantern
// (clear of the rock, not in the water) and of falling snow inside.   node tests/cave-shots.mjs [outdir]   (dev server on 5341)
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
const BASE = process.env.BASE ?? 'http://127.0.0.1:5341'
const out = process.argv[2] ?? 'reference/3.17/cave'
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage()
await p.route(/__nowplaying/, (r) => r.abort())
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /Shader|WebGL/.test(m.text())) errs.push(m.text().slice(0, 160)) })
await p.goto(`${BASE}/vespera/index.html?dbg&novm&snow&night=0`, { waitUntil: 'domcontentloaded', timeout: 120000 })
await p.waitForFunction(() => window.__go && window.__cave, null, { timeout: 120000 })
await p.waitForTimeout(9000)
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', m) }
// [name, x, z, look-at x, look-at z, pitch]; the camera follows a step behind the player
const at = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z))
const spots = [['outside', -100, -88, -120, -80, .05], ['mouth', -114, -80, -135, -80, 0], ['camp', -128, -79, -142, -82, -.05],
  ['pass1', -142, -76, -149, -63, 0], ['bridge', -151, -68, -154, -54, 0], ['grotto', -158, -48, -166, -36, -.05], ['look-out', -140, -80, -116, -80, 0], ['mouth-in', -124, -79, -110, -81, -.15], ['threshold', -114, -80, -130, -80, .12]].map(([n, x, z, tx, tz, pt]) => [n, x, z, at(x, z, tx, tz), pt])
for (const [n, x, z, y, pt] of spots) {
  await p.evaluate(([x, z, y, pt]) => window.__go(x, z, y, pt), [x, z, y, pt]); await p.waitForTimeout(2500)
  const eye = await p.evaluate(([x, z]) => window.__cam.position.y - window.__ground(x, z), [x, z])
  ok(eye > 1 && eye < 2, `${n}: the picture is taken from eye height (${eye.toFixed(2)} m)`)
  await p.screenshot({ path: `${out}/${n}.png` })
  if (!['outside', 'mouth', 'look-out', 'mouth-in', 'threshold'].includes(n)) {
    // render this exact frame twice, snow layers on and off, and count the pixels the snow adds
    const flakes = await p.evaluate(() => { const r = window.__r, sc = window.__scene, cam = window.__cam, S = window.__snow, c = document.createElement('canvas'), W = 480, H = 270; c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true })
      const grab = (on) => { S.forEach((L) => { L.pts.visible = on; L.pts.material.opacity = on ? L.op : 0 }); r.render(sc, cam); x.drawImage(r.domElement, 0, 0, W, H); return x.getImageData(0, 0, W, H).data }
      const on = grab(true), off = grab(false); let n = 0; for (let i = 0; i < on.length; i += 4) if (on[i] + on[i + 1] + on[i + 2] - off[i] - off[i + 1] - off[i + 2] > 60) n++; return n })
    ok(flakes < 15, `${n}: no snow falling inside the cave (${flakes} pixels of flakes)`)
  }
}
// every mote or flake adrift in the camp: which point layers draw there, to catch a "snow inside" that is not the snow
await p.evaluate(([x, z, y]) => window.__go(x, z, y, -.05), [-128, -79, at(-128, -79, -142, -82)]); await p.waitForTimeout(2500)
const layers = await p.evaluate(() => { const r = window.__r, sc = window.__scene, cam = window.__cam, c = document.createElement('canvas'), W = 960, H = 540; c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true })
  const grab = () => { r.render(sc, cam); x.drawImage(r.domElement, 0, 0, W, H); return x.getImageData(0, 0, W, H).data }
  const base = grab(), res = []; sc.traverse((o) => { if (!o.isPoints || !o.visible) return; o.visible = false; const d = grab(); o.visible = true; let n = 0, cr = 0, cb = 0; for (let i = 0; i < d.length; i += 4) { const e = base[i] + base[i + 1] + base[i + 2] - d[i] - d[i + 1] - d[i + 2]; if (e > 40) { n++; cr += base[i]; cb += base[i + 2] } } if (n) res.push({ n, red: Math.round(cr / n), blue: Math.round(cb / n), count: o.geometry.attributes.position.count, col: o.material.color?.getHexString() ?? o.material.type }) }); return res })
console.log('point layers seen in the camp:', JSON.stringify(layers))
const L = await p.evaluate(() => { const { CAVE2, caveSDF, floorY, waterAt } = window.__cave; return CAVE2.lamps.slice(1).map(([x, z, , deck]) => { const f = deck ?? floorY(x, z); return { x, z, clear: +(-caveSDF(x, f + 1.2, z)).toFixed(2), wet: deck == null && waterAt(x, z) != null && waterAt(x, z) > f } }) })
L.forEach((l, i) => ok(l.clear > .5 && !l.wet, `cave lantern ${i + 1} at ${l.x},${l.z}: ${l.clear} m from the rock${l.wet ? ', IN WATER' : ''}`))
// nothing solid drawn through a lantern: rays across it at three heights meet no bridge, footing, boulder or formation
const jam = await p.evaluate(() => { const T = window.__T, { CAVE2, floorY } = window.__cave, rc = new T.Raycaster(); rc.camera = window.__cam; rc.far = .7
  const things = []; window.__scene.traverse((o) => { if (o.isMesh && o.visible && !o.material.transparent && !(o.geometry.attributes.aCi && !o.isInstancedMesh)) things.push(o) })
  return CAVE2.lamps.slice(1).map(([x, z, , deck]) => { const f = deck ?? floorY(x, z); let hit = null; for (const y of [.25, .5, .75]) for (let k = 0; k < 8 && !hit; k++) { const a = k * .785, d = new T.Vector3(Math.cos(a), 0, Math.sin(a)); rc.set(new T.Vector3(x - d.x * .35, f + y, z - d.z * .35), d); const h = rc.intersectObjects(things, false).find((h) => { if (h.object.isInstancedMesh && h.object.count === CAVE2.lamps.length - 1) return false; return true }); if (h) hit = h.object.geometry.type + ' ' + h.object.geometry.attributes.position.count } return hit }) })
jam.forEach((h, i) => ok(!h, `cave lantern ${i + 1}: nothing stands in it${h ? ' but ' + h : ''}`))
// lantern posts outside: standing on open ground, not sunk into a slope or the mountain
const posts = await p.evaluate(() => { const g = window.__height; return (window.__cave.LAMPS || []).map((l) => { let bend = 0, hi = -1e9, lo = 1e9; for (let k = 0; k < 4; k++) { const dx = Math.cos(k * .785) * .7, dz = Math.sin(k * .785) * .7, a = g(l.x + dx, l.z + dz), b = g(l.x - dx, l.z - dz); bend = Math.max(bend, Math.abs((a + b) / 2 - l.y)); hi = Math.max(hi, a, b); lo = Math.min(lo, a, b) } return { ...l, sunk: +bend.toFixed(2), slope: +((hi - lo) / 1.4).toFixed(2) } }) })
ok(posts.length >= 14, `${posts.length} outdoor lantern posts recorded`)
// a post on a bank (the ground bends under it) looks sunk into the hill; an even climb is fine up to 1 in 1
posts.forEach((l) => ok(l.sunk < .25 && l.slope < 1, `${l.src} post at ${l.x.toFixed(1)},${l.z.toFixed(1)}: ground bends ${l.sunk} m under it, gradient ${l.slope}`))
const dry = await p.evaluate(() => [[-117.6, -91.2], [-110, -91], [-95, -92.8], [-80, -90.5]].map(([x, z]) => +(window.__height(x, z) - window.__height(x, z + 4)).toFixed(2)))
ok(dry.every((d) => d > -.4), `no stream bed left outside the mouth (${dry})`)
// icicles at the mouth (they show when it snows) hang under real rock, never in the open sky past the cliff
const ice = await p.evaluate(() => { const h = window.__height, T = window.__T, m = new T.Matrix4(), v = new T.Vector3(); let n = 0, off = 0; window.__scene.traverse((o) => { if (o.isInstancedMesh && o.material.color && o.material.color.getHex() === 0xd6ecff) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); v.setFromMatrixPosition(m); n++; if (h(v.x, v.z) < v.y + .5) off++ } }); return { n, off } })
const lamp = await p.evaluate(() => { const A = globalThis.__ARCH; return A && { top: +A.top.toFixed(2), x: +A.x.toFixed(2), ground: +window.__height(A.x, -80).toFixed(2) } })
ok(lamp && lamp.ground > lamp.top, `the lantern under the arch hangs from rock (chain top ${lamp?.top}, mountain ${lamp?.ground} at x ${lamp?.x})`)
ok(ice.n > 0 && ice.off === 0, `${ice.n} icicles at the mouth, ${ice.off} hanging in the open`)
ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '))
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
