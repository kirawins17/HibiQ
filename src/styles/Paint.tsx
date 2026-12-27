import { useEffect, useMemo, useRef } from 'react'
import { frameCap } from '@/core/frames'
import { analyze } from '@/core/lyrics/analysis'
import type { Line } from '@/core/lyrics/types'
import { canvasFamily, type StyleSettings } from '@/state/settings'
import { PAPER, paintSequence, rng, type Pick } from './paint-colors'
import { isRtl, tallScript } from './textWidth'
import { blob, glazes, path, placeBox, type Box } from './paint-wash'
import { baseVars, useActiveIndex, useFrame, type StyleProps } from './shared'
import './paint.css'

/*
 * Paint: watercolour plates on cold-press paper. Each line blooms as a wash of album pigment
 * (many thin multiply glazes that spread, a second colour bleeding in wet-in-wet), then dries:
 * pigment settles into the paper's tooth and pools at the edges. The words are written over it in
 * ink as they are sung. Earlier plates stay on the sheet and recede under a thin gesso glaze, so
 * the page builds into a composition. Everything is drawn once, incrementally, onto one
 * persistent canvas; the only per-frame redraw is the small ink canvas of the line being sung.
 */

const TILE = 512
const GLAZE = 0.32 // how much older plates fade each time a new one is laid
const FRESH = 0.86 // and how much when the sheet is full and a new composition starts
const GHOST = 0.22 // older words keep only a ghost of their ink
const GLAZE_STEPS = 6
const BLOOM_MS = 1500
const SERIFS = new Set(['instrument', 'fraunces', 'playfair'])

interface Paper {
  tile: HTMLCanvasElement // lit paper colour
  valleys: HTMLCanvasElement // alpha where pigment settles (granulation)
  peaks: HTMLCanvasElement // alpha on the high tooth that a dry brush skips
}
let paperCache: Paper | null = null

/** tileable value noise, summed over octaves: the paper's height map */
function heightMap(): Float32Array {
  const r = rng(1931)
  const h = new Float32Array(TILE * TILE)
  const octave = (cells: number, amp: number) => {
    const grid = Float32Array.from({ length: cells * cells }, r)
    const s = TILE / cells
    for (let y = 0; y < TILE; y++) {
      const gy = y / s, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy)
      const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells
      for (let x = 0; x < TILE; x++) {
        const gx = x / s, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx)
        const c0 = x0 % cells, c1 = (x0 + 1) % cells
        const top = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx
        const bot = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx
        h[y * TILE + x] += (top + (bot - top) * sy) * amp
      }
    }
  }
  octave(8, 0.18)
  octave(32, 0.34)
  octave(64, 0.3)
  octave(128, 0.18)
  for (let i = 0; i < h.length; i++) h[i] += (r() - 0.5) * 0.1
  return h
}

function makePaper(): Paper {
  if (paperCache) return paperCache
  const h = heightMap()
  const mk = () => {
    const c = document.createElement('canvas')
    c.width = c.height = TILE
    return [c, c.getContext('2d')!] as const
  }
  const [tile, tg] = mk(), [valleys, vg] = mk(), [peaks, pg] = mk()
  const ti = tg.createImageData(TILE, TILE), vi = vg.createImageData(TILE, TILE), pi = pg.createImageData(TILE, TILE)
  const base = [0xf3, 0xed, 0xe2]
  const at = (x: number, y: number) => h[((y + TILE) % TILE) * TILE + ((x + TILE) % TILE)]
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = y * TILE + x, o = i * 4
      // light from the top left catches the tooth
      const shade = (at(x - 1, y - 1) - at(x + 1, y + 1)) * 1.6
      const v = h[i]
      const k = 1 + shade * 0.22 + (v - 0.5) * 0.05
      ti.data[o] = base[0] * k
      ti.data[o + 1] = base[1] * k
      ti.data[o + 2] = base[2] * (k - 0.006)
      ti.data[o + 3] = 255
      vi.data[o + 3] = Math.max(0, Math.min(255, (0.52 - v) * 900))
      pi.data[o + 3] = Math.max(0, Math.min(255, (v - 0.6) * 1100))
    }
  }
  tg.putImageData(ti, 0, 0)
  vg.putImageData(vi, 0, 0)
  pg.putImageData(pi, 0, 0)
  // a few long cotton fibres
  const r = rng(77)
  tg.lineCap = 'round'
  for (let i = 0; i < 70; i++) {
    tg.globalAlpha = 0.05 + r() * 0.05
    tg.strokeStyle = r() < 0.6 ? '#fffdf8' : '#b9ab92'
    tg.lineWidth = 0.6 + r() * 0.6
    const x = r() * TILE, y = r() * TILE, a = r() * 6.28, l = 6 + r() * 18
    tg.beginPath()
    tg.moveTo(x, y)
    tg.quadraticCurveTo(x + Math.cos(a + 0.8) * l * 0.5, y + Math.sin(a + 0.8) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l)
    tg.stroke()
  }
  return (paperCache = { tile, valleys, peaks })
}

