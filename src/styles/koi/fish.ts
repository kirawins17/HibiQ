// Koi: anatomy, colour patterns and drawing.
// Each fish's body is baked once into a flat "skin" texture (scale mesh, kohaku/sanke/showa style
// patterns with feathered edges, flank shading, gill, eyes). Every frame the skin is laid along the
// bending spine as thin strips, so the body flexes while the detail stays crisp and cheap. Fins and
// tail are translucent sprites with fin rays and a soft edge; the tail flexes in four slices.
import { clamp, rng } from './util'

export type Breed = 'kohaku' | 'sanke' | 'showa' | 'tancho' | 'ogon' | 'platinum' | 'asagi' | 'chagoi' | 'butterfly' | 'catfish'
type RGB = [number, number, number]
interface Blot {
  c0: RGB // centre colour
  c1: RGB // body colour
  /** lobes: along u, across (-1..1 of the half width), radius along, radius across (fractions of the body length), turn */
  lobes: number[]
}
export interface Fish {
  breed: Breed
  L: number // body length in px
  base: RGB
  spec: Blot[]
  seed: number
  tex: HTMLCanvasElement
  texS: number // skin pixels per body pixel
  finLen: number
  deep: boolean
  x: number
  y: number
  h: number // heading
  w: number // turn rate, rad/s
  v: number // speed px/s
  turn: number // wander bias
  phase: number
  /** 0 cruising .. 1 racing for food */
  rush: number
  /** this fish's own top-speed factor when racing */
  rk: number
  bite: number // seconds until it can take another pellet
  wagPh: number
  tailPh: number
  finPh: number
  finSw: number // pectoral fins: follow-through lag
  tailLag: number // tail: follow-through lag
  /** spine joints, x/y interleaved, head first */
  sp: Float64Array
  /** direction of each segment (joint k-1 -> k) */
  sa: Float64Array
  /** some fish wander off the edge of the frame and come back later */
  roam: boolean
  mode: 'pond' | 'leaving' | 'away' | 'entering'
  timer: number
  goal: [number, number]
  /** when this fish last left a wake ring */
  wakeAt: number
}

export const N = 14 // spine points
export const BEND = 0.27 // the most one joint may bend, so the body can curve but never kink or fold through itself
const HEAD = 0.075 // the snout reaches this far (of the length) ahead of the first joint
const SKIN = 1.3 // skin texels per px

export const BREEDS: Breed[] = ['kohaku', 'sanke', 'showa', 'tancho', 'ogon', 'kohaku', 'platinum', 'asagi', 'chagoi', 'butterfly', 'sanke', 'catfish', 'catfish', 'showa', 'butterfly', 'kohaku', 'asagi',
  'kohaku', 'ogon', 'sanke', 'tancho']
export const JUVENILE = new Set([17, 18, 19, 20]) // the last few are this year's small fry (21 fish in all, +31%)

const css = (c: RGB, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t].map(Math.round) as RGB

/** an eye: lighter iris ring, dark pupil, one small specular glint (32 px, iris radius 15) */
const eyes = new Map<string, HTMLCanvasElement>()
function eye(iris: string) {
  let d = eyes.get(iris)
  if (!d) {
    d = document.createElement('canvas')
    d.width = d.height = 32
    const q = d.getContext('2d')!
    q.fillStyle = iris
    q.beginPath()
    q.arc(16, 16, 15, 0, Math.PI * 2)
    q.fill()
    q.fillStyle = '#0b0908'
    q.beginPath()
    q.arc(16, 16, 10.2, 0, Math.PI * 2)
    q.fill()
    q.fillStyle = 'rgba(255,255,255,0.75)'
    q.beginPath()
    q.arc(19.5, 12.5, 3.2, 0, Math.PI * 2)
    q.fill()
    eyes.set(iris, d)
  }
  return d
}

