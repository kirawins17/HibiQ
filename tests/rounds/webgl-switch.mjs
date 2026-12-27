// Switches through the GPU styles N times and counts WebGL context losses. Must report 0.
// Usage: HIBIQ_TEST_PORT_BASE=9300 node tests/rounds/webgl-switch.mjs [switches=100] [settleMs=120]
// "lost" counts webglcontextlost events on canvases that are still on the page (an unexpected loss).
// Intentional releases of removed canvases are counted separately as "released" and are fine.
// An init script wraps getContext before the app loads and records every webgl/webgl2 context (creation time, owner =
// class of the canvas or its nearest classed ancestor, losses, when its canvas left the DOM). The report gives the live
// count by owner at the peak. After the switching it fails when an error screen shows or a canvas on the page has a lost context.
import { demo } from '../_demo.mjs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
const EXE = process.env.HIBIQ_EXE ?? 'src-tauri/target/release/hibiq.exe'
const N = Number(process.argv[2] ?? 100)
const SETTLE = Number(process.argv[3] ?? 120)
const ALL = ['reel','notify','lock','drive','pass','ladder','karaoke','editorial','kinetic','neon','aurora','constellation','branches','typegarden','code','paint','particles','depth','vinyl','koi','caredit','ipod','classic-reel','classic-kinetic','classic-depth','punch']
const GPU = process.env.WGL_STYLES === 'all' ? ALL : process.env.WGL_STYLES ? process.env.WGL_STYLES.split(',') : ['depth', 'classic-depth', 'koi', 'caredit', 'neon', 'aurora', 'particles']
const app = await launch(EXE, { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-wgl-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const INIT = () => {
  const rec = []
  const t0 = performance.now()
  const ownerOf = (c) => { for (let e = c; e; e = e.parentElement) { const k = typeof e.className === 'string' ? e.className.trim() : ''; if (k) return k.split(/\s+/).slice(0, 2).join('.') + (e === c ? '' : '^') } return 'none' }
  const orig = HTMLCanvasElement.prototype.getContext
  // exact peak: the alive count at every creation, not only at the samples between switches
  let peak = { alive: 0 }
  const by = (list) => list.reduce((o, r) => ((o[r.owner] = (o[r.owner] || 0) + 1), o), {})
  const losses = []
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    const c = orig.call(this, type, ...a)
    if (c && /webgl/.test(type) && !rec.some((r) => r.gl === c)) {
      const r = { gl: c, canvas: this, type, at: Math.round(performance.now() - t0), owner: ownerOf(this), lostAt: null, lostOnPage: false, removedAt: null }
      this.addEventListener('webglcontextlost', () => { r.lostAt = Math.round(performance.now() - t0); r.lostOnPage = this.isConnected; losses.push({ at: r.lostAt, owner: r.owner, onPage: r.lostOnPage, aliveAfter: rec.filter((x) => !x.gl.isContextLost()).length }) }, true)
      rec.push(r)
      const alive = rec.filter((x) => !x.gl.isContextLost())
      if (alive.length > peak.alive) peak = { alive: alive.length, at: r.at, newOwner: r.owner, byOwner: by(alive), detached: by(alive.filter((x) => !x.canvas.isConnected)) }
    }
    return c
  }
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.removedNodes) if (n.nodeType === 1) for (const c of [n, ...n.querySelectorAll('canvas')]) for (const r of rec) if (r.canvas === c && r.removedAt === null && !c.isConnected) r.removedAt = Math.round(performance.now() - t0)
  }).observe(document, { childList: true, subtree: true })
  window.__wglDiag = () => {
    for (const r of rec) if (r.canvas.isConnected) r.owner = ownerOf(r.canvas)
    const alive = rec.filter((r) => !r.gl.isContextLost())
    return { exactPeak: peak, firstLosses: losses.filter((l) => l.onPage).slice(0, 8), created: rec.length, alive: alive.length, onPage: alive.filter((r) => r.canvas.isConnected).length, aliveByOwner: by(alive), detachedAlive: by(alive.filter((r) => !r.canvas.isConnected)), lostByOwner: by(rec.filter((r) => r.lostAt !== null)), createdByOwner: by(rec) }
  }
  // every canvas on the page that owns a context must still have it
  window.__wglCheck = () => rec.filter((r) => r.canvas.isConnected && r.gl.isContextLost()).map((r) => r.owner)
}
const w = await app.page((u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u))
const consoleErrs = []
w.on('console', (m) => { if (m.type() === 'error' && /could not be created|Too many active|Error creating WebGL|Spiral stopped/i.test(m.text())) consoleErrs.push(m.text().slice(0, 200)) })
// the page was found already loaded, so the init script needs one reload to run before the app does
await w.addInitScript(INIT)
await w.reload()
await w.waitForLoadState('load')
await demo(w).click({ timeout: 30000 })
await sleep(2000)
await w.evaluate(() => {
  window.__wgl = { lost: 0, released: 0, boundary: 0 }
  window.addEventListener('webglcontextlost', (e) => { if (e.target?.isConnected) { window.__wgl.lost++; (window.__wgl.who ??= []).push((e.target.parentElement?.className || '') + '/' + (document.querySelector('.style-wrap')?.dataset.id || '?')) } else window.__wgl.released++ }, true)
})
let peak = 0
let peakDiag = null
let boundary = 0
const BOUNDARY = () => !!document.querySelector('.style-failed') || /stopped working|ran into a problem/i.test(document.body.innerText)
try {
  for (let i = 0; i < N; i++) {
    const id = GPU[i % GPU.length]
    await w.evaluate((id) => window.__hibiqSetStyle(id), id)
    await sleep(SETTLE)
    // wake the nav like a real user (its shader buttons own GL contexts)
    await w.mouse.move(8 + (i % 7), 300).catch(() => {}); await w.mouse.move(14, 306 + (i % 5)).catch(() => {})
    if (process.env.WGL_SHOTS) await w.screenshot({ timeout: 90000 }).catch(() => {})
    const live = await w.evaluate(() => window.__hibiqGpu?.liveContexts?.() ?? -1)
    peak = Math.max(peak, live)
    const d = await w.evaluate(() => window.__wglDiag())
    if (d.alive > (peakDiag?.alive ?? -1)) peakDiag = { ...d, atSwitch: i, style: id }
    if (await w.evaluate(BOUNDARY)) { if (!boundary) console.log('first boundary at switch', i, id); boundary++ }
  }
  await sleep(1500)
  const r = await w.evaluate(() => ({ ...window.__wgl, live: window.__hibiqGpu?.liveContexts?.() ?? -1 }))
  await sleep(1500)
  const stillBoundary = await w.evaluate(BOUNDARY)
  const deadCanvases = await w.evaluate(() => window.__wglCheck())
  const out = { endBoundary: stillBoundary, deadCanvases, trueAliveAtPeak: peakDiag, who: r.who?.slice(0, 6), switches: N, lost: r.lost, released: r.released, errorBoundaryHits: boundary, peakLive: peak, endLive: r.live, consoleErrors: consoleErrs.length }
  console.log(JSON.stringify(out, null, 1))
  if (consoleErrs.length) console.log(consoleErrs.slice(0, 5).join('\n'))
  process.exitCode = r.lost === 0 && boundary === 0 && !stillBoundary && deadCanvases.length === 0 && consoleErrs.length === 0 ? 0 : 1
} finally { await app.close() }
