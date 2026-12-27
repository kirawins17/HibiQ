/**
 * Topographic contour lines over an invented landscape: a smooth height field (a few warped sine
 * swells, so there is no noise grid to see) cut at even heights with marching squares.
 */
import { rng } from './util'
export type Field = (x: number, y: number) => number
export type Seg = [x1: number, y1: number, x2: number, y2: number]

/** The same seed gives the same terrain: every song has its own map. */
export function seeded(text: string) {
  let a = 2166136261
  for (let i = 0; i < text.length; i++) a = Math.imul(a ^ text.charCodeAt(i), 16777619)
  return rng(a)
}

/** height at a point; x and y in units of about one hill (320 px) */
export function terrain(rand: () => number): Field {
  const swells = Array.from({ length: 5 }, (_, i) => {
    const a = rand() * Math.PI * 2, f = 0.75 + i * 0.42 + rand() * 0.3
    return { kx: Math.cos(a) * f, ky: Math.sin(a) * f, p: rand() * 6.28, amp: 1 / (1 + i * 0.75) }
  })
  const w = rand() * 6.28
  return (x, y) => {
    const u = x + 0.55 * Math.sin(y * 0.9 + w), v = y + 0.55 * Math.sin(x * 1.1 - w)
    let h = 0
    for (const s of swells) h += s.amp * Math.sin(u * s.kx + v * s.ky + s.p)
    return h
  }
}

/** Every contour crossing a w x h area, sampled each `cell` px. `index` marks every fifth line. */
export function contours(field: Field, w: number, h: number, cell: number, step: number, unit: number, add: (s: Seg, index: boolean) => void) {
  const nx = Math.ceil(w / cell), ny = Math.ceil(h / cell)
  let top = Float32Array.from({ length: nx + 1 }, (_, i) => field((i * cell) / unit, 0))
  for (let j = 0; j < ny; j++) {
    const bot = Float32Array.from({ length: nx + 1 }, (_, i) => field((i * cell) / unit, ((j + 1) * cell) / unit))
    for (let i = 0; i < nx; i++) {
      const a = top[i], b = top[i + 1], c = bot[i + 1], d = bot[i]
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d)
      for (let n = Math.floor(lo / step) + 1; n * step < hi; n++) {
        const z = n * step, x = i * cell, y = j * cell
        const hit: number[] = []
        const cross = (p: number, q: number, x1: number, y1: number, dx: number, dy: number) => {
          if (p < z !== q < z) { const k = (z - p) / (q - p); hit.push(x1 + dx * k * cell, y1 + dy * k * cell) }
        }
        cross(a, b, x, y, 1, 0); cross(b, c, x + cell, y, 0, 1); cross(d, c, x, y + cell, 1, 0); cross(a, d, x, y, 0, 1)
        for (let k = 0; k + 3 < hit.length; k += 4) add([hit[k], hit[k + 1], hit[k + 2], hit[k + 3]], n % 5 === 0)
      }
    }
    top = bot
  }
}
