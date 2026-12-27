/**
 * Ku Lo Sa (with Camila Cabello): when things happen, in song seconds, and where they go on screen.
 * Measured from the song and two edits (docs/credits.md).
 */
const BPM = 93
export const BEAT = 60 / BPM
/** a kick, in song seconds: v2's low band folded on the beat agrees with its cuts (the lyric record puts the first line of the edit at 1:30.13) */
const BEAT_ZERO = 0.47
/** one knob for the whole edit, seconds added to the song time it reads (+ = the edit comes later) */
export const NUDGE = 0
/** v2 plays the song 10% slow from this song second */
const V2_ZERO = 88.9
const V2_RATE = 1.1
/** night.mp4 starts at this v2 second (a little pre-roll before the cut in) */
const CLIP_FROM = 0.5
export const EDIT_IN = 89.9
/** v2 still has the woman walking out of frame until its 1.6 s (gone by 1.7): until then a still stands in for it */
export const CLEAN_FROM = V2_ZERO + 1.68 / V2_RATE
export const EDIT_OUT = 102.5
/** the way back to the sky */
export const OUT_LEN = 0.9
/** v2 sings its own words in this window (v2 9.75 s until the edit's cut on beat 154, just after v2's own): no lyric line on top */
export const OWN_WORDS: [number, number] = [V2_ZERO + 9.75 / V2_RATE, BEAT_ZERO + 154 * BEAT]

/** a line that starts there would only flash at both ends of it */
export const inOwnWords = (ms: number) => ms / 1000 >= OWN_WORDS[0] - 0.15 && ms / 1000 < OWN_WORDS[1]

export const v2At = (song: number) => (song - V2_ZERO) * V2_RATE
export const clipAt = (song: number) => v2At(song) - CLIP_FROM
export const beatOf = (song: number) => (song - BEAT_ZERO) / BEAT
const beatAt = (k: number) => BEAT_ZERO + k * BEAT

export type Phase = 'sky' | 'edit' | 'out'
export function phaseAt(song: number): Phase {
  if (song >= EDIT_IN && song < EDIT_OUT) return 'edit'
  if (song >= EDIT_OUT && song < EDIT_OUT + OUT_LEN) return 'out'
  return 'sky'
}

// ---------- the edit: one composition per cut of v2, drawn whole-window ----------

/** every picture the edit draws, with its size in px ('v' is the clip) */
export const SRCS = {
  v: [720, 900], night: [720, 900], bow: [720, 900], sky: [560, 900], glance: [450, 900], pinch: [560, 900],
  'reach-cut': [603, 816], 'suit-cut': [710, 895], 'night-cut': [627, 895], 'stripes-cut': [476, 813],
} as const
type Src = keyof typeof SRCS | 'ink' | 'paper'
/** the only four ways anything arrives: blown in, cut in, swung in on the chain, or under a white flash */
type Move = 'wind' | 'blade' | 'chain' | 'flash'

export interface Layer {
  src: Src
  /** song seconds; the shot's own times when left out */
  from?: number
  to?: number
  /** a panel: the box it fills, [x0, y0, x1, y1] as shares of the window, the picture cropped round `focus` */
  box?: [number, number, number, number]
  focus?: [number, number]
  zoom?: number
  /** a panel darkened by this share of ink: a huge crop that sits back behind him */
  dim?: number
  /** a cut-out: its centre as shares of the window, its height as a share of the window height */
  at?: [number, number]
  h?: number
  /** a row of this many small copies, spread across `span` of the window width */
  n?: number
  span?: number
  move?: Move
  dir?: 1 | -1
  /** how much it grows over its life: nothing sits dead */
  push?: number
}
/** where the line goes in a shot: left edge, top and width as shares of the window, and alignment */
export interface Spot { x: number; y: number; w: number; align: 'l' | 'c' | 'r' }
export interface Shot { from: number; to: number; layers: Layer[]; words: Spot | null; flash?: boolean }

