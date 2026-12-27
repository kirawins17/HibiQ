/**
 * The colour change: the new ground spreads from where it was picked like ink in water. The outline is
 * Fewtone's "ink" theme toggle (MIT, see docs/credits.md): a circle whose rim carries two waves that
 * drift as it grows. Painted on the garden's own canvas, so the words go on being written inside it.
 */
export const INK_MS = 700
const POINTS = 144

/** cubic-bezier(.65, 0, .35, 1) */
export const flow = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2)

/** how far the outline must be able to go to cover the box from (x, y) */
export const farthest = (x: number, y: number, w: number, h: number) => Math.hypot(Math.max(x, w - x), Math.max(y, h - y))

/** the rim's distance from the middle, at angle `a`, when the spread is `k` (0..1) done */
export function rim(a: number, k: number, radius: number) {
  const reach = (radius / 0.8) * 1.03, phase = k * Math.PI * 1.6
  return reach * k * (1 + 0.12 * Math.sin(3 * a + phase) + 0.08 * Math.sin(5 * a - phase * 1.3))
}

export function inkPath(g: CanvasRenderingContext2D, x: number, y: number, k: number, radius: number) {
  g.beginPath()
  for (let i = 0; i < POINTS; i++) {
    const a = (i / POINTS) * Math.PI * 2, r = rim(a, k, radius)
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
  }
  g.closePath()
}
