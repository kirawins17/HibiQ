import { useEffect, useRef } from 'react'
import { clock } from '@/core/clock'
import { lineAt } from '@/core/lyrics/lrc'
import type { Line } from '@/core/lyrics/types'
import { coverFallback, parseHex, type RGB } from '@/core/palette'
import { canvasFamily } from '@/state/settings'
import { RAMP, brightness, charForBrightness, hash01, stretch } from './asciiMath'
import { accentColor, baseVars, textColor, useActiveIndex, type StyleProps } from './shared'
import { isRtl } from './textWidth'
import './ascii.css'

/** One lyric word placed on the grid. `start` is the lyric time (ms) it begins to appear. */
interface W { text: string; start: number; x: number; y: number }
/** one grid cell of block letter: `m` has a bit for each filled quarter (1 top left, 2 top right, 4 bottom left, 8 bottom right) */
interface Cell { c: number; r: number; w: number; m: number }
interface Scene {
  words: W[]
  cells: Cell[] | null // null: clean mono text (the line is too long for readable block letters)
  fs: number // clean mode font size
  key: number
}
interface Rect { x: number; y: number; w: number; h: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const rgbOf = (s: string, fallback: RGB = [255, 255, 255]): RGB => {
  try { return /^#[0-9a-f]{3,8}$/i.test(s) ? parseHex(s) : fallback } catch { return fallback }
}
const SETTLE = 260 // ms a new word flickers through the ramp before it locks in
const FPS_GAP = 30 // ms between frames: caps the canvas at 30 fps

/**
 * ASCII: the album cover is converted to characters by brightness and tinted with the cover's palette;
 * the sung line is set as large block letters made of the same characters, word by word in time, with
 * the next line as clean mono text beneath. One 2D canvas, 30 fps at most, stopped while the window is
 * hidden, and drawn only when something changed.
 */
export default function Ascii({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const stage = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const st = stage.current, canvas = cv.current
    const ctx = canvas?.getContext('2d')
    if (!st || !canvas || !ctx) return
    const mono = canvasFamily('mono'), big = canvasFamily(settings.font)
    const weight = Math.max(700, settings.weight)
    const textCol = textColor(settings, palette)
    const accent = accentColor(settings, palette)
    const tint = rgbOf(palette.vivid)
    const dim = rgbOf(palette.text)
    const mask = document.createElement('canvas')
    const mctx = mask.getContext('2d', { willReadFrequently: true })
    const layer = document.createElement('canvas') // dots only
    const done = document.createElement('canvas') // dots and the finished cover
    const intro = document.createElement('canvas') // dots and as much of the cover as has appeared
    let shown = -1
    let W = 0, H = 0, dpr = 1, cw = 5, ch = 9
    let artR: Rect = { x: 0, y: 0, w: 0, h: 0 }, txt: Rect = { x: 0, y: 0, w: 0, h: 0 }
    let wide = true
    let art: { lum: Float32Array; rgb: Uint8ClampedArray; cols: number; rows: number } | null = null
    let artAt = 0
    let scene: Scene | null = null, prev: Scene | null = null, prevAt = 0
    let sceneLine = -2, sig = -1, dirty = true, alive = true, raf = 0, last = 0
    let img: HTMLImageElement | null = null

    const fontOf = (px: number, fam = mono, wt = 400) => `${wt} ${px}px ${fam}`
    const snapX = (v: number) => Math.round(v / cw) * cw
    const snapY = (v: number) => Math.round(v / ch) * ch

    function sampleArt() {
      if (!img || !img.naturalWidth || artR.w <= 0) return
      const cols = Math.round(artR.w / cw), rows = Math.round(artR.h / ch)
      const c = document.createElement('canvas')
      c.width = cols; c.height = rows
      const x = c.getContext('2d', { willReadFrequently: true })
      if (!x) return
      x.imageSmoothingQuality = 'high'
      const s = Math.min(img.naturalWidth, img.naturalHeight)
      x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, cols, rows)
      let d: Uint8ClampedArray
      try { d = x.getImageData(0, 0, cols, rows).data } catch { return }
      const lum = new Float32Array(cols * rows)
      for (let i = 0; i < lum.length; i++) lum[i] = brightness(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])
      art = { lum: stretch(lum), rgb: d, cols, rows }
    }

