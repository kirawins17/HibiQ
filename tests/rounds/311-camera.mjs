// 3.11: Code "Zoom" camera and the album glass transition, measured and filmed on a Tauri exe.
// Throwaway data folder, muted, the silent demo song; never the installed HibiQ.
//   node tests/rounds/311-camera.mjs <exe> <label> [perf|zoom|album|webgl|all]
//   perf:  CPU % of the whole process tree and rAF fps for Code Normal, Code Zoom and an album toggle
//          loop, 1280x800, median of 3 runs
//   zoom:  20 s of Code Zoom at 1 fps at 1280x800 and 900x600, with the caret's on-screen rect at each
//          sample (it must stay inside the window)
//   album: both directions of the album toggle, filmed with a CDP screencast (frame timestamps kept)
//   webgl: the album toggle over a WebGL style (vinyl), filmed the same way
import { demo } from '../_demo.mjs'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { treeStats, winSetRect } from './win32.mjs'

const [exe = 'src-tauri/target/release/hibiq.exe', label = 'now', mode = 'all'] = process.argv.slice(2)
const OUT = join('reference/3.11', label); mkdirSync(OUT, { recursive: true })
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const log = []
const say = (...a) => { const s = a.join(' '); log.push(s); console.log(s) }

async function start({ style = 'code', zoom = false } = {}) {
  const dd = mkdtempSync(join(tmpdir(), 'hibiq-311-'))
  const app = await launch(exe, { dataDir: dd, env: { HIBIQ_TEST_HOOKS: '1' } })
  const w = await app.page(isMain)
  const errs = []
  w.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  w.on('pageerror', (e) => errs.push('pageerror ' + String(e?.message ?? e).slice(0, 200)))
  await w.waitForLoadState('load'); await sleep(2500)
  // the saved settings: pick the style and the camera before the app reads them
  await w.evaluate(({ style, zoom }) => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('hibiq.settings'))
    const v = k ? JSON.parse(localStorage.getItem(k)) : { state: { overrides: {} }, version: 0 }
    v.state.style = style
    v.state.overrides = { ...v.state.overrides, code: { ...(v.state.overrides?.code ?? {}), codeZoom: zoom } }
    localStorage.setItem(k ?? 'hibiq.settings', JSON.stringify(v))
  }, { style, zoom })
  await w.reload(); await w.waitForLoadState('load'); await sleep(2500)
  const DPR = await w.evaluate(() => devicePixelRatio)
  const setSize = async (width, height) => {
    let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR)); let got
    for (let i = 0; i < 3; i++) {
      await sleep(700); got = await w.evaluate(() => [innerWidth, innerHeight]); if (got[0] === width && got[1] === height) break
      info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
    }
    return got
  }
  await setSize(1280, 800)
  await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
  await demo(w).click(); await sleep(3000)
  await w.mouse.move(640, 300)
  const close = async () => { await app.close(); await sleep(1200); try { rmSync(dd, { recursive: true, force: true }) } catch { /* in use */ } }
  return { app, w, errs, setSize, close, pid: app.child.pid }
}

const cpuOver = async (pid, ms, during) => {
  const a = treeStats(pid), t0 = Date.now()
  const p = during ? during() : sleep(ms)
  await p
  const b = treeStats(pid)
  return ((b.cpuSec - a.cpuSec) / ((Date.now() - t0) / 1000)) * 100
}
const fps = (w, ms = 3000) => w.evaluate((ms) => new Promise((r) => {
  const ts = []; const s = performance.now()
  const f = (t) => { ts.push(t); t - s < ms ? requestAnimationFrame(f) : r(ts) }
  requestAnimationFrame(f)
}), ms).then((ts) => {
  const d = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b)
  return { fps: (d.length * 1000) / (ts.at(-1) - ts[0]), p95ms: d[Math.floor(d.length * 0.95)] }
})

async function perf() {
  const rows = {}
  for (const [name, opt] of [['code-normal', { zoom: false }], ['code-zoom', { zoom: true }], ['album-toggle', { zoom: false }]]) {
    const cpu = [], f = [], p95 = []
    for (let run = 0; run < 3; run++) {
      const S = await start(opt)
      try {
        await sleep(4000)
        if (name === 'album-toggle') {
          // ten toggles 1.5 s apart: CPU over the whole loop, fps sampled across it
          let fr = null
          const c = await cpuOver(S.pid, 0, async () => {
            const fp = fps(S.w, 14000).then((x) => { fr = x })
            for (let i = 0; i < 10; i++) { await S.w.keyboard.press('v'); await sleep(1500) }
            await fp
          })
          cpu.push(c); f.push(fr.fps); p95.push(fr.p95ms)
        } else {
          const fr = await fps(S.w, 3000)
          cpu.push(await cpuOver(S.pid, 10000)); f.push(fr.fps); p95.push(fr.p95ms)
        }
        if (S.errs.length) say(name, 'console errors', JSON.stringify(S.errs.slice(0, 3)))
      } finally { await S.close() }
    }
    rows[name] = { cpu: +median(cpu).toFixed(1), fps: +median(f).toFixed(1), p95ms: +median(p95).toFixed(1), runs: { cpu: cpu.map((x) => +x.toFixed(1)), fps: f.map((x) => +x.toFixed(1)) } }
    say(name.padEnd(14), 'CPU%', rows[name].cpu, 'fps', rows[name].fps, 'p95 ms', rows[name].p95ms, 'runs', JSON.stringify(rows[name].runs))
  }
  writeFileSync(join(OUT, 'perf.json'), JSON.stringify({ exe, when: new Date().toISOString(), rows }, null, 2))
}