const B = (k: number) => beatAt(k)
const LOW_L: Spot = { x: 0.05, y: 0.7, w: 0.5, align: 'l' }
// placed by hand on v2's own cuts (song 90.31, 92.78, 93.35, 94.0, 94.56, 95.26, 95.93, 97.11, 99.75, 101.08, 101.7)
export const SHOTS: Shot[] = [
  // v2 still shows the woman: the man in white, whole, pushed in hard
  { from: EDIT_IN, to: CLEAN_FROM, words: LOW_L, layers: [{ src: 'night', box: [0, 0, 1, 1], focus: [0.55, 0.28], push: 0.12 }] },
  // the path rushing in: v2 alone
  { from: CLEAN_FROM, to: B(141), words: LOW_L, layers: [{ src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.45], zoom: 1.1, push: 0.06 }] },
  // the walker under the moon, off to the right; the man in white blown in on the left, taller than the window,
  // over the halftone of the first still blown up huge
  { from: B(141), to: 92.78, words: { x: 0.53, y: 0.06, w: 0.44, align: 'r' }, layers: [
    { src: 'night', box: [0, 0, 0.44, 1], focus: [0.18, 0.14], zoom: 3.2, dim: 0.3, push: 0.05 },
    { src: 'v', box: [0.44, 0, 1, 1], focus: [0.5, 0.42], push: 0.04 },
    { src: 'suit-cut', at: [0.25, 0.58], h: 1.2, move: 'wind', dir: 1, push: 0.05 },
  ] },
  // the moon behind his head: the big hit
  { from: 92.78, to: B(144), flash: true, words: LOW_L, layers: [{ src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.24], push: 0.1 }] },
  // the coat sweeping past: three panels, two crops of it round the eyes
  { from: B(144), to: B(145), words: { x: 0.67, y: 0.06, w: 0.31, align: 'r' }, layers: [
    { src: 'v', box: [0, 0, 0.34, 1], focus: [0.25, 0.5], zoom: 1.25, push: 0.05 },
    { src: 'pinch', box: [0.34, 0, 0.66, 1], focus: [0.5, 0.42], push: 0.06 },
    { src: 'v', box: [0.66, 0, 1, 1], focus: [0.78, 0.6], zoom: 1.4, push: 0.05 },
  ] },
  // the moon again, the clip full width; on the right he swings up on the chain in front of it
  { from: B(145), to: 94.56, words: { x: 0.03, y: 0.62, w: 0.44, align: 'l' }, layers: [
    { src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.3], push: 0.05 },
    { src: 'night-cut', at: [0.8, 0.56], h: 0.98, move: 'chain', dir: 1, push: 0.04 },
  ] },
  // the dark face; his eyes cut across it
  { from: 94.56, to: 95.26, words: { x: 0.05, y: 0.74, w: 0.55, align: 'l' }, layers: [
    { src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.42], push: 0.08 },
    { src: 'pinch', from: B(146) + BEAT / 2, box: [0.04, 0.26, 0.6, 0.46], focus: [0.5, 0.4], move: 'blade', dir: 1, push: 0.04 },
  ] },
  // the pendant held out: his face to the sky on the left
  { from: 95.26, to: 95.93, words: { x: 0.45, y: 0.58, w: 0.52, align: 'r' }, layers: [
    { src: 'sky', box: [0, 0, 0.4, 1], focus: [0.45, 0.22], push: 0.06 },
    { src: 'v', box: [0.4, 0, 1, 1], focus: [0.4, 0.32], zoom: 1.1, push: 0.04 },
  ] },
  // the star and the falling light: v2, then a row of him flashing in across the top
  { from: 95.93, to: 97.11, words: { x: 0.05, y: 0.06, w: 0.6, align: 'l' }, layers: [
    { src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.4], zoom: 1.12, push: 0.05 },
    { src: 'stripes-cut', from: B(149), at: [0.5, 0.83], h: 0.4, n: 5, span: 0.8, move: 'flash', push: 0.05 },
  ] },
  // arms out to the moon; beside it the pale sky he came from, the same pose blown in
  { from: 97.11, to: B(151), words: { x: 0.52, y: 0.05, w: 0.45, align: 'r' }, layers: [
    { src: 'v', box: [0, 0, 0.5, 1], focus: [0.45, 0.45], push: 0.04 },
    { src: 'paper', box: [0.5, 0, 1, 1] },
    { src: 'reach-cut', at: [0.74, 0.56], h: 1.02, move: 'wind', dir: -1, push: 0.05 },
  ] },
  // v2 sings its own words: all v2
  { from: B(151), to: B(154), words: LOW_L, layers: [{ src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.5], push: 0.03 }] },
  // the archer; his sword stance beside it, and his hand across his eyes cut over both
  { from: B(154), to: 101.08, words: { x: 0.58, y: 0.76, w: 0.39, align: 'r' }, layers: [
    { src: 'v', box: [0, 0, 0.55, 1], focus: [0.4, 0.34], push: 0.04 },
    { src: 'bow', box: [0.55, 0, 1, 1], focus: [0.5, 0.3], push: 0.06 },
    { src: 'glance', from: B(155), to: B(155) + BEAT * 1.5, box: [0.4, 0.08, 0.97, 0.3], focus: [0.5, 0.33], move: 'blade', dir: -1, push: 0.03 },
  ] },
  // the profile in brown light
  { from: 101.08, to: B(157), flash: true, words: LOW_L, layers: [{ src: 'v', box: [0, 0, 1, 1], focus: [0.5, 0.26], push: 0.08 }] },
  // fast: three crops of the same frames
  { from: B(157), to: EDIT_OUT + OUT_LEN, words: { x: 0.05, y: 0.05, w: 0.9, align: 'c' }, layers: [
    { src: 'v', box: [0, 0, 0.34, 1], focus: [0.3, 0.3], zoom: 1.3, push: 0.05 },
    { src: 'v', box: [0.34, 0, 0.66, 1], focus: [0.5, 0.4], push: 0.05 },
    { src: 'v', box: [0.66, 0, 1, 1], focus: [0.7, 0.6], zoom: 1.6, push: 0.05 },
  ] },
]
export const shotAt = (song: number) => SHOTS.find((s) => song >= s.from && song < s.to) ?? null