/** half-width of the body at u (0 head .. 1 tail root), as a fraction of length */
function width(u: number, cat: boolean) {
  if (cat) return 0.15 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.75 + 0.2)), 0.55) * (1 - u * 0.35)
  // koi: a rounded blunt head that swells to the deepest point 30% of the way back, then a long taper to a slim tail stem
  if (u < 0.3) return 0.14 * (0.46 + 0.54 * Math.sin((u / 0.3) * (Math.PI / 2)))
  const t = (u - 0.3) / 0.7
  return 0.14 * (0.3 + 0.7 * Math.pow(Math.cos(t * (Math.PI / 2)), 1.15))
}
const WK = Float64Array.from({ length: N }, (_, k) => width(k / (N - 1), false))
const WC = Float64Array.from({ length: N }, (_, k) => width(k / (N - 1), true))
/** half-width including the rounded snout ahead of the head joint (u < 0) */
const hwAt = (u: number, cat: boolean) => (u < 0 ? width(0, cat) * Math.sqrt(Math.max(0, 1 - (u / HEAD) ** 2)) : width(u, cat))

// scratch outline, reused by every fish every frame
const Lx = new Float64Array(N), Ly = new Float64Array(N), Rx = new Float64Array(N), Ry = new Float64Array(N)

export function layOut(f: Fish, x: number, y: number, h: number) {
  const seg = f.L / (N - 1)
  for (let k = 0; k < N; k++) {
    f.sp[2 * k] = x - Math.cos(h) * seg * k
    f.sp[2 * k + 1] = y - Math.sin(h) * seg * k
    f.sa[k] = h + Math.PI
  }
}

// ---------------------------------------------------------------- colour and pattern

const RED: RGB = [226, 66, 28], RED_HI: RGB = [244, 112, 52], RED_DEEP: RGB = [186, 40, 16]
const WHITE: RGB = [243, 239, 230], SUMI: RGB = [20, 21, 26], SUMI_HI: RGB = [52, 54, 62]

const FIN: Record<Breed, { root: RGB; tip: RGB; a: number }> = {
  kohaku: { root: [250, 246, 238], tip: [240, 232, 222], a: 0.62 },
  sanke: { root: [250, 246, 238], tip: [240, 232, 222], a: 0.62 },
  showa: { root: [38, 38, 48], tip: [232, 228, 220], a: 0.7 },
  tancho: { root: [250, 246, 238], tip: [240, 232, 222], a: 0.62 },
  ogon: { root: [238, 178, 60], tip: [255, 222, 130], a: 0.66 },
  platinum: { root: [232, 236, 244], tip: [250, 252, 255], a: 0.62 },
  asagi: { root: [232, 120, 70], tip: [240, 176, 126], a: 0.58 },
  chagoi: { root: [128, 94, 56], tip: [190, 152, 104], a: 0.62 },
  butterfly: { root: [250, 246, 238], tip: [240, 232, 222], a: 0.56 },
  catfish: { root: [58, 56, 44], tip: [90, 88, 68], a: 0.7 },
}

