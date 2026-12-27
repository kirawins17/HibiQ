import { FONT, type P, type Twig } from './branches-geo'
import { graphemes, isRtl } from './textWidth'

/**
 * Canvas painter for Branches. A twig is painted live only while something on it is moving (the
 * branch growing out, leaves sprouting, the bush swelling). Once it settles it is baked into a
 * sprite and from then on costs one drawImage. Words are sprites too, so the glow is blurred once.
 */

/** CSS-style cubic-bezier easing */
export function bezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let u = x
    for (let i = 0; i < 6; i++) {
      const f = ((ax * u + bx) * u + cx) * u - x
      const d = (3 * ax * u + 2 * bx) * u + cx
      if (Math.abs(f) < 1e-4 || !d) break
      u -= f / d
    }
    u = Math.min(1, Math.max(0, u))
    return ((ay * u + by) * u + cy) * u
  }
}
const easeOut = bezier(0, 0, 0.58, 1)
export const ease = bezier(0.25, 0.1, 0.25, 1)
const spring = bezier(0.34, 1.56, 0.64, 1)
const spring2 = bezier(0.22, 1.3, 0.36, 1)
const curlEase = bezier(0.22, 1, 0.36, 1)
export const prog = (age: number, delay: number, dur: number) => Math.min(1, Math.max(0, (age - delay) / dur))

/** world -> device: x * S + tx, y * S + ty */
export interface View { S: number; tx: number; ty: number }

export interface Look {
  fills: [string, string, string]
  edge: string
  text: string
  glow: string
  glowPx: number // css px of the glow on the line being sung
  weight: number
  cur: number // weight of the line being sung
  stack: string
  lean: boolean // weaker machines grow every second leaf
}

/** Settled times (ms after the state begins) after which a twig stops moving. */
export const LEAFY_DONE = 1600
export const BUSHY_DONE = 2500

let leafPath: Path2D | undefined
const LEAF = () => (leafPath ??= new Path2D('M 0 0 Q 8 -9 22 0 Q 9 9 0 0 Z M 2 0 L 19 0'))

/** cold bark tile from the CC0 photo; the patterns are anchored in world space like the SVG ones were */
export interface Bark { v: CanvasPattern; h: CanvasPattern }
export function barkPatterns(img: HTMLImageElement, g: CanvasRenderingContext2D): Bark | null {
  const tile = (size: number) => {
    const c = document.createElement('canvas')
    c.width = c.height = size * 2
    c.getContext('2d')!.drawImage(img, 0, 0, size * 2, size * 2)
    return c
  }
  const v = g.createPattern(tile(220), 'repeat')
  const h = g.createPattern(tile(160), 'repeat')
  if (!v || !h) return null
  v.setTransform(new DOMMatrix().scale(0.5))
  h.setTransform(new DOMMatrix().rotate(90).scale(0.5))
  return { v, h }
}

interface Paths { shape: Path2D; stub?: Path2D; forks: Path2D[] }
const paths = new WeakMap<Twig, Paths>()
const pathsOf = (tw: Twig): Paths => {
  let p = paths.get(tw)
  if (!p) paths.set(tw, (p = { shape: new Path2D(tw.shape), stub: tw.stub ? new Path2D(tw.stub) : undefined, forks: tw.forks.map((f) => new Path2D(f.d)) }))
  return p
}

const setM = (g: CanvasRenderingContext2D, V: View) => g.setTransform(V.S, 0, 0, V.S, V.tx, V.ty)

function leaf(g: CanvasRenderingContext2D, V: View, x: number, y: number, a: number, sc: number, ox: number, stroke: boolean) {
  const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), q = ox * (1 - sc)
  g.setTransform(V.S * c * sc, V.S * s * sc, -V.S * s * sc, V.S * c * sc, V.S * (x + c * q) + V.tx, V.S * (y + s * q) + V.ty)
  g.fill(LEAF())
  if (stroke) g.stroke(LEAF())
}

export interface Anim {
  grow: number // 0-1, the branch shooting out
  leafAge: number // ms since the leaves began sprouting, -1 before
  bushAge: number // ms since the line was sung, -1 before
  alpha: number
}
/** a fully settled twig, for baking: `bushy` picks the finished-line look */
export const settled = (bushy: boolean): Anim => ({ grow: 1, leafAge: 1e9, bushAge: bushy ? 1e9 : -1, alpha: 1 })

/** the points of a polyline up to fraction f of its length, from either end */
function upTo(pts: P[], f: number, fromEnd: boolean): P[] {
  const a = fromEnd ? [...pts].reverse() : pts
  let total = 0
  const cum = a.map((p, i) => (total += i ? Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) : 0))
  const lim = total * f
  const out: P[] = []
  for (let i = 0; i < a.length && cum[i] <= lim; i++) out.push(a[i])
  return out
}

