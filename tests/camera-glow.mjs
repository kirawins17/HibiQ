// Camera-aware glow with simulated hardware (a notched 14" MacBook Pro, a Windows laptop, an external
// monitor, two monitors at once) plus the manual nudge. Crops the top edge of each into one image.
import { demo } from './_demo.mjs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { BASE } from './url.mjs'
const b = await chromium.launch({ args: ['--mute-audio'] })
let fails = 0
const ok = (c, m) => { if (!c) fails++; console.log(c ? 'PASS' : 'FAIL', m) }
const base = { id: 1, platform: 'darwin', scaleFactor: 2, displays: 1, cornerRadius: 10 }
const CASES = [
  ['MacBook Pro 14 (notch)', { w: 1512, h: 982 }, { ...base, internal: true, bounds: { x: 0, y: 0, width: 1512, height: 982 }, window: { x: 0, y: 0, width: 1512, height: 982 }, notch: { x: 660, width: 192, height: 32 }, camera: 'notch' }, {}, 'notch'],
  ['MacBook Air 15 (notch)', { w: 1710, h: 1112 }, { ...base, internal: true, bounds: { x: 0, y: 0, width: 1710, height: 1112 }, window: { x: 0, y: 0, width: 1710, height: 1112 }, notch: { x: 757, width: 196, height: 33 }, camera: 'notch' }, {}, 'notch'],
  ['Windows laptop (bezel camera)', { w: 1536, h: 864 }, { ...base, platform: 'win32', cornerRadius: 0, scaleFactor: 1.25, internal: true, bounds: { x: 0, y: 0, width: 1536, height: 864 }, window: { x: 0, y: 0, width: 1536, height: 864 }, notch: null, camera: 'bezel' }, {}, 'halo'],
  ['Windows laptop, nudged right +120, size 1.4', { w: 1536, h: 864 }, { ...base, platform: 'win32', cornerRadius: 0, internal: true, bounds: { x: 0, y: 0, width: 1536, height: 864 }, window: { x: 0, y: 0, width: 1536, height: 864 }, notch: null, camera: 'bezel' }, { camOffset: 120, camSize: 1.4 }, 'halo'],
  ['External 1440p monitor (auto)', { w: 1600, h: 900 }, { ...base, platform: 'win32', cornerRadius: 0, scaleFactor: 1, internal: false, bounds: { x: 1536, y: 0, width: 2560, height: 1440 }, window: { x: 0, y: 0, width: 2560, height: 1440 }, notch: null, camera: 'none', displays: 2 }, {}, 'none'],
  ['External monitor, camera glow On, left', { w: 1600, h: 900 }, { ...base, platform: 'win32', cornerRadius: 0, scaleFactor: 1, internal: false, bounds: { x: 1536, y: 0, width: 2560, height: 1440 }, window: { x: 0, y: 0, width: 2560, height: 1440 }, notch: null, camera: 'none', displays: 2 }, { camera: 'on', camPos: 'left' }, 'halo'],
  ['No detection (browser), manual notch drawn', { w: 1600, h: 900 }, null, { notch: true }, 'notch'],
]
const strips = []
for (const [name, vp, hw, border, want] of CASES) {
  const p = await b.newPage({ viewport: { width: vp.w, height: vp.h } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.addInitScript((border) => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'aurora', overrides: { aurora: { border: { animation: 'beat', ...border } } } }, version: 5 })) }, border)
  await p.goto(BASE)
  await demo(p).click()
  await p.waitForTimeout(1200)
  await p.evaluate((hw) => window.__hibiqDisplay?.(hw), hw)
  await p.mouse.move(vp.w - 2, vp.h / 2)
  await p.waitForTimeout(900)
  const kind = await p.evaluate(() => document.querySelector('.edge-cam')?.getAttribute('data-cam') ?? 'none')
  ok(kind === want, `${name}: ${kind}`)
  if (!errs.length === false) ok(false, errs.join(' | '))
  strips.push({ name, buf: await sharp(await p.screenshot({ clip: { x: 0, y: 0, width: vp.w, height: 140 } })).resize(800, 110, { fit: 'fill' }).png().toBuffer() })
  await p.close()
}
// two monitors at once: each window reads its own display
{
  const ctx = await b.newContext({ viewport: { width: 1200, height: 700 } })
  await ctx.addInitScript(() => { localStorage.clear(); localStorage.setItem('hibiq.settings', JSON.stringify({ state: { style: 'aurora' }, version: 5 })) })
  const [a, c] = [await ctx.newPage(), await ctx.newPage()]
  for (const p of [a, c]) { await p.goto(BASE); await demo(p).click(); await p.waitForTimeout(1000) }
  await a.evaluate(() => window.__hibiqDisplay({ id: 1, platform: 'darwin', scaleFactor: 2, displays: 2, cornerRadius: 10, internal: true, bounds: { x: 0, y: 0, width: 1200, height: 700 }, window: { x: 0, y: 0, width: 1200, height: 700 }, notch: { x: 504, width: 192, height: 32 }, camera: 'notch' }))
  await c.evaluate(() => window.__hibiqDisplay({ id: 2, platform: 'darwin', scaleFactor: 1, displays: 2, cornerRadius: 0, internal: false, bounds: { x: 1200, y: 0, width: 1920, height: 1080 }, window: { x: 0, y: 0, width: 1200, height: 700 }, notch: null, camera: 'none' }))
  await a.waitForTimeout(500)
  const ka = await a.evaluate(() => document.querySelector('.edge-cam')?.getAttribute('data-cam') ?? 'none')
  const kc = await c.evaluate(() => document.querySelector('.edge-cam')?.getAttribute('data-cam') ?? 'none')
  ok(ka === 'notch' && kc === 'none', `two monitors: built-in gets the notch glow (${ka}), the external gets edge only (${kc})`)
  await ctx.close()
}
// one image of all the top edges, labelled
const rows = await Promise.all(strips.map(async (s) => sharp({ create: { width: 800, height: 134, channels: 3, background: '#000' } }).composite([
  { input: s.buf, top: 24, left: 0 },
  { input: Buffer.from(`<svg width="800" height="24"><text x="8" y="17" font-family="Segoe UI, sans-serif" font-size="14" fill="#ffd27a">${s.name}</text></svg>`), top: 0, left: 0 },
]).png().toBuffer()))
await sharp({ create: { width: 800, height: 134 * rows.length, channels: 3, background: '#000' } }).composite(rows.map((input, i) => ({ input, top: i * 134, left: 0 }))).png().toFile('reference/camera-glow.png')
await b.close()
console.log(fails ? `${fails} FAILED` : 'ALL PASS')
process.exit(fails ? 1 : 0)