function makeSpec(breed: Breed, r: () => number): { base: RGB; spec: Blot[] } {
  const spec: Blot[] = []
  // a patch of colour: a run of overlapping lobes, long along the body, wandering a little
  const patch = (c1: RGB, c0: RGB, u: number, s: number, len: number, wid: number, n = 5) => {
    const lobes: number[] = []
    for (let j = 0; j < n; j++) {
      const t = n === 1 ? 0 : j / (n - 1) - 0.5
      lobes.push(u + t * len * 1.1 + (r() - 0.5) * 0.02, s + (r() - 0.5) * 0.35, len * (0.28 + r() * 0.22), wid * (0.7 + r() * 0.5), (r() - 0.5) * 0.6)
    }
    spec.push({ c0, c1, lobes })
  }
  const hi = (n: number, from = 0.16, to = 0.82) => {
    const slot = (to - from) / n
    for (let i = 0; i < n; i++) patch(RED, mix(RED_HI, RED, 0.3), from + slot * (i + 0.5) + (r() - 0.5) * slot * 0.3, (r() - 0.5) * 0.5, slot * (0.55 + r() * 0.35), 0.045 + r() * 0.03)
  }
  const sumi = (n: number, from = 0.28, to = 0.88) => {
    for (let i = 0; i < n; i++) patch(SUMI, SUMI_HI, from + r() * (to - from), (r() - 0.5) * 1.1, 0.05 + r() * 0.05, 0.02 + r() * 0.02, 3)
  }
  let base: RGB = WHITE
  switch (breed) {
    case 'kohaku':
    case 'butterfly':
      hi(3 + Math.floor(r() * 2))
      break
    case 'sanke':
      hi(3)
      sumi(4 + Math.floor(r() * 3))
      break
    case 'showa':
      base = [22, 22, 27]
      patch(RED, mix(RED_HI, RED, 0.3), 0.1, (r() - 0.5) * 0.3, 0.1, 0.06, 4) // the head carries red
      hi(2, 0.3, 0.85)
      patch(WHITE, WHITE, 0.55 + r() * 0.2, (r() - 0.5) * 0.7, 0.18, 0.04, 4)
      patch(WHITE, WHITE, 0.3 + r() * 0.1, (r() - 0.5) * 0.7, 0.1, 0.035, 3)
      break
    case 'tancho':
      patch(RED_DEEP, RED_HI, 0.075, 0, 0.07, 0.06, 1)
      break
    case 'ogon':
      base = [226, 168, 48]
      break
    case 'platinum':
      base = [222, 226, 232]
      break
    case 'asagi':
      base = [132, 160, 190]
      patch([44, 74, 118], [70, 104, 150], 0.5, 0, 0.7, 0.05, 6) // the dark blue back
      patch([226, 98, 44], [240, 140, 80], 0.42, -0.85, 0.34, 0.03, 4)
      patch([226, 98, 44], [240, 140, 80], 0.42, 0.85, 0.34, 0.03, 4)
      patch([232, 108, 56], [244, 150, 90], 0.19, -0.7, 0.07, 0.03, 2)
      patch([232, 108, 56], [244, 150, 90], 0.19, 0.7, 0.07, 0.03, 2)
      patch([226, 232, 238], [240, 244, 248], 0.06, 0, 0.07, 0.05, 2)
      break
    case 'chagoi':
      base = [142, 106, 62]
      patch([98, 70, 38], [120, 88, 50], 0.5, 0, 0.8, 0.05, 6)
      break
    case 'catfish':
      base = [74, 70, 54]
      for (let i = 0; i < 9; i++) patch([48, 45, 32], [60, 56, 40], 0.1 + r() * 0.85, (r() - 0.5) * 1.6, 0.06 + r() * 0.1, 0.03 + r() * 0.03, 3)
      for (let i = 0; i < 5; i++) patch([98, 92, 70], [110, 104, 80], 0.15 + r() * 0.7, (r() - 0.5) * 1.5, 0.04 + r() * 0.05, 0.02 + r() * 0.02, 2)
      break
  }
  return { base, spec }
}