function revealClip(tw: Twig, grow: number): Path2D {
  const stub = tw.stubPts
  const sg = stub ? Math.min(1, grow * 3) : 1
  const rg = stub ? Math.max(0, (grow - 0.33) / 0.67) : grow
  const clip = new Path2D()
  const disc = (p: P) => (clip.moveTo(p[0] + 60, p[1]), clip.arc(p[0], p[1], 60, 0, Math.PI * 2))
  if (stub && sg > 0) upTo(stub, sg, false).forEach(disc)
  if (rg > 0) upTo(tw.guide, rg, tw.grow === -1).forEach(disc)
  return clip
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Paint one twig (branch, side twigs, curl, leaves and, once sung, the bush) in its current state. */
export function paintTwig(g: CanvasRenderingContext2D, V: View, tw: Twig, an: Anim, look: Look, bark: Bark | null, bush = true) {
  const P = pathsOf(tw)
  const { grow, leafAge, bushAge } = an
  const keep = (n: number) => !look.lean || n % 2 === 0
  const bushy = bushAge >= 0
  const barkFill = bark?.h ?? '#6b4a2e'
  g.lineJoin = 'round'
  g.lineCap = 'round'
  // the body: the limb and its stub, revealed as it grows
  g.save()
  g.globalAlpha = an.alpha
  if (grow < 1) {
    setM(g, V)
    g.clip(revealClip(tw, grow))
  }
  setM(g, V)
  g.fillStyle = barkFill
  g.strokeStyle = 'rgba(12,7,4,.55)'
  g.lineWidth = 1.4
  // outlines first, so the stub and the run it carries read as one piece of wood
  for (const p of [P.stub, P.shape]) if (p) g.stroke(p)
  for (const p of [P.stub, P.shape]) if (p) g.fill(p)
  g.restore()
  if (grow < 1 || leafAge < 0) return
  // side twigs fade in, each with its leaves
  g.strokeStyle = look.edge
  g.lineWidth = 0.8
  tw.forks.forEach((f, q) => {
    const fo = easeOut(prog(leafAge, q * 120, 700)) * an.alpha
    if (fo <= 0.003) return
    g.globalAlpha = fo
    setM(g, V)
    g.fillStyle = barkFill
    g.strokeStyle = 'rgba(12,7,4,.55)'
    g.lineWidth = 1.4
    g.fill(P.forks[q])
    g.stroke(P.forks[q])
    g.strokeStyle = look.edge
    g.lineWidth = 0.8
    const sc = (s: number) => lerp(0.15, s, spring(prog(leafAge, 0, 900)))
    const op = easeOut(prog(leafAge, 0, 600)) * 0.92
    g.globalAlpha = fo * op
    let c = -1
    f.leaves.forEach(([x, y, a, s, ci], n) => {
      if (!keep(n)) return
      if (ci !== c) g.fillStyle = look.fills[(c = ci)]
      leaf(g, V, x, y, a, bushy ? s * (1 + 0.35 * spring(prog(bushAge, 0, 900))) : sc(s), 0, true)
    })
  })
  // the curl at the tip draws itself
  const cp = curlEase(prog(leafAge, 200, 900))
  if (cp > 0) {
    g.globalAlpha = an.alpha
    setM(g, V)
    g.strokeStyle = '#7a5638'
    g.lineWidth = tw.sub ? 1.4 : 2
    const f = cp * (tw.curl.length - 1), n = Math.floor(f)
    g.beginPath()
    tw.curl.slice(0, n + 1).forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])))
    if (n < tw.curl.length - 1) {
      const a = tw.curl[n], b = tw.curl[n + 1]
      g.lineTo(lerp(a[0], b[0], f - n), lerp(a[1], b[1], f - n))
    }
    g.stroke()
  }
  // leaves along the branch
  g.strokeStyle = look.edge
  g.lineWidth = 0.8
  let c = -1
  tw.leaves.forEach(([x, y, a, s, ci, d], n) => {
    if (!keep(n)) return
    const op = easeOut(prog(leafAge, d * 500, 600)) * 0.9 * an.alpha
    if (op <= 0.003) return
    const sc = bushy ? s * (1 + 0.35 * spring(prog(bushAge, d * 500, 900))) : lerp(0.15, s, spring(prog(leafAge, d * 500, 900)))
    g.globalAlpha = op
    if (ci !== c) g.fillStyle = look.fills[(c = ci)]
    leaf(g, V, x, y, a, sc, 0, true)
  })
  // the bush swells over the words once the line is sung
  if (bush && bushy) {
    c = -1
    tw.bush.forEach(([x, y, a, s, ci, d], n) => {
      if (!keep(n)) return
      const op = easeOut(prog(bushAge, d * 900, 900)) * 0.96 * an.alpha
      if (op <= 0.003) return
      g.globalAlpha = op
      if (ci !== c) g.fillStyle = look.fills[(c = ci)]
      leaf(g, V, x, y, a, s * spring2(prog(bushAge, d * 900, 1400)), 11, false)
    })
  }
  g.globalAlpha = 1
}

