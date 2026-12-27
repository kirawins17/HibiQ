// 3.11 test round 1 fixes: one-off probes for questions the round harness does not ask. Throwaway
// data folder, muted, the silent demo; never the installed HibiQ.
//   node tests/rounds/r311-2-probe.mjs <outDir> [spiral] [clip] [garden] [load]
//   spiral: Spiral mounted fresh at 1920x1080 against Spiral resized into 1920x1080 (L2's dark band)
//   clip:   Code Zoom at 600x900 and 900x600: is the caret clipped by its own row (.code-src)?
//   garden: Type Garden at 0:10 into the song at 900x600 (L6)
//   load:   resource timing of the page load, slowest-finishing first (P1)
//   commit: Code Zoom, the caret read right after each line change (a MutationObserver runs after
//           React's commit and its layout effects, before the next animation frame)
import { demo } from '../_demo.mjs'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launch, sleep } from '../tauri-launch.mjs'
import { winSetRect } from '../tauri-win32.mjs'

const OUT = process.argv[2] ?? 'reference/3.11/rounds/round-2/probe'
const want = new Set(process.argv.slice(3))
const all = want.size === 0
mkdirSync(OUT, { recursive: true })
const isMain = (u) => /^http:\/\/tauri\.localhost\/(index\.html)?(\?.*)?$/.test(u)
const app = await launch(process.env.HIBIQ_EXE ?? 'src-tauri/target/release/hibiq.exe', { dataDir: mkdtempSync(join(tmpdir(), 'hibiq-r311p-')), env: { HIBIQ_TEST_HOOKS: '1' } })
const res = {}
const put = (k, v) => { res[k] = v; console.log(JSON.stringify({ [k]: v })) }
try {
  const w = await app.page(isMain)
  await w.waitForLoadState('load')
  if (all || want.has('load')) {
    // every resource of the first load, by when it finished, and the navigation's own marks
    put('load', await w.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0]
      const rs = performance.getEntriesByType('resource').map((r) => ({ name: r.name.replace(location.origin, ''), type: r.initiatorType, start: Math.round(r.startTime), end: Math.round(r.responseEnd), dur: Math.round(r.duration), size: r.transferSize, body: r.decodedBodySize, enc: r.encodedBodySize }))
      rs.sort((a, b) => b.end - a.end)
      return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), loadStart: Math.round(nav.loadEventStart), loadEnd: Math.round(nav.loadEventEnd), navResponseEnd: Math.round(nav.responseEnd), count: rs.length, slowest: rs.slice(0, 25) }
    }))
    // a moment later: anything that finished after the first read (iframes report when they finish),
    // and the frames in the page
    await sleep(3000)
    put('load-late', await w.evaluate(() => ({
      late: performance.getEntriesByType('resource').filter((r) => r.responseEnd > 400).map((r) => ({ name: r.name.slice(0, 90), type: r.initiatorType, start: Math.round(r.startTime), end: Math.round(r.responseEnd) })),
      frames: [...document.querySelectorAll('iframe')].map((f) => f.src.slice(0, 90)),
      longTasks: performance.getEntriesByType('longtask')?.length ?? null,
    })))
  }
  await w.waitForFunction(() => !document.querySelector('.startup-intro'), null, { timeout: 15000 }).catch(() => {})
  const DPR = await w.evaluate(() => devicePixelRatio)
  const setSize = async (width, height) => {
    let info = winSetRect(app.child.pid, 'HibiQ', 0, 0, Math.round(width * DPR), Math.round(height * DPR))
    for (let i = 0; i < 3; i++) {
      await sleep(700)
      const got = await w.evaluate(() => [innerWidth, innerHeight])
      if (got[0] === width && got[1] === height) return
      info = winSetRect(app.child.pid, 'HibiQ', 0, 0, info.w + Math.round((width - got[0]) * DPR), info.h + Math.round((height - got[1]) * DPR))
    }
  }
  await demo(w).click({ timeout: 30000 })
  await sleep(2000)
  if (all || want.has('garden')) {
    await setSize(900, 600)
    await w.evaluate(() => window.__hibiqSetStyle('typegarden'))
    // wait until 0:10 into the song, read from the app's own clock (this runs right after the demo starts)
    for (let i = 0; i < 400; i++) {
      const t = await w.evaluate(() => window.__hibiqProbe?.().position ?? 0)
      if (t >= 10000 && t < 11500) break
      await sleep(100)
    }
    put('garden-at', await w.evaluate(() => Math.round(window.__hibiqProbe?.().position ?? 0)))
    await w.screenshot({ path: join(OUT, 'typegarden-900x600-0m10s.png') })
  }
  if (all || want.has('spiral')) {
    // resized into 1920x1080 while Spiral is up, then mounted fresh at that size
    await setSize(900, 600)
    await w.evaluate(() => window.__hibiqSetStyle('depth'))
    await sleep(2500)
    await setSize(1920, 1080)
    await sleep(2500)
    const probe = () => w.evaluate(() => { const c = document.querySelector('.style-wrap canvas'); const r = c?.parentElement?.getBoundingClientRect(); return c ? { css: [c.clientWidth, c.clientHeight], buf: [c.width, c.height], root: r ? [Math.round(r.width), Math.round(r.height)] : null, dpr: devicePixelRatio } : null })
    put('spiral-resized', await probe())
    await w.screenshot({ path: join(OUT, 'spiral-resized-1920x1080.png') })
    await w.evaluate(() => window.__hibiqSetStyle('karaoke'))
    await sleep(1200)
    await w.evaluate(() => window.__hibiqSetStyle('depth'))
    await sleep(2500)
    put('spiral-fresh', await probe())
    await w.screenshot({ path: join(OUT, 'spiral-fresh-1920x1080.png') })
  }
  if (all || want.has('clip')) {
    // a style pick writes the settings entry, so it exists to edit
    await w.evaluate(() => window.__hibiqSetStyle('code'))
    await sleep(800)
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
    for (const [sw, sh] of [[600, 900], [900, 600], [1280, 800], [1920, 1080]]) {
      await setSize(sw, sh)
      await sleep(1500)
      let clipped = 0, n = 0, offBox = 0, held = 0
      const worst = [], offs = []
      for (let i = 0; i < 120; i++) {
        const r = await w.evaluate(() => {
          const c = document.querySelector('.code-row.cur .code-caret'), src = c?.closest('.code-src'), code = document.querySelector('.ide-code')
          if (!c || !src) return null
          const b = c.getBoundingClientRect()
          // in the row's own (unfilmed) coordinates: the caret's right edge against the row's visible width
          const right = c.offsetLeft - src.offsetLeft + c.offsetWidth - src.scrollLeft
          const ts = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 104
          const bs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-safe')) || 132
          return { whip: document.querySelector('.code')?.dataset.whip === '1', right, srcW: src.clientWidth, codeW: code?.clientWidth, c: [b.left, b.top, b.right, b.bottom].map(Math.round), ts, bs, t: Math.round(window.__hibiqProbe?.().position ?? 0) }
        })
        if (r) {
          n++
          if (r.right > r.srcW) { clipped++; if (worst.length < 5) worst.push({ t: r.t, right: r.right, srcW: r.srcW }) }
          if (!r.whip) {
            held++
            if (r.c[0] < 0 || r.c[2] > sw || r.c[1] < r.ts - 12 || r.c[3] > sh - r.bs + 12) { offBox++; if (offs.length < 5) offs.push({ t: r.t, c: r.c, ts: r.ts, bs: r.bs }) }
          }
        }
        await sleep(160)
      }
      put(`zoom-${sw}x${sh}`, { samples: n, caretClippedByRow: clipped, worst, held, heldOutsideSafeBox: offBox, offs })
      await w.screenshot({ path: join(OUT, `zoom-${sw}x${sh}.png`) })
    }
  }
  if (want.has('commit')) {
    await w.evaluate(() => window.__hibiqSetStyle('code'))
    await sleep(800)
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
    for (const [sw, sh] of [[1280, 800], [600, 900]]) {
      await setSize(sw, sh)
      await sleep(1200)
      await w.evaluate(() => {
        const o = (window.__commitProbe = { n: 0, off: 0, ex: [] })
        const ts = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-safe')) || 104
        const bs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-safe')) || 132
        const mo = new MutationObserver(() => {
          const c = document.querySelector('.code-row.cur .code-caret')
          if (!c) return
          const b = c.getBoundingClientRect()
          o.n++
          if (b.left < 0 || b.right > innerWidth || b.top < ts - 12 || b.bottom > innerHeight - bs + 12) { o.off++; if (o.ex.length < 5) o.ex.push([Math.round(b.left), Math.round(b.top), document.querySelector('.code')?.dataset.whip ?? '']) }
        })
        mo.observe(document.querySelector('.ide-scroll'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
        window.__commitMo = mo
      })
      await sleep(40000)
      put(`commit-${sw}x${sh}`, await w.evaluate(() => { window.__commitMo.disconnect(); return window.__commitProbe }))
    }
  }
} finally {
  writeFileSync(join(OUT, 'probe.json'), JSON.stringify(res, null, 2))
  await app.close?.().catch?.(() => {})
}
process.exit(0)