/** the whole sheet with its lighting baked in: warm window light top left, soft falloff to the corners */
function makeSheet(W: number, H: number, paper: Paper) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = PAPER
  g.fillRect(0, 0, W, H)
  g.fillStyle = g.createPattern(paper.tile, 'repeat')!
  g.fillRect(0, 0, W, H)
  const light = g.createRadialGradient(W * 0.28, H * 0.05, 0, W * 0.28, H * 0.05, Math.max(W, H) * 0.9)
  light.addColorStop(0, 'rgba(255,251,242,0.5)')
  light.addColorStop(1, 'rgba(255,251,242,0)')
  g.fillStyle = light
  g.fillRect(0, 0, W, H)
  g.globalCompositeOperation = 'multiply'
  const fall = g.createRadialGradient(W * 0.48, H * 0.45, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62)
  fall.addColorStop(0, 'rgba(255,255,255,1)')
  fall.addColorStop(1, 'rgba(196,182,160,1)')
  g.fillStyle = fall
  g.fillRect(0, 0, W, H)
  return c
}

/** a tile of one pigment, only where it settles in the paper's valleys */
function tinted(mask: HTMLCanvasElement, color: string) {
  const c = document.createElement('canvas')
  c.width = c.height = TILE
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, TILE, TILE)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(mask, 0, 0)
  return c
}

interface Word { text: string; x: number; y: number; w: number; start: number; end: number; row: number }
interface Wash { color: string; layers: Path2D[]; drawn: number; delay: number; alpha: number }
interface Plate {
  line: number
  cx: number
  cy: number
  rot: number
  t0: number
  glaze: number // glaze steps still to lay before the bloom starts
  glazeAlpha: number
  mask: HTMLCanvasElement
  washes: Wash[]
  edge: Path2D[] // outer glazes, stroked as the wash dries
  edgeDone: number
  dryAt: number
  grain: Path2D
  pick: Pick
  dots: Path2D[]
  dotsDone: boolean
  ink: HTMLCanvasElement
  rows: { y0: number; y1: number; x1: number }[]
  words: Word[]
  size: number
  pad: number
  key: string // last reveal state drawn to the ink canvas
}

function layout(l: Line, W: number, H: number, room: number, s: StyleSettings, g: CanvasRenderingContext2D, font: (size: number) => string) {
  const n = l.words.length
  const leading = tallScript(l.text) ? 1.35 : 1.04
  let size = H * (n <= 3 ? 0.16 : n <= 6 ? 0.128 : n <= 10 ? 0.102 : 0.086) * s.size
  const maxW = W * (n <= 3 ? 0.5 : 0.6)
  let rows: Omit<Word, 'row'>[][] = []
  for (let tries = 0; tries < 8; tries++) {
    g.font = font(size)
    const space = g.measureText(' ').width
    rows = [[]]
    let x = 0
    for (const w of l.words) {
      const ww = g.measureText(w.text).width
      if (x + ww > maxW && rows.at(-1)!.length) {
        rows.push([])
        x = 0
      }
      rows.at(-1)!.push({ text: w.text, x, y: 0, w: ww, start: w.start, end: w.end })
      x += ww + space
    }
    if (rows.length * size * leading < Math.min(H * 0.42, room * 0.84) && Math.max(...rows.map((r) => r.at(-1)!.x + r.at(-1)!.w)) < W * 0.86) break
    size *= 0.88
  }
  const lh = size * leading
  const bh = rows.length * lh
  const bw = Math.max(...rows.map((r) => r.at(-1)!.x + r.at(-1)!.w))
  const words: Word[] = []
  rows.forEach((row, ri) => {
    const rw = row.at(-1)!.x + row.at(-1)!.w
    row.forEach((p) => words.push({ ...p, x: isRtl(l.text) ? rw / 2 - p.x - p.w : p.x - rw / 2, y: (ri + 0.5) * lh - bh / 2, row: ri }))
  })
  return { size, lh, bw, bh, words, rowCount: rows.length }
}

