import { isRtl } from '../textWidth'
import { OPEN_MS, rng, typed, typedAt, type Garden, type Plant } from './grow'
import type { Ground } from './grounds'

/** Type Garden's brush: flat shapes, one colour each. Vines behind, then the words, then the vines in front. */
export interface Air {
  /** lyric time, and the wall clock the swaying follows */
  t: number
  now: number
  reduced: boolean
  font: string
  ground: Ground
  /** 0..1 push from the bass */
  beat: number
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))
const outCubic = (v: number) => 1 - (1 - v) ** 3
const overshoot = (v: number) => 1 + 2.2 * (v - 1) ** 3 + 1.2 * (v - 1) ** 2

// ---- shapes, drawn once in a unit square and reused

/** a pointed leaf from 0,0 along x, one long */
const LEAF = () => {
  const p = new Path2D()
  p.moveTo(0, 0)
  p.bezierCurveTo(0.22, -0.3, 0.62, -0.28, 1, 0)
  p.bezierCurveTo(0.66, 0.16, 0.26, 0.24, 0, 0)
  return p
}
let leaf: Path2D | null = null

interface Head { body: Path2D; lines: { pts: number[]; from: number; to: number }[] }
const heads = new Map<number, Head>()
/** one rose, radius 1: a soft lobed blob, and the pen lines that turn it into petals */
function head(seed: number): Head {
  const kept = heads.get(seed)
  if (kept) return kept
  const r = rng(seed)
  const body = new Path2D()
  const lobes = 6 + Math.floor(r() * 2), turn = r() * 6.28
  const size = Array.from({ length: lobes }, () => 0.9 + r() * 0.16)
  const at = (k: number, d: number): [number, number] => {
    const a = turn + (k / lobes) * Math.PI * 2, m = size[((Math.floor(k) % lobes) + lobes) % lobes] * d
    return [Math.cos(a) * m, Math.sin(a) * m * 0.84]
  }
  // each lobe is a round bulge between two shallow notches
  body.moveTo(...at(-0.5, 0.87))
  for (let k = 0; k < lobes; k++) body.bezierCurveTo(...at(k - 0.34, 1.12), ...at(k + 0.34, 1.12), ...at(k + 0.5, 0.87))
  body.closePath()

  const lines: Head['lines'] = []
  const spiral: number[] = [], a0 = r() * 6.28, way = r() < 0.5 ? -1 : 1
  for (let i = 0; i <= 64; i++) {
    const u = i / 64, a = a0 + way * u * Math.PI * 4.5, d = 0.05 + 0.43 * u ** 0.85
    spiral.push(Math.cos(a) * d, Math.sin(a) * d * 0.78 - 0.13)
  }
  lines.push({ pts: spiral, from: 0.15, to: 0.8 })
  const wave = (n: number, f: (u: number) => [number, number]) => Array.from({ length: n + 1 }, (_, i) => f(i / n)).flat()
  // the two petals that fold away from the heart, left and right
  lines.push({ pts: wave(16, (u) => [-0.12 - u * 0.68, 0.02 - Math.sin(u * 3.6) * 0.13]), from: 0.5, to: 0.95 })
  lines.push({ pts: wave(16, (u) => [0.1 + u * 0.7, 0.04 - Math.sin(u * 3.9 + 0.2) * 0.14]), from: 0.5, to: 0.95 })
  // the cup under the heart, and the frill under the cup
  lines.push({ pts: wave(20, (u) => [Math.cos(Math.PI * (1 - u)) * 0.62, 0.1 + Math.sin(Math.PI * u) * 0.36]), from: 0.55, to: 0.95 })
  lines.push({ pts: wave(30, (u) => [-0.58 + u * 1.16, 0.5 + Math.sin(Math.PI * u) * 0.1 + Math.abs(Math.sin(u * Math.PI * 3)) * 0.13]), from: 0.65, to: 1 })
  const made = { body, lines }
  if (heads.size > 60) heads.clear()
  heads.set(seed, made)
  return made
}