// ---------- layout ----------

export interface Box { x: number; y: number; w: number; h: number }
const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const tallWin = (W: number, H: number) => W / H < 1.2
/** a panel's box on screen: full-height panels become full-width rows on a tall window */
export function panelBox(l: Layer, W: number, H: number): Box {
  let [x0, y0, x1, y1] = l.box!
  if (tallWin(W, H) && y0 === 0 && y1 === 1 && (x0 > 0 || x1 < 1)) [x0, y0, x1, y1] = [0, x0, 1, x1]
  return { x: x0 * W, y: y0 * H, w: (x1 - x0) * W, h: (y1 - y0) * H }
}
/** which part of the picture a panel shows, in its own px: covering the box, round the focus, zoomed */
export function cropOf(l: Layer, b: Box, grow = 1) {
  const [sw, sh] = SRCS[l.src as keyof typeof SRCS]
  const s = Math.max(b.w / sw, b.h / sh) * (l.zoom ?? 1) * grow
  const cw = b.w / s
  const ch = b.h / s
  const [fx, fy] = l.focus ?? [0.5, 0.5]
  let sx = Math.min(Math.max(fx * sw - cw / 2, 0), sw - cw)
  let sy = Math.min(Math.max(fy * sh - ch / 2, 0), sh - ch)
  // v2's ARXEZ mark is shown whole or not at all, never cut by an edge: the crop rises clear of it,
  // or, when it is too tall for that, takes it in (then left or right, whichever is the smaller move)
  if (l.src === 'v') {
    const [mx0, mx1, my0, my1] = [MARK.x0 * sw - 4, MARK.x1 * sw + 4, MARK.y0 * sh - 4, MARK.y1 * sh + 4]
    if (sx < mx1 && sx + cw > mx0) {
      if (ch <= my0) sy = Math.min(sy, my0 - ch)
      else {
        sy = Math.max(sy, Math.min(my1 - ch, sh - ch))
        if (sx > mx0 || sx + cw < mx1) {
          const out = Math.min(Math.abs(mx1 - sx), Math.abs(sx + cw - mx0))
          const take = Math.max(sx - mx0, mx1 - sx - cw, 0)
          if (take <= out && cw >= mx1 - mx0) sx = Math.min(Math.max(sx, mx1 - cw), mx0)
          else sx = Math.abs(mx1 - sx) < Math.abs(sx + cw - mx0) ? mx1 : mx0 - cw
          sx = Math.min(Math.max(sx, 0), sw - cw)
        }
      }
    }
  }
  return { sx, sy, sw: cw, sh: ch }
}
/** where ARXEZ puts its mark in v2's frame, as fractions of it */
const MARK = { x0: 0.42, x1: 0.56, y0: 0.885, y1: 0.935 }
/** the line's box: room for two rows of `size` px */
export function wordsBox(sp: Spot, W: number, H: number): Box {
  const size = wordsSize(H)
  // on a tall window the clip shows nearly its whole height, ARXEZ mark and all: the line goes on top, as in the sky
  return tallWin(W, H) ? { x: W * 0.05, y: H * 0.05, w: W * 0.9, h: size * 2.4 } : { x: sp.x * W, y: sp.y * H, w: sp.w * W, h: size * 2.4 }
}
export const wordsSize = (H: number) => Math.round(H * 0.09)
/** a cut-out's boxes at rest (one per copy in a row), kept off the line */
export function cutBoxes(l: Layer, W: number, H: number, words: Box | null): Box[] {
  const [sw, sh] = SRCS[l.src as keyof typeof SRCS]
  const n = l.n ?? 1
  const h = l.h! * H * (tallWin(W, H) ? Math.min(1, W / H / 1.5) : 1)
  const w = (h * sw) / sh
  const [ax, ay] = l.at!
  // made smaller on a tall window, it keeps its feet (or its cut edge) where they were
  let cy = ay * H + (l.h! * H - h) / 2
  const out: Box[] = []
  for (let i = 0; i < n; i++) {
    const cx = n === 1 ? ax * W : (ax - (l.span ?? 0.8) / 2 + ((l.span ?? 0.8) * i) / (n - 1)) * W
    out.push({ x: cx - w / 2, y: cy - h / 2, w, h })
  }
  // the line wins: a lone cut-out first slides outward off it (half of him may leave the window)
  if (words && n === 1 && hit(out[0], words)) {
    const b = out[0]
    const c = b.x + b.w / 2
    const dx = c < words.x + words.w / 2 ? words.x - 8 - (b.x + b.w) : words.x + words.w + 8 - b.x
    if (Math.sign(dx) === Math.sign(c - W / 2) && c + dx >= 0 && c + dx <= W) b.x += dx
  }
  // else down out of its way: never up, so his cut-off bottom edge stays below the window
  if (words && out.some((b) => hit(b, words))) {
    cy = Math.max(cy, words.y + words.h + h / 2 + 8)
    for (const b of out) b.y = cy - h / 2
  }
  return out
}
/** where v2's ARXEZ mark lands on screen in a panel, or null when the crop leaves it out */
export function markIn(l: Layer, W: number, H: number): Box | null {
  if (l.src !== 'v' || !l.box) return null
  const b = panelBox(l, W, H)
  const c = cropOf(l, b)
  const k = b.w / c.sw
  const m = { x: b.x + (MARK.x0 * 720 - c.sx) * k, y: b.y + (MARK.y0 * 900 - c.sy) * k, w: (MARK.x1 - MARK.x0) * 720 * k, h: (MARK.y1 - MARK.y0) * 900 * k }
  return m.x + m.w > b.x && m.x < b.x + b.w && m.y + m.h > b.y && m.y < b.y + b.h ? m : null
}