async function zoomFilm() {
  const S = await start({ zoom: true })
  try {
    for (const [W, H] of [[1280, 800], [900, 600]]) {
      await S.setSize(W, H); await sleep(1500)
      const bad = [], whips = []
      for (let i = 0; i < 20; i++) {
        await S.w.screenshot({ path: join(OUT, `zoom-${W}x${H}-${String(i).padStart(2, '0')}.png`) })
        const r = await S.w.evaluate(() => {
          const c = document.querySelector('.code-row.cur .code-caret')
          if (!c) return null
          const b = c.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: innerWidth, h: innerHeight, whip: document.querySelector('.code')?.dataset.whip === '1' }
        })
        const off = !r || r.l < 8 || r.t < 8 || r.r > r.w - 8 || r.b > r.h - 8
        // a whip is a 240 ms pan between two framings: counted apart, not as a hold
        if (r?.whip) whips.push([i, off])
        else if (off) bad.push([i, r && [r.l, r.t, r.r, r.b].map(Math.round)])
        await sleep(1000)
      }
      say(`zoom ${W}x${H}: caret off screen in a held shot at`, bad.length, 'of 20 samples', JSON.stringify(bad), '| samples taken mid-whip', JSON.stringify(whips))
    }
    say('zoom console errors', JSON.stringify(S.errs.filter((e) => !/plugins|503/.test(e))))
  } finally { await S.close() }
}

async function albumFilm(style = 'code', tag = 'album') {
  const S = await start({ style })
  try {
    await sleep(3000)
    const cdp = await S.w.context().newCDPSession(S.w)
    for (const dir of ['open', 'close']) {
      const frames = []
      cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 640, maxHeight: 400, everyNthFrame: 1 })
      await sleep(300)
      const t0 = Date.now() / 1000
      await S.w.keyboard.press('v')
      await sleep(1400)
      await cdp.send('Page.stopScreencast')
      cdp.removeAllListeners('Page.screencastFrame')
      // keep one frame per 60 ms slot from the key press on
      const kept = []; let next = t0 - 0.06
      for (const f of frames) if (f.t >= next) { kept.push(f); next = f.t + 0.06 }
      kept.forEach((f, i) => writeFileSync(join(OUT, `${tag}-${dir}-${String(i).padStart(2, '0')}.jpg`), Buffer.from(f.data, 'base64')))
      const gaps = kept.slice(1).map((f, i) => Math.round((f.t - kept[i].t) * 1000))
      say(`${tag} ${dir}: ${frames.length} screencast frames, kept ${kept.length}, gaps ms median ${median(gaps)} max ${Math.max(...gaps)}`)
      // after it settles: no filter left on the layers, no sweep left over
      await sleep(600)
      say(`${tag} ${dir} settled:`, JSON.stringify(await S.w.evaluate(() => ({
        layers: [...document.querySelectorAll('.view-layer')].map((e) => getComputedStyle(e).filter),
        sweep: !!document.querySelector('.glass-sweep'),
        album: !!document.querySelector('.album-view'),
      }))))
      await sleep(800)
    }
    // a double press 150 ms apart: both layers must settle clean
    await S.w.keyboard.press('v'); await sleep(150); await S.w.keyboard.press('v'); await sleep(2200)
    say(`${tag} double press settled:`, JSON.stringify(await S.w.evaluate(() => ({
      layers: [...document.querySelectorAll('.view-layer')].map((e) => getComputedStyle(e).filter),
      sweep: !!document.querySelector('.glass-sweep'),
      album: !!document.querySelector('.album-view'),
    }))))
    say(`${tag} console errors`, JSON.stringify(S.errs.filter((e) => !/plugins|503/.test(e))))
  } finally { await S.close() }
}

if (mode === 'perf' || mode === 'all') await perf()
if (mode === 'zoom' || mode === 'all') await zoomFilm()
if (mode === 'album' || mode === 'all') await albumFilm()
if (mode === 'webgl' || mode === 'all') await albumFilm('vinyl', 'vinyl')
writeFileSync(join(OUT, `log-${mode}.txt`), log.join('\n') + '\n')
