// 3.11 test round 1: measures the things the rect audit in tests/tauri-layout-audit.mjs cannot see,
// because they are pictures and boxes rather than text or controls. Throwaway data folder, muted,
// the silent demo; never the installed HibiQ.
//   node tests/rounds/r311-1-measure.mjs [outDir]
// Prints one JSON line per measurement and writes measure.json and screenshots into outDir.
import { demo } from '../_demo.mjs'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'

const OUT = process.argv[2] ?? 'reference/3.11/rounds/round-1/measure'
mkdirSync(OUT, { recursive: true })
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const app = await launch('src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r311m-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const w = await app.page(isMain)
const errors = []
w.on('pageerror', (e) => errors.push(String(e?.message ?? e).slice(0, 160)))
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
const DPR = await w.evaluate(() => devicePixelRatio)
async function setSize(width, height) {
  let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
  for (let i = 0; i < 3; i++) {
    await sleep(700)
    const got = await w.evaluate(() => [innerWidth, innerHeight])
    if (got[0] === width && got[1] === height) return
    info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
  }
}
const rects = (sels) => w.evaluate((sels) => {
  const o = { vw: innerWidth, vh: innerHeight }
  for (const [k, s] of Object.entries(sels)) {
    const e = document.querySelector(s)
    if (!e) { o[k] = null; continue }
    const b = e.getBoundingClientRect()
    o[k] = [b.left, b.top, b.right, b.bottom].map((x) => Math.round(x))
  }
  return o
}, sels)
const ov = (a, b) => (a && b ? Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])) : 0)
const res = []
const put = (name, o) => { res.push({ name, ...o }); console.log(JSON.stringify({ name, ...o })) }
const wake = async (h) => { await w.mouse.move(8, h / 2); await w.mouse.move(14, h / 2 + 6) }
const shot = (f) => w.screenshot({ path: join(OUT, f) })