    /** the cover as characters: density follows brightness, colour is the cover's own pulled toward the palette. Only the ones that appear between `from` and `prog` */
    function drawArt(g: CanvasRenderingContext2D, prog: number, from = -1) {
      if (!art) return
      g.font = fontOf(cw / 0.6)
      g.textBaseline = 'alphabetic'
      for (let r = 0; r < art.rows; r++) {
        for (let c = 0; c < art.cols; c++) {
          const at = (r / art.rows) * 0.55 + hash01(c, r) * 0.45
          if (at <= from || (prog < 1 && at > prog)) continue
          const i = r * art.cols + c
          const l = art.lum[i]
          const chr = charForBrightness(l, RAMP, 0.7)
          if (chr === ' ') continue
          const k = 0.8 + 0.5 * l
          g.fillStyle = `rgba(${Math.round((art.rgb[i * 4] * 0.7 + tint[0] * 0.3) * k)},${Math.round((art.rgb[i * 4 + 1] * 0.7 + tint[1] * 0.3) * k)},${Math.round((art.rgb[i * 4 + 2] * 0.7 + tint[2] * 0.3) * k)},${0.72 + 0.28 * l})`
          g.fillText(chr, artR.x + c * cw, artR.y + r * ch + ch * 0.8)
        }
      }
    }

    function drawDots(g: CanvasRenderingContext2D) {
      g.font = fontOf(cw / 0.6)
      g.fillStyle = `rgba(${dim[0]},${dim[1]},${dim[2]},0.07)`
      for (let y = 0; y < H; y += ch) for (let x = 0; x < W; x += cw) {
        const inArt = x >= artR.x && x < artR.x + artR.w && y >= artR.y && y < artR.y + artR.h
        if (!inArt) g.fillText('.', x, y + ch * 0.8)
      }
    }

    function bake() {
      for (const c of [layer, done, intro]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      const a = layer.getContext('2d')!, b = done.getContext('2d')!
      a.setTransform(dpr, 0, 0, dpr, 0, 0); b.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawDots(a)
      b.drawImage(layer, 0, 0, W, H)
      drawArt(b, 1)
      const n = intro.getContext('2d')!
      n.setTransform(dpr, 0, 0, dpr, 0, 0)
      n.drawImage(layer, 0, 0, W, H)
      shown = -1
    }

    /** lay a lyric line out as block letters (or clean text when it is too long to read) */
    function build(i: number): Scene {
      const l: Line | undefined = lines[i]
      const src = l?.words.length ? l.words.map((w) => ({ text: w.text.trim(), start: w.start })) : null
      const text = l ? l.text : track.title || 'Untitled'
      const raw = (src ?? text.split(/\s+/).map((t, j, a) => ({ text: t, start: l ? l.start + ((l.end - l.start) * j) / a.length : -1e9 }))).filter((w) => w.text)
      const words = raw.length ? raw : [{ text: '', start: -1e9 }]
      const mw = Math.max(1, Math.ceil(txt.w / cw)), mh = Math.max(1, Math.ceil(txt.h / ch))
      mask.width = mw * 2; mask.height = mh * 2 // two samples per cell each way: the quarters
      const m = mctx!
      m.setTransform(2 / cw, 0, 0, 2 / ch, 0, 0)
      m.textBaseline = 'alphabetic'
      const wrapAt = (fs: number, fam: string, wt: number) => {
        m.font = fontOf(fs, fam, wt)
        const sp = m.measureText(' ').width
        const rows: { idx: number; x: number }[][] = [[]]
        let x = 0, bad = false
        words.forEach((w, j) => {
          const ww = m.measureText(w.text).width
          if (ww > txt.w) bad = true
          if (x > 0 && x + ww > txt.w) { rows.push([]); x = 0 }
          rows[rows.length - 1].push({ idx: j, x })
          x += ww + sp
        })
        const widths = rows.map((r) => { const e = r[r.length - 1]; return e ? e.x + m.measureText(words[e.idx].text).width : 0 })
        if (isRtl(words.map((w) => w.text).join(' '))) rows.forEach((r, i) => r.forEach((e) => { e.x = widths[i] - e.x - m.measureText(words[e.idx].text).width }))
        return { rows, widths, bad }
      }
      const shift = (w: number) => (settings.align === 'center' || !wide ? (txt.w - w) / 2 : settings.align === 'right' ? txt.w - w : 0)
      let fs = Math.min(txt.h * 0.34, 150) * settings.size
      let fit = wrapAt(fs, big, weight)
      while (fs > 28 && (fit.bad || fit.rows.length * fs * 1.02 > txt.h * 0.7)) { fs -= 4; fit = wrapAt(fs, big, weight) }
      const placed: W[] = []
      if (fs >= 44 && !fit.bad) {
        const lh = fs * 1.02
        const top = (txt.h * 0.9 - fit.rows.length * lh) / 2
        fit.rows.forEach((r, ri) => r.forEach((p) => placed.push({ text: words[p.idx].text, start: words[p.idx].start, x: p.x + shift(fit.widths[ri]), y: top + ri * lh + fs * 0.8 })))
        const cells: Cell[] = []
        m.font = fontOf(fs, big, weight)
        placed.forEach((w, wi) => {
          m.save(); m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, mw * 2, mh * 2); m.restore()
          m.fillText(w.text, w.x, w.y)
          const d = m.getImageData(0, 0, mw * 2, mh * 2).data
          const on = (x: number, y: number) => (d[(y * mw * 2 + x) * 4 + 3] > 110 ? 1 : 0)
          for (let r = 0; r < mh; r++) for (let c = 0; c < mw; c++) {
            const q = on(c * 2, r * 2) | (on(c * 2 + 1, r * 2) << 1) | (on(c * 2, r * 2 + 1) << 2) | (on(c * 2 + 1, r * 2 + 1) << 3)
            if (q) cells.push({ c, r, w: wi, m: q })
          }
        })
        return { words: placed, cells, fs, key: i }
      }
      // clean mono text: crisp, same grid, no block letters
      let cfs = clamp(txt.w / 24, 16, 42) * settings.size
      let cf = wrapAt(cfs, mono, 500)
      while (cfs > 13 && (cf.bad || cf.rows.length * cfs * 1.5 > txt.h * 0.7)) { cfs -= 2; cf = wrapAt(cfs, mono, 500) }
      const lh = cfs * 1.5
      const top = (txt.h * 0.9 - cf.rows.length * lh) / 2
      cf.rows.forEach((r, ri) => r.forEach((p) => placed.push({ text: words[p.idx].text, start: words[p.idx].start, x: p.x + shift(cf.widths[ri]), y: top + ri * lh + cfs })))
      return { words: placed, cells: null, fs: cfs, key: i }
    }