/** man.png is 1672 x 941; he stands at x 300 to 915 (with the pendant), the horizon at 853 */
export const PIC = { w: 1672, h: 941, left: 300, right: 915, head: 40, horizon: 853 }
export interface SkyLayout { s: number; ox: number; oy: number; words: Box; tall: boolean }
/** where the picture goes (screen = o + picture * s) and where the words go */
export function skyLayout(W: number, H: number): SkyLayout {
  const tall = W / H < 1.2
  if (!tall) {
    const s = H / PIC.h
    const ox = Math.min(0, Math.max(W * 0.52 - PIC.right * s, -(PIC.left * s - W * 0.03)))
    const left = ox + PIC.right * s + W * 0.03
    return { s, ox, oy: 0, tall, words: { x: left, y: H * 0.16, w: W - left - W * 0.04, h: H * 0.42 } }
  }
  // words on top in the white of the sky, the man below with his feet on the ground
  const s = Math.min((H * 0.7) / (PIC.h - PIC.head), (W * 0.96) / (PIC.right - PIC.left + 40))
  const oy = H - PIC.h * s
  const ox = W / 2 - ((PIC.left + PIC.right) / 2) * s
  const top = Math.max(H * 0.04, 0)
  return { s, ox, oy, tall, words: { x: W * 0.06, y: top, w: W * 0.88, h: Math.max(oy + PIC.head * s - top - H * 0.02, H * 0.18) } }
}

