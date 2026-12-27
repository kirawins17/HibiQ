/** Seeded, pattern-free sky layout for Constellation: blue-noise word placement, heavy-tailed sizes. */

import { rng } from '@/core/util'
import { emWidth } from './textWidth'

export interface Star {
  x: number // 0..1 of the screen
  y: number
  s: number // size scale: most words ~1, a few several times bigger
  left: boolean // label sits left of the star (else right)
  mix: number // 0..1 between the palette's two accents
  dh: number // hue shift in degrees
  dl: number // lightness shift
  phase: number // twinkle phase
  rate: number // twinkle speed, rad/s
  gp: number // seconds between glitter sparkles
  go: number // glitter offset, seconds
}

export { rng as mulberry32 }

export const hashText = (text: string) => {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Pareto-like tail: median ~1.1, about one word in ten above 2.5, the odd one up to 4.2. */
export const wordScale = (u: number) => Math.min(4.2, 0.8 * (1 - u) ** -0.5)

/** The part of the window a label may use, in pixels from each edge (the player bar and the top bar sit outside it). */
export interface Insets { top: number; bottom: number; side: number }
export const DEFAULT_INSETS: Insets = { top: 104, bottom: 132, side: 22 }

const CAND = 30
const MEMORY = 30 // lines of earlier stars a new star keeps its distance from

/**
 * Best-candidate (Mitchell) sampling: for every word, draw candidates anywhere in the readable area and keep the
 * one farthest from every star already placed, among those whose label still fits there and clear of the
 * labels of the same line. That is blue noise: random, never clumped, no grid and no rings. A line with more
 * words than the window has room for is set smaller until every label has its own place.
 */
export function layoutSky(
  words: { text: string }[][],
  hero: number[],
  seed: string,
  vp: { w: number; h: number },
  basePx: number,
  inset: Insets = DEFAULT_INSETS,
): Star[][] {
  const rnd = rng(hashText(seed))
  const out: Star[][] = []
  for (let li = 0; li < words.length; li++) {
    const ws = words[li]
    const n = Math.max(1, ws.length)
    const stars: Star[] = []
    for (let j = 0; j < n; j++) {
      const s = j === hero[li] ? Math.max(2.2, wordScale(rnd())) : wordScale(rnd())
      stars[j] = {
        x: 0.5, y: 0.5, s, left: false,
        mix: rnd(), dh: (rnd() - 0.5) * 70, dl: (rnd() - 0.5) * 0.2,
        phase: rnd() * 6.283, rate: 0.7 + rnd() * 2.1, gp: 7 + rnd() * 16, go: rnd() * 30,
      }
    }
    const recent: Star[] = []
    for (let k = Math.max(0, li - MEMORY); k < li; k++) recent.push(...out[k])
    for (let tries = 0; !place(stars, ws, recent, vp, basePx, inset, rnd) && tries < 9; tries++) for (const st of stars) st.s *= 0.84
    out.push(stars)
  }
  return out
}

/** One line's stars, in pixels of the readable area; false when some label found no free place. */
function place(stars: Star[], ws: { text: string }[], recent: Star[], vp: { w: number; h: number }, basePx: number, inset: Insets, rnd: () => number) {
  const { w, h } = vp
  const X0 = inset.side, X1 = w - inset.side, Y0 = inset.top, Y1 = h - inset.bottom
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
  const placed: { x: number; y: number }[] = []
  let ok = true
  // biggest words first, so they get the room
  for (const j of stars.map((_, j) => j).sort((a, b) => stars[b].s - stars[a].s)) {
    const st = stars[j]
    const em = emWidth(ws[j]?.text ?? 'one')
    st.s = Math.min(st.s, (X1 - X0 - 60) / (em * basePx)) // a word wider than the window is set to fit it
    const px = basePx * st.s
    const labW = em * px + 22 + 3 * st.s, labH = Math.max(18, px * 1.3)
    let best = { x: (X0 + X1) / 2, y: (Y0 + Y1) / 2, left: false, d: -1 }
    for (let c = 0; c < CAND; c++) {
      const x = X0 + rnd() * (X1 - X0)
      const y = Y0 + labH / 2 + rnd() * Math.max(0, Y1 - Y0 - labH)
      // label side: the one with room; random when both fit
      const fitsR = x + labW <= X1, fitsL = x - labW >= X0
      if (!fitsR && !fitsL) continue
      const left = fitsR && fitsL ? rnd() < 0.5 : !fitsR
      const box = { x0: left ? x - labW : x - 8, x1: left ? x + 8 : x + labW, y0: y - labH / 2, y1: y + labH / 2 }
      if (boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue
      let d = 9
      for (const o of placed) d = Math.min(d, Math.hypot(o.x - x, o.y - y) / h)
      for (const o of recent) d = Math.min(d, (Math.hypot(o.x * w - x, o.y * h - y) / h) * 1.15)
      if (d > best.d) best = { x, y, left, d }
    }
    if (best.d < 0) ok = false
    st.x = best.x / w
    st.y = best.y / h
    st.left = best.left
    placed.push(best)
    boxes.push({ x0: best.left ? best.x - labW : best.x - 8, x1: best.left ? best.x + 8 : best.x + labW, y0: best.y - labH / 2, y1: best.y + labH / 2 })
  }
  return ok
}

/**
 * Where a finished star belongs in the whole sky. Words are written inside the readable area, but the sky has
 * no such frame: a figure that has been sung opens out until the sky runs past all four edges of the window.
 */
export function skyPoint(st: Pick<Star, 'x' | 'y'>, vp: { w: number; h: number }, inset: Insets = DEFAULT_INSETS) {
  const over = 0.03
  const span = (v: number, a: number, b: number) => -over + ((v - a) / Math.max(0.05, b - a)) * (1 + 2 * over)
  return { x: span(st.x, inset.side / vp.w, 1 - inset.side / vp.w), y: span(st.y, inset.top / vp.h, 1 - inset.bottom / vp.h) }
}

export interface FieldStar extends Pick<Star, 'x' | 'y' | 's' | 'mix' | 'dh' | 'dl' | 'phase' | 'rate'> { to: number[] }

/** The sky before anything is sung: faint stars edge to edge at one density for any window, each tied to a near neighbour. */
export function fieldSky(seed: string, vp: { w: number; h: number }): FieldStar[] {
  const rnd = rng(hashText('field ' + seed))
  const n = Math.max(40, Math.min(220, Math.round((vp.w * vp.h) / 13000)))
  const asp = vp.w / vp.h
  const out: FieldStar[] = []
  for (let i = 0; i < n; i++) {
    let best = { x: 0, y: 0, d: -1 }
    for (let c = 0; c < 9; c++) {
      const x = -0.04 + rnd() * 1.08, y = -0.04 + rnd() * 1.08
      let d = 9
      for (const o of out) d = Math.min(d, Math.hypot((o.x - x) * asp, o.y - y))
      if (d > best.d) best = { x, y, d }
    }
    out.push({ x: best.x, y: best.y, s: 0.35 + rnd() ** 3 * 1.1, mix: rnd(), dh: (rnd() - 0.5) * 70, dl: (rnd() - 0.5) * 0.2, phase: rnd() * 6.283, rate: 0.5 + rnd() * 1.6, to: [] })
  }
  // loose figures: about half the stars reach for the nearest one that came before them
  out.forEach((a, i) => {
    if (!i || rnd() > 0.55) return
    let k = 0, d = 9
    for (let j = 0; j < i; j++) { const e = Math.hypot((out[j].x - a.x) * asp, out[j].y - a.y); if (e < d) (d = e), (k = j) }
    a.to.push(k)
  })
  return out
}

/** For every star of a figure, the nearest one before it that its thread does not already reach; -1 when there is none. */
export function webOf(fig: Pick<Star, 'x' | 'y'>[], vp: { w: number; h: number }) {
  return fig.map((a, j) => {
    let k = -1, d = Infinity
    for (let i = 0; i < j - 1; i++) { const e = Math.hypot((fig[i].x - a.x) * vp.w, (fig[i].y - a.y) * vp.h); if (e < d) (d = e), (k = i) }
    return k
  })
}

/** What real stars look like, hot to cool: hue, saturation, lightness. White is common, rose is rare. */
const SPECTRUM = [[218, 1, 0.76], [202, 0.95, 0.8], [210, 0.35, 0.93], [46, 0.95, 0.78], [32, 1, 0.72], [14, 1, 0.72], [338, 0.95, 0.77]]

/** A star's own shade: three in five have a real star's colour, the rest the album's accents. Returns r,g,b 0..255. */
export function starShade(a: number[], b: number[], st: Pick<Star, 'mix' | 'dh' | 'dl'>): [number, number, number] {
  const u = st.dh / 70 + 0.5 // the star's own dice, 0..1
  if (u < 0.6) {
    const [h, s, l] = SPECTRUM[Math.min(SPECTRUM.length - 1, Math.floor((u / 0.6) * SPECTRUM.length))]
    return hsl2rgb(h, s, Math.min(0.95, l + st.dl * 0.3))
  }
  const [h, s, l] = rgb2hsl(...([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * st.mix) as [number, number, number]))
  return hsl2rgb((h + st.dl * 120 + 360) % 360, s < 0.08 ? s : Math.max(0.6, s), Math.max(0.66, Math.min(0.86, l * 0.4 + 0.52 + st.dl * 0.6)))
}

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
  return [f(0), f(8), f(4)]
}