// ---- words along the branch ----

interface Glyph { ch: string; x: number; y: number; a: number; w: number }
export interface Word { glyphs: Glyph[]; size: number; box: [number, number, number, number] }

/** lay a twig's words out along its guide, like SVG textPath at 5% */
export function layoutWords(g: CanvasRenderingContext2D, tw: Twig, texts: string[], look: Look, weight: number): Word[] {
  const font = (px: number) => (g.font = `${weight} ${px}px ${look.stack}`)
  // walk the line the glyph baselines actually sit on (the guide lifted clear of the bark), so
  // spacing stays even on bends instead of crowding on the inside of a curve
  const line = tw.guide.map((p, i): P => {
    const a = tw.guide[Math.max(0, i - 1)], b = tw.guide[Math.min(tw.guide.length - 1, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1
    return [p[0] + (dy / n) * tw.lift[i], p[1] - (dx / n) * tw.lift[i]]
  })
  const cum = [0]
  line.forEach((p, i) => i && cum.push(cum[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])))
  const L = cum.at(-1)!
  const at = (s: number): [number, number, number] | null => {
    if (s < 0 || s > L) return null
    let i = 1
    while (i < cum.length - 1 && cum[i] < s) i++
    const a = line[i - 1], b = line[i], f = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), Math.atan2(b[1] - a[1], b[0] - a[0])]
  }
  const full = texts.join(' ')
  // from the tip's end 5% in, from the trunk's end clear of the bark
  const from = tw.grow === 1 ? tw.pad : L * 0.05
  const room = L - from - (tw.grow === 1 ? 8 : tw.pad)
  font(FONT)
  const gapEm = 0.1 // Fraunces' word space is tight on a curve
  const size = FONT * Math.min(1, room / (g.measureText(full).width + gapEm * FONT * (texts.length - 1)))
  font(size)
  const gap = size * gapEm
  const out: Word[] = []
  // right to left: the same places counted from the other end, each word in one piece (its letters join)
  const rtl = isRtl(full), whole = g.measureText(full).width + gap * (texts.length - 1)
  let before = ''
  texts.forEach((word, n) => {
    const glyphs: Glyph[] = []
    let x1 = g.measureText(before).width + gap * n
    let part = before
    for (const ch of rtl ? [word] : graphemes(word)) {
      // advance from prefix widths, so kerning is part of every glyph's slot
      part += ch
      const x0 = x1
      x1 = g.measureText(part).width + gap * n
      const mid = (x0 + x1) / 2, p = at(from + (rtl ? whole - mid : mid))
      if (p) glyphs.push({ ch, x: p[0], y: p[1], a: p[2], w: x1 - x0 })
    }
    before += word + ' '
    const m = FONT * 1.3
    const xs = glyphs.map((q) => q.x), ys = glyphs.map((q) => q.y)
    out.push({ glyphs, size, box: glyphs.length ? [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m] : [0, 0, 1, 1] })
  })
  return out
}

/** paint one word (with the glow of the line being sung) in world space; callers bake it once */
export function paintWord(g: CanvasRenderingContext2D, V: View, w: Word, look: Look, weight: number) {
  g.font = `${weight} ${w.size}px ${look.stack}`
  g.textBaseline = 'alphabetic'
  g.fillStyle = look.text
  if (look.glowPx > 0) {
    g.shadowColor = look.glow
    g.shadowBlur = look.glowPx * V.S
  }
  for (const q of w.glyphs) {
    const c = Math.cos(q.a), s = Math.sin(q.a)
    g.setTransform(V.S * c, V.S * s, -V.S * s, V.S * c, V.S * q.x + V.tx, V.S * q.y + V.ty)
    g.fillText(q.ch, -q.w / 2, 0)
  }
  g.shadowBlur = 0
  g.shadowColor = 'transparent'
}

// ---- trunk ----

export function paintTrunk(g: CanvasRenderingContext2D, V: View, trunk: { body: Path2D; roots: Path2D[] }, bark: Bark | null) {
  setM(g, V)
  g.lineJoin = 'round'
  g.fillStyle = bark?.v ?? '#6b4a2e'
  g.strokeStyle = 'rgba(12,7,4,.55)'
  g.lineWidth = 2
  for (const p of [...trunk.roots, trunk.body]) {
    g.fill(p)
    g.stroke(p)
  }
}
