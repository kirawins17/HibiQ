import type { Line } from '@/core/lyrics/types'
import type { LineCue as Cue } from '@/core/lyrics/analysis'
import { emWidth } from './textWidth'

export const FONT = 40 // svg units
const MAX_CHUNK = 12.5 // em of text per branch before the line splits onto a sub-branch
const HALF = 640 // usable half-width of the view

export interface Twig {
  guide: P[] // polyline the text rides on, always left -> right
  grow: 1 | -1 // which end of the guide is the base
  words: number[] // word indices on this twig
  start: number // ms when its first word is sung
  leaves: Leaf[] // along the branch, hanging clear of the words
  bush: Leaf[] // the foliage that grows over the words once the line is sung
  sub: boolean
  stub?: string // the drop from the parent limb, its own tapered body (sub-branches only)
  stubPts?: P[]
  curl: P[] // decorative tendril at the tip
  shape: string // the branch itself: a tapered, bark-textured body around the centre line
  forks: Fork[] // side twigs forking off it, each with its own leaves
  lift: number[] // at each point of `guide`, how far above it the words sit: clear of the bark, which thins toward the tip
  pad: number // length at the base end the words keep out of (the trunk is there)
  box: [number, number, number, number] // world bounds of everything but the words
}
interface Fork {
  d: string
  leaves: Leaf[]
  pts: P[]
}
export type P = [number, number]
/** x, y, angle, size, shade (0-2), delay (0-1) */
type Leaf = [number, number, number, number, number, number]
/** small deterministic random, so a line's foliage is the same every frame */
const rnd = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
type Curve = [P, P, P, P]
/** per-play seed: the tree grows a different shape every time the song plays */
const TREE = (globalThis as { __branchesSeed?: number }).__branchesSeed ?? Math.floor(Math.random() * 100000)

/**
 * How thick wood is along its length, 0 at the base to 1 at the tip. Real branches flare into a collar where
 * they join, lose girth steadily as side shoots leave them, and are never perfectly even.
 */
const girth = (base: number, tip: number, collar = 0, seed = 0) => (u: number) =>
  (tip + (base - tip) * (1 - u) ** 0.85 + collar * Math.exp(-u * 13)) * (1 + 0.055 * Math.sin(u * 19 + seed) + 0.035 * Math.sin(u * 43 + seed * 2.3))