// ---------- the wind: smooth noise of song time, so pause holds it and a seek lands where it should ----------

const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
const vnoise = (x: number) => {
  const i = Math.floor(x)
  const f = x - i
  return hash(i) + (hash(i + 1) - hash(i)) * f * f * (3 - 2 * f)
}
/** 0 calm to 1 a full gust: it comes in bursts at uneven times, not on a loop */
export function gust(t: number) {
  const n = vnoise(t * 0.42) * 0.7 + vnoise(t * 1.7 + 40) * 0.3
  const g = Math.min(1, Math.max(0, (n - 0.34) / 0.5))
  return g * g * (3 - 2 * g)
}
const STEP = 0.1
const travel: number[] = [0]
/** how far the wind has carried things by song second t (the running sum of a calm breeze plus the gusts) */
export function windTravel(t: number) {
  const x = Math.max(0, t) / STEP
  while (travel.length <= x + 1) {
    const k = travel.length - 1
    travel.push(travel[k] + STEP * (0.25 + gust(k * STEP)))
  }
  const i = Math.floor(x)
  return travel[i] + (travel[i + 1] - travel[i]) * (x - i)
}
/** a weight shift, picture px at the head: slow, and a breath on top */
export const sway = (t: number) => 2.4 * (vnoise(t * 0.16 + 7) - 0.5) * 2 + 0.6 * Math.sin((t * 2 * Math.PI) / 4.6)
/** the pendant: lifted by the gust it lags behind, swinging about that on its own period (radians; below 0 lifts it) */
export const pendulum = (t: number) => -0.1 * gust(t - 0.35) - 0.045 * (0.35 + gust(t - 0.2)) * Math.sin((t * 2 * Math.PI) / 1.32 + vnoise(t * 0.3) * 2)

// ---------- the words ----------

/** a long line as two rows of about the same length */
export function rowsOf(words: string[]): string[][] {
  const len = (ws: string[]) => ws.join(' ').length
  if (words.length < 3 || len(words) <= 26) return [words]
  let best = 1
  for (let i = 1; i < words.length; i++) if (Math.abs(len(words.slice(0, i)) - len(words.slice(i))) < Math.abs(len(words.slice(0, best)) - len(words.slice(best)))) best = i
  return [words.slice(0, best), words.slice(best)]
}
export const isBacking = (text: string, kind?: string) => kind === 'backing' || /^\(.*\)$/.test(text.trim())
/** the first line that is the song's own name: drawn big, once */
export const hookIndex = (lines: { text: string }[]) => lines.findIndex((l) => l.text.toLowerCase().replace(/[^a-z]/g, '').includes('kulosa'))

/** when a line arrives, starts its wipe and is gone (ms); the wipe ends before the next one arrives */
export function lineWindow(lines: { start: number; end: number }[], i: number) {
  const l = lines[i]
  const next = lines[i + 1]
  const inAt = l.start - 120
  let wipeAt = Math.max(l.end, l.start + 600) + 500
  if (next) wipeAt = Math.min(wipeAt, next.start - 120 - 340)
  wipeAt = Math.max(wipeAt, l.start + 250)
  return { inAt, wipeAt, outAt: wipeAt + 340 }
}