function rose(g: CanvasRenderingContext2D, x: number, y: number, R: number, lean: number, open: number, seed: number, c: Ground) {
  const h = head(seed)
  const k = overshoot(clamp(open * 1.25))
  g.save()
  g.translate(x, y)
  g.rotate(lean)
  // a bud is narrow; it widens as it opens
  g.scale(R * Math.max(0.01, k) * (0.62 + 0.38 * clamp(open * 1.4)), R * Math.max(0.01, k))
  g.fillStyle = c.rose
  g.fill(h.body)
  g.strokeStyle = c.petal
  g.lineWidth = 0.05
  for (const l of h.lines) {
    const n = Math.floor((l.pts.length / 2) * clamp((open - l.from) / (l.to - l.from)))
    if (n < 2) continue
    g.beginPath()
    g.moveTo(l.pts[0], l.pts[1])
    for (let i = 1; i < n; i++) g.lineTo(l.pts[i * 2], l.pts[i * 2 + 1])
    g.stroke()
  }
  g.restore()
}

/** how far a plant has grown, 0..1, then how far its rose is open */
function growth(p: Plant, a: Air, fade: number): [number, number] {
  if (a.reduced) return a.t >= p.t0 ? [1, 1] : [0, 0]
  const g = outCubic(clamp((a.t - p.t0) / p.dur)) * (1 - fade)
  return [g, clamp((a.t - p.t0 - p.dur * 0.75) / OPEN_MS) * (1 - fade)]
}

/** the stem where the air has moved it: still at the root, freest at the tip */
const moved = new Float32Array(256)
function sway(p: Plant, fs: number, a: Air) {
  const n = p.pts.length / 2, ph = p.seed % 628 / 100
  const amp = a.reduced ? 0 : fs * (p.kind === 'weaver' ? 0.008 : 0.03) * (1 + a.beat * 0.9)
  const w = Math.sin(a.now / 1500 + ph), w2 = Math.sin(a.now / 1050 + ph * 2)
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), k = u * u * amp
    moved[i * 2] = p.pts[i * 2] + w * k + Math.sin(a.now / 900 + ph + u * 5) * k * 0.3
    moved[i * 2 + 1] = p.pts[i * 2 + 1] + w2 * k * 0.5
  }
  return w
}

function plant(g: CanvasRenderingContext2D, p: Plant, unit: number, a: Air, front: 0 | 1, fade: number) {
  const [grown] = growth(p, a, fade)
  if (grown <= 0) return
  sway(p, unit, a)
  const n = p.pts.length / 2, reach = grown * (n - 1), last = Math.floor(reach), rest = reach - last
  const X = (i: number) => moved[i * 2], Y = (i: number) => moved[i * 2 + 1]
  g.strokeStyle = a.ground.vine
  g.lineWidth = Math.max(1.4, unit * 0.032)
  g.beginPath()
  let pen = false
  for (let i = 0; i <= last; i++) {
    if (p.front[i] !== front) {
      if (pen) g.lineTo(X(i), Y(i)) // meet the other layer exactly, so the stem never shows a seam
      pen = false
      continue
    }
    if (!pen) g.moveTo(X(i), Y(i))
    else g.lineTo(X(i), Y(i))
    pen = true
  }
  if (pen && rest > 0 && last < n - 1) g.lineTo(X(last) + (X(last + 1) - X(last)) * rest, Y(last) + (Y(last + 1) - Y(last)) * rest)
  for (const i of p.thorns) {
    if (i >= last || p.front[i] !== front) continue
    const d = Math.atan2(Y(i + 1) - Y(i), X(i + 1) - X(i)) + (i % 2 ? 1 : -1)
    g.moveTo(X(i), Y(i))
    g.lineTo(X(i) + Math.cos(d) * unit * 0.065, Y(i) + Math.sin(d) * unit * 0.065)
  }
  g.stroke()
  leaf ??= LEAF()
  p.leaves.forEach((l, k) => {
    const i = Math.min(l.at, n - 1)
    if (p.front[i] !== front) return
    const s = a.reduced ? 1 : overshoot(clamp((reach - i + (i === n - 1 ? 0.9 : 0)) / (n * 0.22)))
    if (s <= 0.02 || reach < i - 0.9) return
    const j = Math.max(1, i)
    const dir = Math.atan2(Y(j) - Y(j - 1), X(j) - X(j - 1))
    const flutter = a.reduced ? 0 : Math.sin(a.now / 800 + k * 2 + p.seed) * 0.06
    g.save()
    g.translate(X(i), Y(i))
    g.rotate(dir + l.side * l.turn + flutter)
    g.scale(l.size * s, l.size * s * (l.side < 0 ? -1 : 1))
    g.fillStyle = a.ground.vine
    g.fill(leaf!)
    g.strokeStyle = a.ground.ground
    g.lineWidth = 0.035
    g.beginPath()
    g.moveTo(0.14, -0.01)
    g.quadraticCurveTo(0.5, -0.06, 0.84, -0.015)
    g.stroke()
    g.restore()
  })
}