/** a body around a centre line, as wide as `width` says at each point */
function taper(pts: P[], width: (u: number) => number): string {
  const L: P[] = [], R: P[] = []
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1
    const hw = width(i / (pts.length - 1)) / 2
    L.push([p[0] - (dy / len) * hw, p[1] + (dx / len) * hw])
    R.push([p[0] + (dy / len) * hw, p[1] - (dx / len) * hw])
  })
  const f = (q: P) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`
  return `M ${L.map(f).join(' L ')} L ${R.reverse().map(f).join(' L ')} Z`
}

/** a side twig: a gently bent, tapering stick that may fork once more, leaves along it and at its end */
function fork(start: P, ang: number, len: number, width: number, seed: number, depth: number, out: Fork[]) {
  const bend = (rnd(seed) - 0.5) * 0.9
  const pts: P[] = []
  for (let q = 0; q <= 8; q++) {
    const u = q / 8
    const a = ang + bend * u
    const prev = pts[q - 1] ?? start
    pts.push(q === 0 ? start : [prev[0] + (Math.cos(a) * len) / 8, prev[1] + (Math.sin(a) * len) / 8])
  }
  const leaves: Leaf[] = []
  const n = 3 + Math.floor(rnd(seed + 1) * 4)
  for (let q = 0; q < n; q++) {
    const u = 0.35 + (q / n) * 0.65
    const p = pts[Math.round(u * 8)]
    const r = rnd(seed + 10 + q)
    leaves.push([p[0], p[1], ((ang * 180) / Math.PI) + (q % 2 ? 50 : -50) + (r - 0.5) * 40, 0.65 + r * 0.55, q % 3, u])
  }
  const tip = pts[8]
  leaves.push([tip[0], tip[1], (ang + bend) * (180 / Math.PI), 0.9, 1, 1])
  out.push({ d: taper(pts, girth(width, 1.6, width * 0.35, seed)), leaves, pts })
  if (depth > 0 && rnd(seed + 3) < 0.6) {
    const at6 = pts[5]
    fork(at6, ang + bend * 0.6 + (rnd(seed + 4) < 0.5 ? 0.6 : -0.6), len * 0.55, width * 0.55, seed + 97, depth - 1, out)
  }
}
/** point on a cubic bezier */
function at([a, b, c, d]: Curve, u: number): P {
  const v = 1 - u
  return [v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0], v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1]]
}

/** sample a bezier into a gently rippling polyline; the ripple fades at both ends */
function wavy(c: Curve, amp: number, phase: number, kinks = true): P[] {
  const out: P[] = []
  const N = 48
  for (let q = 0; q <= N; q++) {
    const u = q / N
    const a = at(c, u), b = at(c, Math.min(1, u + 0.01)), z = at(c, Math.max(0, u - 0.01))
    const tx = b[0] - z[0], ty = b[1] - z[1]
    const tl = Math.hypot(tx, ty) || 1
    const env = Math.sin(Math.PI * u) ** 0.8
    // a real branch is crooked: a slow bend plus smaller irregular kinks, never a clean sine
    const off = (Math.sin(u * Math.PI * 3.2 + phase) + (kinks ? 0.45 * Math.sin(u * Math.PI * 7.7 + phase * 2.3) + 0.2 * Math.sin(u * Math.PI * 13.1 + phase * 3.7) : 0)) * amp * env
    out.push([a[0] - (ty / tl) * off, a[1] + (tx / tl) * off])
  }
  return out
}

export interface Limb {
  y: number
  twigs: Twig[]
}

/** Split a line into readable chunks (by width), keeping words whole. */
function chunk(words: string[]): number[][] {
  const out: number[][] = [[]]
  let len = 0
  words.forEach((w, i) => {
    const em = emWidth(w)
    if (len + em > MAX_CHUNK && out.at(-1)!.length) {
      out.push([])
      len = 0
    }
    out.at(-1)!.push(i)
    len += em + 0.5
  })
  return out
}

const DROP = 88 // how far each sub-branch hangs below the one before: room for its words under the thicker limb
const GROUND = 460

/** the trunk's width at a height: broad at the ground, thinner as limbs leave it */
const trunkGirth = (top: number) => (y: number) => 30 + 100 * Math.max(0, (y - top) / (GROUND - top)) ** 0.8
const topOf = (limbs: Pick<Limb, 'y'>[]) => (limbs.at(-1)?.y ?? 0) - 160

/** every limb and twig for a song; the same lines and seed always give the same tree */
export function buildLimbs(lines: Line[], cues: Cue[]): Limb[] {
    const parted = lines.map((l) => chunk(l.words.map((w) => w.text)))
    let next = 0
    const ys = parted.map((parts) => {
      const y = next
      next -= 180 + (parts.length - 1) * DROP
      return y
    })
    const trunkAt = trunkGirth(topOf(ys.map((y) => ({ y }))))
    return lines.map((l, i) => {
      const y = ys[i]
      const side = i % 2 === 0 ? 1 : -1
      const parts = parted[i]
      const base: P = [Math.sin(i * 0.7) * 14, y]
      let parent: Curve | null = null // each sub-branch forks off the one above it, as a limb divides
      const twigs: Twig[] = parts.map((idx, k) => {
        let stub: string | undefined
        let stubPts: P[] | undefined
        const text = idx.map((j) => l.words[j].text).join(' ')
        const seed = i * 31 + k * 7
        // the words start where the trunk's bark ends, never on it
        const pad = k ? 14 : trunkAt(y) / 2 + 16
        let w = Math.min(HALF - 20, Math.max(190, emWidth(text) * FONT + pad + (k ? 90 : 46)))
        const wide = k ? girth(30, 6, 0, seed) : girth(50, 7, 22, seed)
        let c: Curve
        if (k === 0) {
          // main limb: leaves the trunk and rises gently
          const lift = 30 + rnd(TREE + i) * 40 + (cues[i]?.chorus ? 22 : 0)
          c = [base, [base[0] + side * w * 0.35, base[1] - 6], [base[0] + side * w * 0.7, base[1] - lift + 8], [base[0] + side * w, base[1] - lift]]
        } else {
          // sub-branch: a short stub drops from the limb, then a near-level run carries the words
          const f = at(parent!, k === 1 ? 0.2 : 0.09)
          const drop = y + DROP * k - f[1]
          const s0: P = [f[0] + side * (k === 1 ? 34 : 24), f[1] + drop]
          w = Math.min(w, HALF + 30 - Math.abs(s0[0])) // stay on screen: a crowded run sets its words a little smaller
          stubPts = Array.from({ length: 13 }, (_, q) => {
            const u = q / 12, v = 1 - u, c1: P = [f[0] + side * 4, f[1] + drop * 0.8]
            return [v * v * f[0] + 2 * v * u * c1[0] + u * u * s0[0], v * v * f[1] + 2 * v * u * c1[1] + u * u * s0[1]] as P
          })
          // it swells into the run it carries, with a rounded elbow
          stub = taper(stubPts, (u) => 22 + 8 * u + 12 * Math.exp(-u * 8)) + ` M ${s0[0] + 15.5} ${s0[1]} A 15.5 15.5 0 1 0 ${s0[0] - 15.5} ${s0[1]} A 15.5 15.5 0 1 0 ${s0[0] + 15.5} ${s0[1]} Z`
          c = [s0, [s0[0] + side * w * 0.35, s0[1] + 3], [s0[0] + side * w * 0.7, s0[1] + 10], [s0[0] + side * w, s0[1] + 16]]
        }
        parent = c
        const dirAt = (u: number) => {
          const p0 = at(c, u), p1 = at(c, Math.max(0, u - 0.02))
          return (Math.atan2(p0[1] - p1[1], p0[0] - p1[0]) * 180) / Math.PI
        }
        // plenty of leaves all along the branch: pairs hanging below it, a few standing up at the ends
        const leaves: Leaf[] = []
        const n = Math.max(6, Math.round(w / 46))
        for (let q = 0; q <= n; q++) {
          const u = 0.04 + (q / n) * 0.96
          const p0 = at(c, u)
          const a = dirAt(u)
          const r = rnd(seed + q)
          // tip leaf follows the branch; the ends get a leaf standing up; the rest hang below, clear of the words
          const ang = q === n ? a : (u < 0.1 || u > 0.88) && q % 2 ? -90 + (r - 0.5) * 80 : q % 2 ? (side === 1 ? 105 + r * 45 : 75 - r * 45) : side === 1 ? 35 + r * 50 : 145 - r * 50
          leaves.push([p0[0], p0[1] + 2, ang, 0.7 + r * 0.6, q % 3, u])
        }
        // the bush: a dense mound of leaves over the words, waiting for the line to end
        const bush: Leaf[] = []
        const m = Math.max(16, Math.round(w / 13))
        for (let q = 0; q < m; q++) {
          const r1 = rnd(seed * 3 + q), r2 = rnd(seed * 5 + q * 1.3), r3 = rnd(seed * 7 + q * 2.1)
          const u = 0.02 + r1 * 0.96
          const p0 = at(c, u)
          // a mound: tallest over the middle of the words, lower at the ends
          const h = 26 + 70 * Math.sin(Math.PI * u) ** 0.6
          bush.push([p0[0] + (r3 - 0.5) * 26, p0[1] + 14 - r2 * h, r3 * 360, 1.5 + r2 * 1.6, (q + k) % 3, u * 0.7 + r2 * 0.3])
        }
        // a vine, not a rod: the limb ripples gently along its length (small enough to read on)
        const sway = (k ? 7 : 10) * Math.min(1, w / 420) ** 2 // a short branch is a straighter one, or its letters would bunch on the bends
        const pts = wavy(c, sway, i * 1.7 + k)
        // the words ride a smooth guide (kinks would scramble the letters); the bark body stays crooked
        const guide = wavy(c, sway, i * 1.7 + k, false)
        // the bark's edge on the words' side, plus its kinks, plus a little air
        const lift = guide.map((_, q) => {
          const u = q / (guide.length - 1)
          return wide(u) / 2 + Math.hypot(pts[q][0] - guide[q][0], pts[q][1] - guide[q][1]) + 9
        })
        // the baseline glides: no bump in the bark may shake the letters
        const flat = lift.map((_, q) => Math.max(...lift.slice(Math.max(0, q - 5), q + 6))).map((_, q, a) => {
          const near = a.slice(Math.max(0, q - 5), q + 6)
          return near.reduce((x, v) => x + v, 0) / near.length
        })
        if (side === -1) (guide.reverse(), flat.reverse())
        // a tendril curls off the tip
        const tip = pts.at(-1)!, pre = pts.at(-3)!
        const ta = Math.atan2(tip[1] - pre[1], tip[0] - pre[0])
        const curl: P[] = []
        for (let q = 0; q <= 26; q++) {
          const f = q / 26
          const ang = ta - side * f * Math.PI * 2.4
          const rad = 22 * (1 - f * 0.85)
          const cx0 = tip[0] + Math.cos(ta - side * Math.PI / 2) * 22, cy0 = tip[1] + Math.sin(ta - side * Math.PI / 2) * 22
          curl.push([cx0 + Math.cos(ang + side * Math.PI / 2) * rad, cy0 + Math.sin(ang + side * Math.PI / 2) * rad])
        }
        // the branch's body: thick where it leaves the trunk, thin at the tip
        const shape = taper(pts, wide)
        // side twigs, mostly hanging below so they never cross the words; one may reach up past the tip
        const forks: Twig['forks'] = []
        // with more words hanging below, the twigs stay short and reach outward instead of down over them
        const over = k < parts.length - 1
        const nf = 2 + Math.floor(rnd(TREE + seed) * (over ? 1 : 3))
        for (let q = 0; q < nf; q++) {
          const u = 0.2 + rnd(TREE + seed + q * 13) * 0.6
          const p0 = at(c, u)
          const a = (dirAt(u) * Math.PI) / 180
          fork(p0, a + side * (0.45 + rnd(TREE + seed + q * 7) * 0.6) * (over ? 0.5 : 1), (70 + rnd(TREE + seed + q) * 90) * (over ? 0.45 : 1), wide(u) * 0.5 + 2, TREE + seed * 17 + q * 31, over ? 0 : 1, forks)
        }
        if (rnd(TREE + seed + 99) < 0.7) {
          const a = (dirAt(0.95) * Math.PI) / 180
          fork(at(c, 0.93), a - side * 0.7, 60 + rnd(TREE + seed + 5) * 50, 6, TREE + seed * 23, 0, forks)
        }
        const all: P[] = [...pts, ...curl, ...(stubPts ?? []), ...leaves.map((v): P => [v[0], v[1]]), ...bush.map((v): P => [v[0], v[1]]), ...forks.flatMap((f) => [...f.pts, ...f.leaves.map((v): P => [v[0], v[1]])])]
        const M = 130 // leaves swell to ~90 units at most; the bark is up to ~75 wide at the collar
        const box: Twig['box'] = [Math.min(...all.map((v) => v[0])) - M, Math.min(...all.map((v) => v[1])) - M, Math.max(...all.map((v) => v[0])) + M, Math.max(...all.map((v) => v[1])) + M]
        return { guide, grow: side === 1 ? 1 : -1, words: idx, start: l.words[idx[0]]?.start ?? l.start, leaves, bush, sub: k > 0, stub, stubPts, curl, shape, forks, lift: flat, pad, box }
      })
      return { y: base[1], twigs }
    })
}

/** the trunk body and the roots */
export function buildTrunk(limbs: Limb[]) {
    const top = topOf(limbs)
    const pts: P[] = [[0, GROUND]]
    limbs.forEach((b, i) => pts.push([Math.sin(i * 0.7 + TREE) * 14, b.y]))
    pts.push([Math.sin(limbs.length * 0.7 + TREE) * 14, top])
    // finer points so the taper is smooth
    const fine: P[] = []
    for (let i = 0; i < pts.length - 1; i++) for (let q = 0; q < 6; q++) fine.push([pts[i][0] + ((pts[i + 1][0] - pts[i][0]) * q) / 6, pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * q) / 6])
    fine.push(pts.at(-1)!)
    // a limb leaves a swelling where it joins
    const at = trunkGirth(top)
    const ys = limbs.map((b) => b.y)
    const body = taper(fine, (u) => {
      const y = fine[Math.round(u * (fine.length - 1))][1]
      const near = Math.min(...ys.map((v) => Math.abs(v - y)), 1e3)
      return at(y) * (1 + 0.16 * Math.exp(-((near / 42) ** 2))) + 40 * Math.exp(-(GROUND - y) / 46)
    })
    // roots flaring into the ground
    const roots = [[-1, 1], [1, 1], [-1, 0.55], [1, 0.6]].map(([sd, l], q) =>
      taper([[sd * 20, 412], [sd * 58 * l, 440 + q * 4], [sd * 112 * l, 460 + q * 6], [sd * 184 * l, 474 + q * 8]], girth(56 * l, 5)))
    return { body, roots }
}