/** bake the flat skin: patterned, scaled, shaded. Head at the left, tail root at the right. */
function bakeSkin(f: Fish) {
  const cat = f.breed === 'catfish'
  const L = f.L * SKIN
  const TW = Math.ceil((HEAD + 1) * L) + 2, TH = Math.ceil(0.34 * L) + 4
  const c = f.tex
  c.width = TW
  c.height = TH
  const g = c.getContext('2d')!
  g.clearRect(0, 0, TW, TH)
  const cy = TH / 2
  const X = (u: number) => (HEAD + u) * L
  const outline = () => {
    g.beginPath()
    const n = 64
    for (let i = 0; i <= n; i++) {
      const u = -HEAD + ((1 + HEAD) * i) / n
      g.lineTo(X(u), cy - hwAt(u, cat) * L)
    }
    for (let i = n; i >= 0; i--) {
      const u = -HEAD + ((1 + HEAD) * i) / n
      g.lineTo(X(u), cy + hwAt(u, cat) * L)
    }
    g.closePath()
  }
  const rr = rng(f.seed)
  g.save()
  outline()
  g.clip()
  const metal = f.breed === 'ogon' || f.breed === 'platinum'
  // ground colour; the metallic breeds get a lengthwise sheen
  if (metal) {
    const gr = g.createLinearGradient(0, 0, TW, 0)
    const hiC = f.breed === 'ogon' ? mix(f.base, [255, 244, 190], 0.6) : ([255, 255, 255] as RGB)
    gr.addColorStop(0, css(mix(f.base, hiC, 0.2)))
    gr.addColorStop(0.35, css(hiC))
    gr.addColorStop(0.7, css(mix(f.base, hiC, 0.35)))
    gr.addColorStop(1, css(f.base))
    g.fillStyle = gr
  } else g.fillStyle = css(f.base)
  g.fillRect(0, 0, TW, TH)
  // the colour patterns
  for (const b of f.spec) {
    for (let j = 0; j < b.lobes.length; j += 5) {
      const u = b.lobes[j], s = b.lobes[j + 1]
      const x = X(u), y = cy + clamp(s, -1.15, 1.15) * hwAt(clamp(u, 0, 1), cat) * L
      g.save()
      g.translate(x, y)
      g.rotate(b.lobes[j + 4])
      g.scale(b.lobes[j + 2] * L * 1.5, b.lobes[j + 3] * L * 1.5)
      const gr = g.createRadialGradient(-0.15, -0.1, 0, 0, 0, 1)
      gr.addColorStop(0, css(b.c0))
      gr.addColorStop(0.7, css(b.c1))
      gr.addColorStop(0.86, css(b.c1))
      gr.addColorStop(1, css(b.c1, 0))
      g.fillStyle = gr
      g.beginPath()
      g.arc(0, 0, 1, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }
  // scales: rows of overlapping scallops, each tinted a little differently, with a dark rear rim and a bright leading edge
  if (!cat) {
    const sr = L * (f.breed === 'asagi' ? 0.036 : 0.034)
    const dx = sr * 1.45, dy = sr * 0.95
    const rimA = f.breed === 'asagi' ? 0.5 : f.breed === 'chagoi' ? 0.3 : 0.17
    const rimC = f.breed === 'asagi' ? '20,40,90' : f.breed === 'chagoi' ? '50,30,12' : f.breed === 'showa' ? '0,0,0' : '60,40,40'
    const x0 = X(0.17)
    const dark = new Path2D(), light = new Path2D()
    for (let row = 0, y = cy - 0.2 * L; y < cy + 0.2 * L; row++, y += dy) {
      for (let x = x0 + (row & 1) * dx * 0.5; x < X(1.02); x += dx) {
        if (Math.abs(y - cy) > hwAt((x - HEAD * L) / L, cat) * L + sr) continue
        g.fillStyle = rr() < 0.5 ? `rgba(255,255,255,${0.02 + rr() * 0.07})` : `rgba(0,0,0,${0.02 + rr() * 0.06})`
        g.beginPath()
        g.arc(x, y, sr * 0.95, 0, Math.PI * 2)
        g.fill()
        if (metal && rr() < 0.4) {
          g.fillStyle = `rgba(255,255,255,${0.18 + rr() * 0.3})`
          g.beginPath()
          g.ellipse(x - sr * 0.15, y - sr * 0.2, sr * 0.38, sr * 0.2, -0.3, 0, Math.PI * 2)
          g.fill()
        }
        dark.moveTo(x + sr * Math.cos(1.2), y + sr * Math.sin(-1.2))
        dark.arc(x, y, sr, -1.2, 1.2)
        light.moveTo(x - sr * 0.12 + sr * Math.cos(1.2), y - sr * 0.14 + sr * Math.sin(-1.2))
        light.arc(x - sr * 0.12, y - sr * 0.14, sr, -1.2, 1.2)
      }
    }
    g.lineWidth = Math.max(0.8, sr * 0.13)
    g.strokeStyle = `rgba(${rimC},${rimA})`
    g.stroke(dark)
    g.strokeStyle = f.breed === 'showa' ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.2)'
    g.stroke(light)
  }
  // flank shading: the edges roll away into shadow, the spine catches the light
  outline()
  g.strokeStyle = cat ? 'rgba(0,10,10,0.2)' : 'rgba(0,14,22,0.16)'
  g.lineJoin = 'round'
  for (const w of [0.16, 0.1, 0.055]) {
    g.lineWidth = w * L
    g.stroke()
  }
  const ridge = (w: number, a: number) => {
    g.strokeStyle = `rgba(255,255,255,${a})`
    g.lineWidth = w * L
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(X(0.05), cy)
    g.lineTo(X(0.9), cy)
    g.stroke()
  }
  ridge(0.12, cat ? 0.03 : 0.05)
  ridge(0.06, cat ? 0.03 : 0.07)
  ridge(0.02, cat ? 0.04 : 0.1)
  // head: a gill plate behind it, a little darker across the skull
  g.strokeStyle = 'rgba(0,0,0,0.2)'
  g.lineWidth = Math.max(0.8, L * 0.006)
  const gu = cat ? 0.12 : 0.16
  g.beginPath()
  g.moveTo(X(gu - 0.012), cy - hwAt(gu, cat) * L)
  g.quadraticCurveTo(X(gu + 0.018), cy, X(gu - 0.012), cy + hwAt(gu, cat) * L)
  g.stroke()
  const sk = g.createLinearGradient(X(-HEAD), 0, X(gu), 0)
  sk.addColorStop(0, 'rgba(0,0,0,0.12)')
  sk.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = sk
  g.fillRect(0, 0, X(gu), TH)
  g.restore()
  // eyes sit near the head's edges, a little behind the snout
  const e = 0.35 / (N - 1)
  const wEye = width(e, cat) * L, er = Math.max(1.5, wEye * 2 * (cat ? 0.09 : 0.075))
  const off = wEye * (cat ? 1.0 : 0.8), ed = er * 2 * (16 / 15)
  const spr = eye(cat ? '#cdbf7a' : '#b9a06a')
  for (const sd of [-1, 1]) g.drawImage(spr, X(e) - ed / 2, cy + sd * off - ed / 2, ed, ed)
}

// fins and tail: translucent sprites, one set per breed colour
interface FinSet { fin: HTMLCanvasElement; tail: HTMLCanvasElement }
const FINSETS = new Map<Breed, FinSet>()
const TAIL_W = 160, TAIL_H = 192

function finSet(breed: Breed): FinSet {
  let s = FINSETS.get(breed)
  if (s) return s
  const water: RGB = [140, 190, 205]
  const f0 = FIN[breed]
  const root = mix(f0.root, water, 0.22), tip = mix(f0.tip, water, 0.4), a = f0.a * 0.5 // mostly see-through, tinted by the water
  const grad = (g: CanvasRenderingContext2D, x1: number) => {
    const gr = g.createLinearGradient(0, 0, x1, 0)
    gr.addColorStop(0, css(root, a))
    gr.addColorStop(0.55, css(mix(root, tip, 0.6), a * 0.62))
    gr.addColorStop(1, css(tip, a * 0.22))
    return gr
  }
  // pectoral fin, pointing along +x, 128 px = one fin length; the front edge is the upper one
  const fin = document.createElement('canvas')
  fin.width = fin.height = 128
  {
    const g = fin.getContext('2d')!
    g.translate(2, 64)
    g.shadowColor = css(tip, 0.7)
    g.shadowBlur = 9
    g.fillStyle = grad(g, 124)
    g.beginPath()
    g.moveTo(0, -3)
    g.bezierCurveTo(30, -44, 92, -50, 124, -12)
    g.bezierCurveTo(124, 14, 90, 34, 56, 30) // a smooth, softly curved trailing edge
    g.quadraticCurveTo(26, 22, 0, 6)
    g.closePath()
    g.fill()
    g.shadowBlur = 0
    g.lineCap = 'round'
    for (let i = 0; i < 9; i++) {
      const t = i / 8
      g.strokeStyle = css(i % 2 ? tip : root, 0.2)
      g.lineWidth = 0.9
      g.beginPath()
      g.moveTo(1, 0)
      g.lineTo(46 + 74 * (1 - Math.abs(t - 0.35)), -34 + t * 56)
      g.stroke()
    }
    g.strokeStyle = css(root, a * 0.7)
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(0, -3)
    g.bezierCurveTo(30, -44, 92, -50, 124, -12)
    g.stroke()
  }
  // tail: a forked, flowing fan with a ray in every fold; x 0..1 root to tip, y centred
  const tail = document.createElement('canvas')
  tail.width = TAIL_W
  tail.height = TAIL_H
  {
    const g = tail.getContext('2d')!
    const cy = TAIL_H / 2
    g.translate(2, cy)
    const tw = TAIL_W - 6
    const edge = () => {
      g.beginPath()
      g.moveTo(0, -4)
      g.bezierCurveTo(tw * 0.3, -tw * 0.14, tw * 0.62, -tw * 0.52, tw, -tw * 0.62)
      g.bezierCurveTo(tw * 0.96, -tw * 0.36, tw * 0.74, -tw * 0.1, tw * 0.52, 0) // the fork
      g.bezierCurveTo(tw * 0.74, tw * 0.1, tw * 0.96, tw * 0.36, tw, tw * 0.62)
      g.bezierCurveTo(tw * 0.62, tw * 0.52, tw * 0.3, tw * 0.14, 0, 4)
      g.closePath()
    }
    g.shadowColor = css(tip, 0.75)
    g.shadowBlur = 11
    g.fillStyle = grad(g, tw)
    edge()
    g.fill()
    g.shadowBlur = 0
    g.save()
    edge()
    g.clip()
    g.lineCap = 'round'
    for (let i = -10; i <= 10; i++) {
      const t = i / 10
      g.strokeStyle = i % 2 ? css(tip, 0.2) : css(root, 0.18)
      g.lineWidth = 1.2
      g.beginPath()
      g.moveTo(0, t * 3)
      g.quadraticCurveTo(tw * 0.5, t * tw * 0.2, tw * 1.02, t * tw * 0.66)
      g.stroke()
    }
    // the trailing edge is thinner than the middle: fade it out
    const fade = g.createLinearGradient(tw * 0.7, 0, tw, 0)
    fade.addColorStop(0, 'rgba(0,0,0,0)')
    fade.addColorStop(1, 'rgba(0,0,0,0.5)')
    g.globalCompositeOperation = 'destination-out'
    g.fillStyle = fade
    g.fillRect(0, -cy, TAIL_W, TAIL_H)
    g.restore()
  }
  s = { fin, tail }
  FINSETS.set(breed, s)
  return s
}

// ---------------------------------------------------------------- building

export function makeFish(breed: Breed, r: () => number, W: number, H: number, small = false): Fish {
  // sizes from fingerlings to old giants
  const big = small ? 0.32 + r() * 0.2 : breed === 'catfish' ? 1.1 + r() * 0.25 : 0.55 + r() * 0.95
  const L = Math.min(W, H) * 0.19 * big
  const { base, spec } = makeSpec(breed, r)
  const x = W * (0.25 + r() * 0.65), y = H * (0.1 + r() * 0.8)
  const h = r() * Math.PI * 2
  const f: Fish = {
    breed, L, base, spec, seed: 1 + Math.floor(r() * 1e6), tex: document.createElement('canvas'), texS: SKIN, finLen: breed === 'butterfly' ? 1.9 : 1,
    deep: r() < 0.45, x, y, h, w: 0, v: 0, turn: 0, phase: r() * 10,
    rush: 0, rk: 0.85 + r() * 0.3, bite: 0, wagPh: r() * 6.28, tailPh: r() * 6.28, finPh: r() * 6.28, finSw: 0, tailLag: 0,
    sp: new Float64Array(2 * N), sa: new Float64Array(N), roam: r() < 0.45, mode: 'pond', timer: 8 + r() * 40, goal: [x, y], wakeAt: 0,
  }
  finSet(breed)
  bakeSkin(f)
  // lay the spine out behind the head so the body starts straight, not bunched up
  layOut(f, x, y, h)
  return f
}

/** the pond was resized: the fish keep their patterns, the skin is repainted at the new size */
export function rebake(f: Fish) {
  bakeSkin(f)
}

// ---------------------------------------------------------------- drawing

/**
 * Outline of the body from its spine. The left and right edges sit one half-width either side of
 * each joint; they land in the shared scratch arrays (Lx..Ry).
 */
export function bodyPath(g: CanvasRenderingContext2D, f: Fish) {
  const sp = f.sp
  const wt = f.breed === 'catfish' ? WC : WK
  for (let k = 0; k < N; k++) {
    const a = 2 * (k > 0 ? k - 1 : 0), b = 2 * (k < N - 1 ? k + 1 : N - 1)
    let dx = sp[a] - sp[b], dy = sp[a + 1] - sp[b + 1]
    const d = Math.hypot(dx, dy) || 1
    dx /= d
    dy /= d
    const w = wt[k] * f.L
    Lx[k] = sp[2 * k] - dy * w
    Ly[k] = sp[2 * k + 1] + dx * w
    Rx[k] = sp[2 * k] + dy * w
    Ry[k] = sp[2 * k + 1] - dx * w
  }
  // rounded snout: two controls pushed forward from each side of the head
  const fx = sp[0] - sp[2], fy = sp[1] - sp[3]
  const fd = Math.hypot(fx, fy) || 1
  const reach = wt[0] * f.L * 1.35
  const ux = (fx / fd) * reach, uy = (fy / fd) * reach
  g.beginPath()
  g.moveTo(Lx[0], Ly[0])
  g.bezierCurveTo(Lx[0] + ux, Ly[0] + uy, Rx[0] + ux, Ry[0] + uy, Rx[0], Ry[0])
  // smooth sides: curve through the midpoints instead of straight segments
  for (let k = 1; k < N - 1; k++) g.quadraticCurveTo(Rx[k], Ry[k], (Rx[k] + Rx[k + 1]) / 2, (Ry[k] + Ry[k + 1]) / 2)
  g.lineTo(Rx[N - 1], Ry[N - 1])
  g.lineTo(Lx[N - 1], Ly[N - 1])
  for (let k = N - 2; k >= 1; k--) g.quadraticCurveTo(Lx[k], Ly[k], (Lx[k] + Lx[k - 1]) / 2, (Ly[k] + Ly[k - 1]) / 2)
  g.lineTo(Lx[0], Ly[0])
  g.closePath()
}

/** one pectoral/pelvic fin, hanging off the flank at joint k; len is its length in px */
function fan(g: CanvasRenderingContext2D, f: Fish, spr: HTMLCanvasElement, k: number, side: number, len: number, flap: number) {
  const sp = f.sp
  const ang = Math.atan2(sp[2 * k + 1] - sp[2 * k + 3], sp[2 * k] - sp[2 * k + 2])
  const base = ang + Math.PI + side * (0.9 + flap) + f.finSw
  const w = (f.breed === 'catfish' ? WC[k] : WK[k]) * f.L
  const ox = sp[2 * k] + Math.cos(ang + (side * Math.PI) / 2) * w * 0.8
  const oy = sp[2 * k + 1] + Math.sin(ang + (side * Math.PI) / 2) * w * 0.8
  const c = (Math.cos(base) * len) / 128, s = (Math.sin(base) * len) / 128
  g.setTransform(c, s, s * side, -c * side, ox, oy) // the sprite's upper (leading) edge faces the head
  g.drawImage(spr, 0, -64)
}

function drawFins(g: CanvasRenderingContext2D, f: Fish) {
  const sp = f.sp
  const set = finSet(f.breed)
  const flap = Math.sin(f.finPh) * 0.25 - f.rush * 0.3 // swept back and tucked in when racing
  const pl = f.L * 0.22 * f.finLen, vl = f.L * 0.115 * f.finLen
  fan(g, f, set.fin, 2, 1, pl, flap)
  fan(g, f, set.fin, 2, -1, pl, -flap)
  fan(g, f, set.fin, 7, 1, vl, flap * 0.5)
  fan(g, f, set.fin, 7, -1, vl, -flap * 0.5)
  // tail: four slices, each swung a little further, so it trails like silk
  const bx = sp[2 * N - 2], by = sp[2 * N - 1]
  const ang = Math.atan2(by - sp[2 * N - 3], bx - sp[2 * N - 4])
  const tl = f.L * (f.breed === 'catfish' ? 0.2 : 0.3) * f.finLen
  const sw = Math.sin(f.tailPh) * (0.4 + f.rush * 0.4) + f.tailLag
  let px = bx, py = by
  const q = TAIL_W - 6, S = 4
  for (let i = 0; i < S; i++) {
    const a = ang + sw * (0.25 + 0.3 * i)
    const c = Math.cos(a) * tl, s = Math.sin(a) * tl
    g.setTransform(c, s, -s, c, px, py) // the tail's unit is tl; the sprite is q px long
    const w = q / S + (i < S - 1 ? 2 : 6)
    g.drawImage(set.tail, 2 + (q / S) * i, 0, w, TAIL_H, 0, -TAIL_H / q / 2, w / q, TAIL_H / q)
    px += (Math.cos(a) * tl) / S
    py += (Math.sin(a) * tl) / S
  }
  g.setTransform(1, 0, 0, 1, 0, 0)
}

// the catfish's whiskers: [side, length, width]
const BARBELS = [[1, 0.42, 1.6], [-1, 0.42, 1.6], [1, 0.16, 1.1], [-1, 0.16, 1.1]] as const

export function drawFish(g: CanvasRenderingContext2D, f: Fish, t: number) {
  if (f.mode === 'away') return
  const cat = f.breed === 'catfish'
  const sp = f.sp
  drawFins(g, f)
  // the body: a plain fill first (it covers the small gaps at bends), then the skin laid along the spine
  bodyPath(g, f)
  g.fillStyle = css(f.base)
  g.fill()
  const seg = f.L / (N - 1), m = f.texS
  const th = f.tex.height
  for (let k = 0; k < N - 1; k++) {
    const ax = sp[2 * k], ay = sp[2 * k + 1]
    const dx = sp[2 * k + 2] - ax, dy = sp[2 * k + 3] - ay
    const d = Math.hypot(dx, dy) || 1
    const ux = dx / d, uy = dy / d
    g.setTransform(ux, uy, -uy, ux, ax, ay)
    const lead = k === 0 ? HEAD * f.L : 0
    const ov = k < N - 2 ? 1.2 : 0
    g.drawImage(f.tex, k === 0 ? 0 : (HEAD + k / (N - 1)) * f.L * m, 0, (lead + seg + ov) * m, th, -lead, -th / (2 * m), lead + seg + ov, th / m)
  }
  g.setTransform(1, 0, 0, 1, 0, 0)
  if (cat) {
    const hx = sp[0], hy = sp[1]
    const ang = Math.atan2(hy - sp[3], hx - sp[2])
    const ca = Math.cos(ang), sa = Math.sin(ang)
    // barbels: two long whiskers from the corners of the mouth and two short chin barbels, swaying
    g.strokeStyle = 'rgba(38,34,24,0.85)'
    g.lineCap = 'round'
    for (const [side, len, wid] of BARBELS) {
      const sway = Math.sin(t * 1.6 + f.phase + side) * 0.35
      const bx = hx + ca * f.L * 0.03 + Math.cos(ang + (side * Math.PI) / 2) * f.L * 0.035
      const by = hy + sa * f.L * 0.03 + Math.sin(ang + (side * Math.PI) / 2) * f.L * 0.035
      const a1 = ang + side * (0.9 + sway * 0.4), a2 = ang + Math.PI - side * (0.5 - sway)
      g.lineWidth = Math.max(0.8, f.L * 0.006 * wid)
      g.beginPath()
      g.moveTo(bx, by)
      g.quadraticCurveTo(bx + Math.cos(a1) * f.L * len * 0.45, by + Math.sin(a1) * f.L * len * 0.45, bx + Math.cos(a2) * f.L * len * 0.55 + Math.cos(a1) * f.L * len * 0.5, by + Math.sin(a2) * f.L * len * 0.55 + Math.sin(a1) * f.L * len * 0.5)
      g.stroke()
    }
  }
}