    function layout() {
      W = st!.clientWidth; H = st!.clientHeight
      if (W < 60 || H < 60) return false
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas!.width = Math.round(W * dpr); canvas!.height = Math.round(H * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      cw = clamp(Math.round(W / 240), 4, 9)
      ch = Math.round(cw * 1.8)
      wide = W / H >= 1.25
      const side = wide ? Math.min(H * 0.86, W * 0.4) : Math.min(H * 0.34, W * 0.6)
      const aw = Math.round(side / cw) * cw, ah = Math.round(side / ch) * ch
      const gap = Math.round(Math.min(W, H) * 0.06)
      if (wide) {
        artR = { x: 0, y: snapY((H - ah) / 2), w: aw, h: ah }
        txt = { x: snapX(aw + gap), y: artR.y, w: W - snapX(aw + gap), h: ah }
      } else {
        artR = { x: snapX((W - aw) / 2), y: 0, w: aw, h: ah }
        txt = { x: 0, y: snapY(ah + gap), w: W, h: Math.max(ch * 6, H - snapY(ah + gap)) }
      }
      sampleArt()
      bake()
      scene = prev = null
      sceneLine = -2; sig = -1; dirty = true
      return true
    }

    let ok = false
    function paint(t: number) {
      const now = performance.now()
      const i = lineAt(lines, t)
      if (i !== sceneLine) {
        if (scene) { prev = scene; prevAt = now }
        scene = build(i)
        sceneLine = i
      }
      const sc = scene!
      const started = sc.words.reduce((n, w) => n + (t >= w.start ? 1 : 0), 0)
      const flicker = !reduced && sc.words.some((w) => t >= w.start && t < w.start + SETTLE)
      const introOn = !!art && !reduced && now - artAt < 1200
      const fading = !!prev && now - prevAt < 260
      const s = started * 2 + (flicker ? 1 : 0)
      if (!dirty && !flicker && !introOn && !fading && s === sig) return
      sig = s; dirty = false

      ctx!.clearRect(0, 0, W, H)
      if (introOn) {
        const p = 1 - (1 - clamp((now - artAt) / 1100, 0, 1)) ** 3
        drawArt(intro.getContext('2d')!, p, shown)
        shown = p
        ctx!.drawImage(intro, 0, 0, W, H)
      } else ctx!.drawImage(art ? done : layer, 0, 0, W, H)

      if (prev && fading) drawScene(prev, 1e12, 1 - (now - prevAt) / 260, true)
      else prev = null
      drawScene(sc, t, reduced && fading ? (now - prevAt) / 260 : 1, reduced)
      drawNext(i)
    }

    function drawScene(sc: Scene, t: number, k: number, whole: boolean) {
      const g = ctx!
      if (!sc.cells) {
        g.font = fontOf(sc.fs, mono, 500)
        g.textBaseline = 'alphabetic'
        for (const w of sc.words) {
          const on = whole || t >= w.start
          g.globalAlpha = k * (on ? 1 : 0.2)
          g.fillStyle = !whole && t - w.start < SETTLE && t >= w.start ? accent : textCol
          g.fillText(w.text, txt.x + w.x, txt.y + w.y)
        }
        g.globalAlpha = 1
        return
      }
      const hw = Math.round(cw / 2), hh = Math.round(ch / 2)
      const block = (c: Cell) => {
        const x = txt.x + c.c * cw, y = txt.y + c.r * ch
        if (c.m === 15) { g.fillRect(x, y, cw, ch); return }
        if (c.m & 1) g.fillRect(x, y, hw, hh)
        if (c.m & 2) g.fillRect(x + hw, y, cw - hw, hh)
        if (c.m & 4) g.fillRect(x, y + hh, hw, ch - hh)
        if (c.m & 8) g.fillRect(x + hw, y + hh, cw - hw, ch - hh)
      }
      g.font = fontOf(cw / 0.6)
      g.textBaseline = 'alphabetic'
      // not yet sung: a faint silhouette, so the line's shape is there before it is typed
      g.globalAlpha = 0.11 * k
      g.fillStyle = textCol
      for (const c of sc.cells) if (!whole && t < sc.words[c.w].start) block(c)
      // being sung: the cells flicker through the character ramp, then lock into solid letters
      g.globalAlpha = k
      g.fillStyle = accent
      for (const c of sc.cells) {
        const age = t - sc.words[c.w].start
        if (!whole && age >= 0 && age < SETTLE && !reduced) g.fillText(charForBrightness(0.4 + 0.6 * hash01(c.c, c.r, Math.floor(t / 66))), txt.x + c.c * cw, txt.y + c.r * ch + ch * 0.8)
      }
      g.fillStyle = textCol
      for (const c of sc.cells) {
        const age = t - sc.words[c.w].start
        if (whole || age >= SETTLE || (reduced && age >= 0)) block(c)
      }
      g.globalAlpha = 1
    }

    /** the next lyric line, clean mono, under the block letters */
    function drawNext(i: number) {
      if (settings.lines < 2) return
      const n = lines[i + 1]
      if (!n) return
      const fs = clamp(txt.w / 44, 12, 22) * settings.size
      const g = ctx!
      g.font = fontOf(fs, mono, 400)
      g.textBaseline = 'alphabetic'
      g.globalAlpha = 0.5
      g.fillStyle = textCol
      let s = '> ' + n.text.replace(/\s+/g, ' ')
      while (s.length > 4 && g.measureText(s).width > txt.w) s = s.slice(0, -2)
      if (s.length < n.text.length + 2) s = s.trimEnd() + '…'
      const w = g.measureText(s).width
      g.fillText(s, txt.x + (settings.align === 'center' || !wide ? (txt.w - w) / 2 : settings.align === 'right' ? txt.w - w : 0), txt.y + txt.h - ch * 0.4)
      g.globalAlpha = 1
    }

    const loop = (ts: number) => {
      raf = requestAnimationFrame(loop)
      if (!ok || ts - last < FPS_GAP) return
      last = ts
      paint(clock.now())
    }
    const start = () => { if (alive && !raf && !document.hidden) raf = requestAnimationFrame(loop) }
    const stop = () => { cancelAnimationFrame(raf); raf = 0 }
    const vis = () => { if (document.hidden) stop(); else { dirty = true; start() } }
    document.addEventListener('visibilitychange', vis)

    const ro = new ResizeObserver(() => { ok = layout() })
    ro.observe(st)
    ok = layout()
    const refit = () => { if (alive) { ok = layout() } }
    void Promise.all([document.fonts?.load(fontOf(16, mono)), document.fonts?.load(fontOf(16, big, weight))]).then(refit).catch(() => {})

    // the cover; a palette-coloured placeholder stands in when the art is missing or blocks reading
    const load = (url: string, fallback: boolean) => {
      const im = new Image()
      im.crossOrigin = 'anonymous'
      im.onload = () => {
        if (!alive) return
        img = im
        sampleArt()
        if (!art && !fallback) { load(coverFallback(palette, track.id), true); return }
        artAt = performance.now()
        if (ok) bake()
        dirty = true
      }
      im.onerror = () => { if (!fallback && alive) load(coverFallback(palette, track.id), true) }
      im.src = url
    }
    load(track.artUrl || coverFallback(palette, track.id), !track.artUrl)
    start()

    return () => {
      alive = false
      stop()
      ro.disconnect()
      document.removeEventListener('visibilitychange', vis)
    }
  }, [lines, track.id, track.artUrl, track.title, palette, settings.font, settings.weight, settings.size, settings.align, settings.lines, settings.textColor, settings.accentSource, settings.accent, reduced])

  return (
    <div className="ascii" style={baseVars(settings, palette)}>
      <div className="ascii-stage" ref={stage}>
        <canvas ref={cv} aria-hidden="true" />
      </div>
      <p className="ascii-sr" aria-live="polite">{lines[active]?.text ?? ''}</p>
    </div>
  )
}