export default function Paint({ lyrics, track, settings, palette, reduced }: StyleProps) {
  const { lines } = lyrics
  const active = useActiveIndex(lines)
  const cues = analyze(lyrics)
  const canvas = useRef<HTMLCanvasElement>(null)
  const inkEl = useRef<HTMLCanvasElement>(null)
  const plate = useRef<Plate | null>(null)
  const sheet = useRef<HTMLCanvasElement | null>(null)
  const dpr = useRef(1)
  const fontReady = useRef(false)
  const boxes = useRef<Box[]>([])
  const seed = useRef(Math.floor(Math.random() * 1e6))
  const picks = useMemo(() => paintSequence(palette, lines.map((_, i) => !!cues[i]?.chorus), seed.current), [palette, lines, cues])
  const italic = SERIFS.has(settings.font)
  const ink = settings.textColor === 'auto' ? null : settings.textColor
  const activeRef = useRef(active)
  activeRef.current = active

  // everything a new plate needs, rebuilt from the latest props each render
  const begin = useRef<(i: number, instant: boolean) => void>(() => {})
  begin.current = (i, instant) => {
    const c = canvas.current, el = inkEl.current, sh = sheet.current
    if (!c || !el || !sh || !fontReady.current) return
    const g = c.getContext('2d')!
    const W = c.width, H = c.height
    const old = plate.current
    // the line just sung is committed to the sheet in full before it recedes
    if (old) {
      g.save()
      g.translate(old.cx, old.cy)
      g.rotate(old.rot)
      g.globalCompositeOperation = 'multiply'
      g.globalAlpha = GHOST // ink recedes much faster than pigment, so old words never compete with the new line
      g.drawImage(old.ink, -old.ink.width / 2, -old.ink.height / 2)
      g.restore()
    }
    plate.current = null
    const ctx = el.getContext('2d')!
    ctx.clearRect(0, 0, el.width, el.height)
    const l = lines[i]
    if (!l || !l.words.length) {
      if (old) {
        g.globalAlpha = GLAZE
        g.drawImage(sh, 0, 0)
        g.globalAlpha = 1
      }
      return
    }
    const stack = canvasFamily(settings.font)
    const font = (size: number) => `${italic ? 'italic ' : ''}${settings.weight} ${size}px ${stack}`
    // lines are laid between the top bar and the player (and the caption, when there is one)
    const cs = getComputedStyle(c), px = (v: string) => (parseFloat(cs.getPropertyValue(v)) || 0) * dpr.current
    const top = px('--top-safe'), room = H - top - px('--bar-safe')
    const { size, lh, bw, bh, words, rowCount } = layout(l, W, H, room, settings, g, font)
    const r = rng(i * 7919 + seed.current)
    const pick = picks[i]
    const chorus = !!cues[i]?.chorus
    // place the line in free space; when the sheet is full, the old composition is washed back
    const gap = size * 0.35
    let at = placeBox(boxes.current, bw, bh, W, room, gap, seed.current + i * 31)
    const fresh = !at
    if (!at) {
      boxes.current = []
      at = placeBox([], bw, bh, W, room, gap, seed.current + i * 31)!
    }
    const [cx, y] = at
    boxes.current.push({ x0: cx - bw / 2, y0: y - bh / 2, x1: cx + bw / 2, y1: y + bh / 2 })
    const cy = y + top
    const rot = (r() - 0.5) * 0.035

    // the washes, in plate-local coordinates (block centred on 0,0)
    const grow = chorus ? 1.25 : 1
    const ox = (r() - 0.5) * size * 0.5, oy = (r() - 0.5) * size * 0.3
    const rx = (bw / 2 + size * 0.7) * grow, ry = (bh / 2 + size * 0.55) * grow
    const main = blob(ox, oy, rx, ry, i * 131 + 7)
    const mainLayers = glazes(main, ox, oy, reduced ? 24 : 34, i * 17 + 3)
    const side = r() < 0.5 ? -1 : 1
    const bx = ox + side * (bw * 0.32 + size * 0.2), by = oy + (r() - 0.5) * bh * 0.6
    const bl = blob(bx, by, bw * 0.26 + size * 0.5, bh * 0.45 + size * 0.45, i * 37 + 11, 9)
    const bleedLayers = glazes(bl, bx, by, reduced ? 14 : 20, i * 23 + 5, 0.45)
    const dots = Array.from({ length: 3 + Math.floor(r() * 5) }, (_, k) => {
      const a = r() * Math.PI * 2, d = 1.02 + r() * 0.25
      return path(blob(ox + Math.cos(a) * rx * d, oy + Math.sin(a) * ry * d, size * (0.015 + r() * 0.05), size * (0.015 + r() * 0.05), i * 53 + k, 7, 2))
    })

    // the ink: one canvas holding the whole line, revealed word by word
    const pad = Math.ceil(size * 0.6)
    const ic = document.createElement('canvas')
    ic.width = Math.ceil(bw + pad * 2)
    ic.height = Math.ceil(bh + pad * 2)
    const x = ic.getContext('2d')!
    x.translate(ic.width / 2, ic.height / 2)
    x.font = font(size)
    x.textBaseline = 'middle'
    const color = ink ?? pick.ink
    x.fillStyle = color
    // wet ink feathering into the fibres
    x.filter = `blur(${Math.max(1, size * 0.03)}px)`
    x.globalAlpha = 0.32
    for (const w of words) x.fillText(w.text, w.x, w.y)
    x.filter = 'none'
    x.globalAlpha = 0.94
    for (const w of words) x.fillText(w.text, w.x, w.y)
    // ink pools at the rim of each stroke
    x.globalAlpha = 0.5
    x.strokeStyle = `color-mix(in oklab, ${color} 60%, black)`
    x.lineWidth = Math.max(1, size * 0.01)
    for (const w of words) x.strokeText(w.text, w.x, w.y)
    // and skips the highest tooth of the paper
    x.setTransform(1, 0, 0, 1, 0, 0)
    x.globalCompositeOperation = 'destination-out'
    x.globalAlpha = 0.55
    x.fillStyle = x.createPattern(makePaper().peaks, 'repeat')!
    x.fillRect(0, 0, ic.width, ic.height)

    const rows = Array.from({ length: rowCount }, (_, ri) => {
      const ws = words.filter((w) => w.row === ri)
      const y = (ri + 0.5) * lh - bh / 2
      return { y0: ri === 0 ? -ic.height : y - lh / 2, y1: ri === rowCount - 1 ? ic.height : y + lh / 2, x1: ws.at(-1)!.x + ws.at(-1)!.w }
    })

    el.width = ic.width
    el.height = ic.height
    const d = dpr.current
    el.style.width = `${ic.width / d}px`
    el.style.height = `${ic.height / d}px`
    el.style.transform = `translate(${(cx - ic.width / 2) / d}px, ${(cy - ic.height / 2) / d}px) rotate(${rot}rad)`

    const all = [...mainLayers, ...bleedLayers]
    plate.current = {
      line: i,
      cx,
      cy,
      rot,
      t0: performance.now(),
      glaze: old ? (instant || reduced ? 1 : GLAZE_STEPS) : 0,
      glazeAlpha: instant || reduced ? (fresh ? FRESH : GLAZE) : 1 - Math.pow(1 - (fresh ? FRESH : GLAZE), 1 / GLAZE_STEPS),
      mask: document.createElement('canvas'),
      washes: [
        { color: pick.wash, layers: mainLayers.map(path), drawn: 0, delay: 0, alpha: chorus ? 0.046 : 0.042 },
        { color: pick.bleed, layers: bleedLayers.map(path), drawn: 0, delay: 260, alpha: 0.036 },
      ],
      edge: all.slice(mainLayers.length - 6, mainLayers.length).concat(all.slice(-3)).map(path),
      edgeDone: 0,
      dryAt: BLOOM_MS + 350,
      grain: path(mainLayers.at(-1)!),
      pick,
      dots,
      dotsDone: false,
      ink: ic,
      rows,
      words,
      size,
      pad,
      key: '',
    }
    if (instant) step(plate.current, Infinity, performance.now() + 1e6)
  }

  /** lays whatever is due of the current plate onto the sheet; returns nothing, draws incrementally */
  function step(P: Plate, t: number, now: number) {
    const c = canvas.current!, sh = sheet.current!
    const g = c.getContext('2d')!
    if (P.glaze > 0) {
      // the older plates recede a little at a time, like gesso drying over them
      g.globalAlpha = P.glazeAlpha
      g.drawImage(sh, 0, 0)
      g.globalAlpha = 1
      if (--P.glaze > 0) return
      P.t0 = Math.min(now, performance.now())
    }
    const age = reduced ? Infinity : now - P.t0
    g.save()
    g.translate(P.cx, P.cy)
    g.rotate(P.rot)
    g.globalCompositeOperation = 'multiply'
    for (const w of P.washes) {
      const k = Math.min(1, Math.max(0, (age - w.delay) / BLOOM_MS))
      const due = Math.round((1 - Math.pow(1 - k, 2.2)) * w.layers.length)
      if (w.drawn >= due) continue
      g.fillStyle = w.color
      g.globalAlpha = w.alpha
      while (w.drawn < due) g.fill(w.layers[w.drawn++])
    }
    if (!P.dotsDone && age > BLOOM_MS * 0.55) {
      g.fillStyle = P.pick.wash
      g.globalAlpha = 0.5
      for (const d of P.dots) g.fill(d)
      P.dotsDone = true
    }
    // drying: pigment settles into the tooth, then pools at the rim, one ring per frame
    if (age > P.dryAt && P.edgeDone === 0) {
      const pat = g.createPattern(tinted(makePaper().valleys, P.pick.wash), 'repeat')!
      pat.setTransform(g.getTransform().inverse())
      g.save()
      g.clip(P.grain)
      g.globalAlpha = 0.42
      g.fillStyle = pat
      g.fillRect(-c.width, -c.height, c.width * 2, c.height * 2)
      g.restore()
    }
    if (age > P.dryAt) {
      const due = reduced || !Number.isFinite(age) ? P.edge.length : Math.min(P.edge.length, Math.floor((age - P.dryAt) / 90) + 1)
      g.strokeStyle = `color-mix(in oklab, ${P.pick.wash} 70%, ${P.pick.ink})`
      g.lineJoin = 'round'
      while (P.edgeDone < due) {
        // only the inner half of a wide stroke shows: a soft band of pigment just inside the rim
        const e = P.edge[P.edgeDone++]
        g.save()
        g.clip(e)
        g.globalAlpha = 0.07
        g.lineWidth = P.size * (0.05 + (P.edgeDone % 3) * 0.025)
        g.stroke(e)
        g.globalAlpha = 0.1
        g.lineWidth = P.size * 0.012
        g.stroke(e)
        g.restore()
      }
    }
    g.restore()
    reveal(P, t)
  }

  /** draws the sung part of the line on the small ink canvas, with a soft wet leading edge */
  function reveal(P: Plate, t: number) {
    const el = inkEl.current
    if (!el) return
    const ps = P.words.map((w) => {
      if (reduced || !Number.isFinite(t)) return t >= w.start ? 1 : 0
      const dur = Math.min(700, Math.max(180, w.end - w.start))
      return Math.min(1, Math.max(0, (t - w.start + 40) / dur))
    })
    const key = ps.map((p) => Math.round(p * 60)).join()
    if (key === P.key) return
    P.key = key
    const x = el.getContext('2d')!
    const W2 = el.width / 2, H2 = el.height / 2
    x.globalCompositeOperation = 'source-over'
    x.clearRect(0, 0, el.width, el.height)
    x.drawImage(P.ink, 0, 0)
    x.globalCompositeOperation = 'destination-in'
    x.save()
    x.translate(W2, H2)
    const feather = P.size * 0.45
    const mask = new Path2D()
    let lead: { x: number; y0: number; y1: number } | null = null
    const rtl = isRtl(P.words.map((w) => w.text).join(' ')) // the ink runs the way the line is read
    for (let ri = 0; ri < P.rows.length; ri++) {
      const row = P.rows[ri]
      const ws = P.words.flatMap((w, k) => (w.row === ri ? [[w, ps[k]] as const] : []))
      if (ws.every(([, p]) => p >= 1)) {
        mask.rect(-W2, row.y0, el.width, row.y1 - row.y0)
        continue
      }
      const live = ws.filter(([, p]) => p > 0).at(-1)
      if (!live) continue
      const edge = live[0].x + live[0].w * (rtl ? 1 - live[1] : live[1])
      mask.rect(rtl ? edge : -W2, row.y0, rtl ? W2 - edge : edge + W2, row.y1 - row.y0)
      if (!reduced) lead = { x: edge, y0: row.y0, y1: row.y1 }
    }
    if (lead) {
      // the feather has to be part of the same mask, or destination-in would erase what came before
      const m = P.mask
      if (m.width !== el.width || m.height !== el.height) (m.width = el.width), (m.height = el.height)
      const mg = m.getContext('2d')!
      mg.setTransform(1, 0, 0, 1, W2, H2)
      mg.clearRect(-W2, -H2, el.width, el.height)
      mg.fillStyle = '#000'
      mg.fill(mask)
      const grad = mg.createLinearGradient(lead.x, 0, lead.x + (rtl ? -feather : feather), 0)
      grad.addColorStop(0, 'rgba(0,0,0,1)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      mg.fillStyle = grad
      mg.fillRect(rtl ? lead.x - feather : lead.x, lead.y0, feather, lead.y1 - lead.y0)
      x.restore()
      x.drawImage(m, 0, 0)
    } else {
      x.fill(mask)
      x.restore()
    }
    x.globalCompositeOperation = 'source-over'
  }

  useEffect(() => {
    const c = canvas.current!
    const fit = () => {
      const r = c.getBoundingClientRect()
      // the low profile paints at 1x: watercolour has no hard detail to lose
      dpr.current = frameCap() ? 1 : Math.min(1.5, devicePixelRatio)
      c.width = Math.max(1, Math.round(r.width * dpr.current))
      c.height = Math.max(1, Math.round(r.height * dpr.current))
      sheet.current = makeSheet(c.width, c.height, makePaper())
      c.getContext('2d')!.drawImage(sheet.current, 0, 0)
      plate.current = null
      boxes.current = []
      begin.current(activeRef.current, true)
    }
    fit()
    addEventListener('resize', fit)
    fontReady.current = false
    const stack = canvasFamily(settings.font)
    void document.fonts.load(`${italic ? 'italic ' : ''}${settings.weight} 80px ${stack}`).then(() => {
      fontReady.current = true
      fit()
    })
    return () => removeEventListener('resize', fit)
  }, [settings.font, settings.weight, settings.size, italic])

  useEffect(() => {
    begin.current(active, false)
  }, [active, lines])

  useFrame((t) => {
    const P = plate.current
    // a last frame can land after the canvases unmount on a style switch
    if (!P || !fontReady.current || !canvas.current || !sheet.current || !inkEl.current) return
    step(P, t, performance.now())
  })

  const label = lines[active]?.text ?? 'blank sheet'
  return (
    <div className="paint wc" style={baseVars(settings, palette)}>
      <canvas ref={canvas} className="wc-sheet" role="img" aria-label={label} />
      <canvas ref={inkEl} className="wc-ink" aria-hidden="true" />
      <div className="wc-caption" aria-hidden="true">
        <span className="wc-title">{track.title}</span>
        {track.artist && <span className="wc-artist">{track.artist}</span>}
        <span className="wc-plate">{active >= 0 ? `plate ${active + 1} of ${lines.length}` : 'watercolour on cotton paper'}</span>
      </div>
    </div>
  )
}
