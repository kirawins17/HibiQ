import { rng } from './paint-colors'

/**
 * Watercolour wash geometry, after Tyler Hobbs' layered-polygon method: a base blob is made by
 * recursively pushing edge midpoints outward with random strength, then every glaze is a further
 * deformed copy drawn at a few percent opacity. Overlaps build soft, darker centres and fringed
 * edges the way a real wash does.
 */

type Pt = [number, number, number] // x, y, local wetness (how far this vertex may wander)
export type Poly = Pt[]

/** one deformation pass: every edge gets a displaced midpoint, varying from edge to edge */
function deform(poly: Poly, r: () => number, amount: number): Poly {
  const out: Poly = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    // gaussian-ish step, scaled by the edge's own wetness so some sides stay crisp and some run
    // signed, with a slight outward bias, so edges wander both ways instead of growing spikes
    const g = (r() + r() + r() - 1.5) * 0.8 + 0.12
    const w = (a[2] + b[2]) / 2
    const n = len * amount * w * g
    const m: Pt = [(a[0] + b[0]) / 2 + (-dy / (len || 1)) * n + dx * (r() - 0.5) * 0.1, (a[1] + b[1]) / 2 + (dx / (len || 1)) * n + dy * (r() - 0.5) * 0.1, w * (0.85 + r() * 0.3)]
    out.push(a, m)
  }
  return out
}

/** a rounded blob around (cx, cy) with radii rx, ry, from `sides` points, deformed `depth` times */
export function blob(cx: number, cy: number, rx: number, ry: number, seed: number, sides = 11, depth = 3): Poly {
  const r = rng(seed)
  let p: Poly = Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2 + (r() - 0.5) * 0.3
    const k = 0.88 + r() * 0.24
    return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, 0.35 + r() * 0.65]
  })
  for (let d = 0; d < depth; d++) p = deform(p, r, 0.34 - d * 0.06)
  return p
}

/** the glazes of one wash: each a deformed copy of the base, scaled from `from` to 1 so the wash spreads */
export function glazes(base: Poly, cx: number, cy: number, count: number, seed: number, from = 0.62): Poly[] {
  const r = rng(seed)
  return Array.from({ length: count }, (_, i) => {
    const k = from + (1 - from) * Math.sqrt((i + 1) / count) * (0.94 + r() * 0.08)
    let p: Poly = base.map(([x, y, w]) => [cx + (x - cx) * k, cy + (y - cy) * k, w])
    for (let d = 0; d < 2; d++) p = deform(p, r, 0.5 - d * 0.15)
    return p
  })
}

export function path(poly: Poly): Path2D {
  const p = new Path2D()
  p.moveTo(poly[0][0], poly[0][1])
  for (let i = 1; i < poly.length; i++) p.lineTo(poly[i][0], poly[i][1])
  p.closePath()
  return p
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

/**
 * Where the next line goes on the sheet, like a composed print: in free space only (never over an
 * earlier line's text), stepping down the page and across from the last line. Returns the block's
 * centre, or null when the sheet is full and a fresh composition should start.
 */
export function placeBox(prev: Box[], bw: number, bh: number, W: number, H: number, gap: number, seed: number): [number, number] | null {
  const r = rng(seed)
  const mx = W * 0.05, top = H * 0.06, bottom = H * 0.9 // the caption lives below `bottom`
  const lo = [mx + bw / 2, top + bh / 2], hi = [W - mx - bw / 2, bottom - bh / 2]
  if (lo[0] > hi[0] || lo[1] > hi[1]) return prev.length ? null : [W / 2, H / 2]
  const last = prev.at(-1)
  const lastCx = last ? (last.x0 + last.x1) / 2 : W / 2
  const tx = W / 2 + (lastCx < W / 2 ? 1 : -1) * W * (0.06 + r() * 0.1)
  const ty = last ? last.y1 + gap + bh / 2 : top + bh / 2 + H * (0.04 + r() * 0.1)
  let best: [number, number] | null = null
  let score = Infinity
  const N = 12
  for (let a = 0; a <= N; a++) {
    for (let b = 0; b <= N; b++) {
      const cx = lo[0] + ((hi[0] - lo[0]) * a) / N, cy = lo[1] + ((hi[1] - lo[1]) * b) / N
      const box = { x0: cx - bw / 2 - gap, y0: cy - bh / 2 - gap, x1: cx + bw / 2 + gap, y1: cy + bh / 2 + gap }
      if (prev.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue
      // reading order: below the last line counts most, then the stagger across
      const s = Math.abs(cy - ty) * (cy < ty ? 2.5 : 1) + Math.abs(cx - tx) * 0.6
      if (s < score) (score = s), (best = [cx, cy])
    }
  }
  return best
}