function butterfly(g: CanvasRenderingContext2D, gd: Garden, a: Air, seed: number) {
  const s = gd.unit * 0.085, t = a.now / 1000 + (seed % 100)
  const row = gd.rows[0]
  const x = row.x + row.w * (0.5 + 0.46 * Math.sin(t * 0.31)), y = Math.max(gd.box.y + s * 2, row.y - gd.fs * (0.95 + 0.2 * Math.sin(t * 0.83) + 0.05 * Math.sin(t * 2.9)))
  const flap = 0.35 + 0.65 * Math.abs(Math.sin(t * 7))
  g.save()
  g.translate(x, y)
  g.rotate(Math.cos(t * 0.31) * 0.4)
  for (const side of [-1, 1]) {
    g.save()
    g.scale(side * flap, 1)
    g.fillStyle = a.ground.ink
    g.beginPath()
    g.ellipse(s * 0.62, -s * 0.3, s * 0.66, s * 0.48, -0.5, 0, 7)
    g.ellipse(s * 0.46, s * 0.4, s * 0.42, s * 0.36, 0.5, 0, 7)
    g.fill()
    g.fillStyle = a.ground.rose
    g.beginPath()
    g.ellipse(s * 0.7, -s * 0.32, s * 0.26, s * 0.18, -0.5, 0, 7)
    g.fill()
    g.restore()
  }
  g.strokeStyle = a.ground.vine
  g.lineWidth = s * 0.2
  g.beginPath()
  g.moveTo(0, -s * 0.6)
  g.lineTo(0, s * 0.6)
  g.stroke()
  g.restore()
}

/** one line's garden. `fade` 0..1 takes it away again: the vines draw back as the words go */
export function paintGarden(g: CanvasRenderingContext2D, gd: Garden, a: Air, fade: number) {
  if (fade >= 1) return
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // the words leave first, so the next line never has to be read through them
  const words = clamp(1 - fade * 3.4)
  const flowers = a.reduced ? 1 - fade : clamp((1 - fade) * 1.6)
  g.globalAlpha = flowers
  for (const p of gd.plants) plant(g, p, gd.unit, a, 0, fade)
  g.globalAlpha = words
  g.font = a.font
  g.fillStyle = a.ground.ink
  g.textBaseline = 'alphabetic'
  let caret: [number, number, number] | null = null
  if (words > 0) {
    for (const row of gd.rows) {
      for (const w of row.words) {
        const n = a.reduced ? (a.t >= w.start - 40 ? w.letters.length : 0) : typed(w, a.t)
        if (!n) continue
        const s = n === w.letters.length ? w.text : w.letters.slice(0, n).join('')
        const wide = n === w.letters.length ? w.w : g.measureText(s).width, rtl = isRtl(w.text)
        g.fillText(s, rtl ? w.x + w.w - wide : w.x, row.y)
        caret = [rtl ? w.x + w.w - wide - gd.fs * 0.07 : w.x + wide + gd.fs * 0.07, row.y, typedAt(w, n - 1)]
      }
    }
  }
  g.globalAlpha = flowers
  for (const p of gd.plants) plant(g, p, gd.unit, a, 1, fade)
  for (const p of gd.plants) {
    if (!p.R) continue
    const open = growth(p, a, fade)[1]
    if (open <= 0) continue
    const w = sway(p, gd.unit, a), n = p.pts.length
    rose(g, moved[n - 2], moved[n - 1], p.R, p.lean + (a.reduced ? 0 : w * 0.05), open, p.seed, a.ground)
  }
  if (!a.reduced && fade === 0) {
    if (caret && a.t < gd.end + 1500 && (a.t - caret[2] < 450 || Math.floor(a.now / 530) % 2 === 0)) {
      g.globalAlpha = words
      g.fillStyle = a.ground.ink
      g.fillRect(caret[0], caret[1] - gd.fs * 0.74, Math.max(1.5, gd.fs * 0.022), gd.fs * 0.86)
    }
    g.globalAlpha = 1
    butterfly(g, gd, a, gd.plants[0]?.seed ?? 1)
  }
  g.globalAlpha = 1
}