await demo(w).click({ timeout: 30000 })
await sleep(3000)
const SIZES = [[1280, 800], [1920, 1080], [900, 600], [600, 900]]
for (const [sw, sh] of SIZES) {
  const tag = `${sw}x${sh}`
  await setSize(sw, sh)
  await sleep(800)
  // styles whose top or side pictures may sit under the nav or past the window
  for (const [id, sels] of [
    ['vinyl', { deck: '.vt-deck', platter: '.vt-platter', arm: '.vt-arm' }],
    ['lock', { date: '.lock-date', time: '.lock-time' }],
    ['code', { ide: '.ide', name: '.ide-name', tabs: '.ide-tabs', status: '.ide-status' }],
    ['caredit', { chip: '.ce-chip', credit: '.ce-tag' }],
    ['classic-reel', { head: '.igc-poster', sheet: '.igc-sheet', input: '.igc-input' }],
    ['aurora', { credit: '.ap-credit' }],
    ['paint', { caption: '.wc-caption' }],
    ['punch', { word: '.punch-word', caption: '.punch-line, .punch-cap' }],
    ['depth', { root: '.style-wrap > *', canvas: '.style-wrap canvas' }],
    ['kinetic', { root: '.style-wrap > *' }],
    ['scrawl', { card: '.sc-card', box: '.sc-box' }],
  ]) {
    await w.evaluate((id) => window.__hibiqSetStyle(id), id)
    await sleep(3200)
    await wake(sh)
    await sleep(300)
    const r = await rects({ ...sels, nav: '.dock-nav', bar: '.transport', cap: '#hibiq-caption' })
    const o = { size: tag }
    for (const k of Object.keys(sels)) {
      const b = r[k]
      if (!b) { o[k] = null; continue }
      o[k] = { rect: b, underNavPx2: ov(b, r.nav), underBarPx2: ov(b, r.bar), underCaptionPx2: ov(b, r.cap), offLeft: Math.max(0, -b[0]), offRight: Math.max(0, b[2] - r.vw), offTop: Math.max(0, -b[1]) }
    }
    o.nav = r.nav; o.bar = r.bar
    put(`style ${id}`, o)
    await shot(`${id}-${tag}.png`)
  }
  // the album view: the cover against the nav
  await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
  await sleep(1500)
  await w.keyboard.press('v')
  await sleep(1800)
  await wake(sh)
  await sleep(300)
  const a = await rects({ cover: '.av-cover', title: '.av-title', meta: '.av-meta', nav: '.dock-nav', bar: '.transport' })
  put('album cover', { size: tag, ...a, coverUnderNavPx2: ov(a.cover, a.nav), metaUnderBarPx2: ov(a.meta, a.bar) })
  await shot(`album-${tag}.png`)
  await w.keyboard.press('v')
  await sleep(1500)
  // the keyboard list against the window buttons
  await w.keyboard.press('Shift+?')
  await sleep(700)
  const k = await rects({ dlg: '.dlg', cap: '#hibiq-caption' })
  put('keys dialog', { size: tag, ...k, dialogUnderCaptionPx2: ov(k.dlg, k.cap) })
  await shot(`keys-${tag}.png`)
  await w.keyboard.press('Escape')
  await sleep(600)
  // the command palette against the window bottom
  await wake(sh)
  await w.keyboard.press('Control+k')
  await sleep(700)
  const p = await rects({ cp: '.cp' })
  put('command palette', { size: tag, ...p, cutAtBottom: p.cp ? Math.max(0, p.cp[3] - p.vh) : null, bottomGap: p.cp ? p.vh - p.cp[3] : null })
  await w.keyboard.press('Escape')
  await sleep(600)
  // the 69 popup: does it have a backing, and does its text land on lyric lines
  await w.evaluate(() => window.__hibiqEgg('reset'))
  await w.evaluate(() => window.__hibiqEgg('69'))
  await sleep(1500)
  const e69 = await w.evaluate(() => {
    const e = document.querySelector('.egg-69')
    if (!e) return null
    const s = getComputedStyle(e)
    const b = e.getBoundingClientRect()
    const lines = [...document.querySelectorAll('.karaoke-line')].filter((l) => { const r = l.getBoundingClientRect(); return +getComputedStyle(l).opacity > 0.05 && Math.min(r.right, b.right) - Math.max(r.left, b.left) > 2 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2 })
    return { background: s.backgroundColor, backgroundImage: s.backgroundImage, backdrop: s.backdropFilter, rect: [b.left, b.top, b.right, b.bottom].map(Math.round), lyricLinesUnderIt: lines.length }
  })
  put('egg 69 popup', { size: tag, ...e69 })
  await shot(`egg69-${tag}.png`)
  await w.evaluate(() => window.__hibiqEgg('reset'))
  await sleep(500)
}

// Code Zoom at 600x900: look for a held shot with the caret off screen, and keep its picture
await setSize(600, 900)
await w.evaluate(() => {
  const k = Object.keys(localStorage).find((x) => x.startsWith('hibiq.settings'))
  const v = JSON.parse(localStorage.getItem(k))
  v.state.style = 'code'
  v.state.overrides = { ...v.state.overrides, code: { ...(v.state.overrides?.code ?? {}), codeZoom: true } }
  localStorage.setItem(k, JSON.stringify(v))
})
await w.reload()
await w.waitForLoadState('load')
await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
await demo(w).click({ timeout: 30000 }).catch(() => {})
await sleep(3000)
let off = 0, held = 0, kept = 0
const offs = []
for (let i = 0; i < 300; i++) {
  const r = await w.evaluate(() => {
    const c = document.querySelector('.code-row.cur .code-caret')
    const b = c?.getBoundingClientRect()
    return { whip: document.querySelector('.code')?.dataset.whip === '1', c: b ? [b.left, b.top, b.right, b.bottom].map(Math.round) : null, t: Math.round(window.__hibiqProbe?.().position ?? 0) }
  })
  if (!r.whip) {
    held++
    if (!r.c || r.c[0] < 0 || r.c[1] < 0 || r.c[2] > 600 || r.c[3] > 900) {
      off++
      offs.push([r.t, r.c])
      if (kept < 3) { await shot(`zoom-caret-off-600x900-${kept}.png`); kept++ }
    }
  }
  await sleep(150)
}
put('code zoom 600x900 caret', { held, off, examples: offs.slice(0, 8) })
put('page errors', { errors })
writeFileSync(join(OUT, 'measure.json'), JSON.stringify(res, null, 1))
await app.close()
process.exit(0)
