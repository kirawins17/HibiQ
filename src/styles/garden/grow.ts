/**
 * Type Garden's planting plan: one lyric line set large in the middle, and the vines, leaves, curls and
 * roses that grow out of its letters. Pure and seeded: the same line in the same box always grows the
 * same garden, so seeking just works. Painted by paint.ts.
 */
import { isRtl } from '../textWidth'
import { rng } from '@/core/util'
export interface Box { x: number; y: number; w: number; h: number }
interface Word { text: string; start: number; end: number; x: number; w: number; letters: string[] }
export interface Row { words: Word[]; y: number; x: number; w: number }
interface Leaf { at: number; side: 1 | -1; size: number; turn: number }
export interface Plant {
  kind: 'rose' | 'tendril' | 'weaver'
  /** the stem, xy pairs, root first */
  pts: Float32Array
  /** which stretches of the stem pass in front of the letters, one flag per point */
  front: Uint8Array
  leaves: Leaf[]
  thorns: number[]
  /** rose head radius and lean; 0 for the others */
  R: number
  lean: number
  t0: number
  dur: number
  seed: number
}
export interface Garden { fs: number; /** the size flowers are drawn to: a long line sets small words, not small roses */ unit: number; rows: Row[]; plants: Plant[]; start: number; end: number; box: Box }

interface SourceWord { text: string; start: number; end: number }
export interface Source { /** the line as written: says which words have no space between them */ text?: string; words: SourceWord[]; start: number; end: number }

export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export { rng }

const graphemes = (s: string) =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment) : Array.from(s)

/** scripts written without spaces: a long run may break anywhere, so it can be set large on a few rows */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
function pieces({ words, text = '' }: Source): (SourceWord & { letters: string[]; glue: boolean })[] {
  let read = 0
  return words.flatMap((w, i) => {
    const letters = graphemes(w.text), found = text.indexOf(w.text, read), glue = i > 0 && found === read
    if (found >= 0) read = found + w.text.length
    if (letters.length <= 6 || !UNSPACED.test(w.text)) return [{ ...w, letters, glue }]
    const n = Math.ceil(letters.length / 5), per = Math.ceil(letters.length / n)
    return Array.from({ length: n }, (_, k) => {
      const part = letters.slice(k * per, (k + 1) * per)
      const at = (i: number) => w.start + ((w.end - w.start) * Math.min(i, letters.length)) / letters.length
      return { text: part.join(''), letters: part, start: at(k * per), end: at((k + 1) * per), glue: k > 0 || glue }
    }).filter((p) => p.letters.length)
  })
}

/** letters that leave room over their body for a rose to sit on, and under their feet for one to hang from */
const LOW = /[acegmnopqrsuvwxyz]/
const FLAT = /[^gjpqy,;]/

/** how long a stem takes to grow, and a rose to open after it */
const GROW_MS = 1150
export const OPEN_MS = 800

export function plantGarden(o: { line: Source; box: Box; size: number; seed: number; lean: boolean; measure: (text: string, px: number) => number }): Garden {
  const { box, lean } = o
  const r = rng(o.seed)
  const ws = pieces(o.line).map((w) => ({ ...w, w: o.measure(w.text, 100) / 100 }))
  const space = Math.max(0.2, o.measure(' ', 100) / 100)
  const tall = ws.some((w) => /[^\p{Script=Latin}\p{Script=Common}]/u.test(w.text)) ? 1.32 : 1.1

  // the fewest, biggest rows that fit, leaving the top, the foot and the sides to the flowers
  const wrap = (limit: number) => {
    const rows: (typeof ws)[] = [[]]
    let at = 0
    for (const w of ws) {
      const gap = rows[rows.length - 1].length && !w.glue ? space : 0
      if (rows[rows.length - 1].length && at + gap + w.w > limit) {
        rows.push([w])
        at = w.w
      } else {
        rows[rows.length - 1].push(w)
        at += gap + w.w
      }
    }
    return rows
  }
  const widthOf = (row: typeof ws) => row.reduce((a, w, i) => a + w.w + (i && !w.glue ? space : 0), 0)
  const total = widthOf(ws), widest = Math.max(0.1, ...ws.map((w) => w.w))
  let best = { fs: 0, rows: [ws] }
  for (let n = 1; n <= 7; n++) {
    const rows = wrap(Math.max(widest, (total / n) * 1.12) + 1e-6)
    const wide = Math.max(...rows.map(widthOf), 0.1)
    const fs = Math.min((box.w * 0.82) / wide, (box.h * 0.64) / (rows.length * tall), box.h * 0.4 * o.size)
    if (fs > best.fs * 1.04) best = { fs, rows }
  }
  const fs = best.fs
  const lh = fs * tall, cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const rtl = isRtl(o.line.words.map((w) => w.text).join(' '))
  const rows: Row[] = best.rows.map((row, i) => {
    const w = widthOf(row) * fs
    let x = cx - w / 2
    const x0 = x
    const words = row.map((q, k) => {
      if (k && !q.glue) x += space * fs
      const word = { text: q.text, letters: q.letters, start: q.start, end: q.end, x, w: q.w * fs }
      x += word.w
      return word
    })
    if (rtl) for (const q of words) q.x = 2 * cx - q.x - q.w
    return { words, x: x0, w, y: cy + (i - (best.rows.length - 1) / 2) * lh + fs * 0.27 }
  })

  // every letter is a place something can grow from, once it has been written
  const spots: { x: number; row: number; t: number; ch: string }[] = []
  rows.forEach((row, ri) =>
    row.words.forEach((w) =>
      w.letters.forEach((ch, k) => {
        if (/[\p{L}\p{N}]/u.test(ch)) spots.push({ x: w.x + (w.w * (k + 0.5)) / w.letters.length, row: ri, t: typedAt(w, k), ch })
      }),
    ),
  )
  const plants: Plant[] = []
  const u = Math.min(fs * 2, Math.max(fs, box.h * 0.27, box.w * 0.12))
  const g: Garden = { fs, unit: u, rows, plants, start: o.line.start, end: o.line.end, box }
  if (!spots.length || fs < 8) return g

  const lineMs = Math.max(700, o.line.end - o.line.start)
  const pace = Math.min(1, lineMs / 2600) // a quick line grows a quick garden
  const add = (p: Pick<Plant, 'kind'> & Partial<Plant>, xy: number[], t: number, run: number) => {
    const pts = Float32Array.from(xy), n = pts.length / 2
    const front = new Uint8Array(n)
    const phase = r() * run
    for (let i = 0; i < n; i++) front[i] = Math.floor((i + phase) / run) % 2
    const low = box.y + box.h - fs * 0.05
    for (let i = 1; i < pts.length; i += 2) pts[i] = Math.min(low, pts[i])
    plants.push({ leaves: [], thorns: [], R: 0, lean: 0, ...p, pts, front, t0: t, dur: GROW_MS * pace * (0.85 + r() * 0.3), seed: Math.floor(r() * 1e9) })
    return plants[plants.length - 1]
  }
  const leaves = (n: number, from: number, to: number, len: number): Leaf[] =>
    Array.from({ length: n }, (_, k) => ({ at: Math.round(len * (from + ((to - from) * (k + 0.5 + (r() - 0.5) * 0.5)) / n)), side: (k + Math.round(r())) % 2 ? 1 : -1, size: u * (0.2 + r() * 0.17), turn: 0.5 + r() * 0.5 }))

  // ---- roses: over the top row and under the last, spread along the line
  const top = rows[0], foot = rows[rows.length - 1]
  const over = top.y - fs * 0.5 - box.y, under = box.y + box.h - foot.y
  const nRose = lean ? 2 : Math.min(5, 3 + Math.floor(spots.length / 14))
  const above: number[] = [], below: number[] = []
  for (let k = 0; k < nRose; k++) {
    const up = k % 2 === 0
    const row = up ? 0 : rows.length - 1, taken = up ? above : below
    const lane = spots.filter((s) => s.row === row && taken.every((x) => Math.abs(x - s.x) > u * 0.8))
    const good = lane.filter((s) => (up ? LOW : FLAT).test(s.ch))
    const from = good.length ? good : lane
    if (!from.length) continue
    const s = from[Math.min(from.length - 1, Math.floor(((Math.floor(k / 2) + r()) / Math.ceil(nRose / 2)) * from.length))]
    taken.push(s.x)
    const room = up ? over : under
    const R = Math.min(u * (0.3 + r() * 0.1) * (up ? 1 : 1.35), room * 0.46, box.w * 0.13) // the one that hangs is the big one
    const hx = Math.min(box.x + box.w - R * 1.2, Math.max(box.x + R * 1.2, s.x + (r() - 0.5) * u * 0.7))
    // tall letters beside it (or marks over a Hindi line) lift it, feet like g and y push it down, so every letter reads
    const beside = spots.filter((q) => q.row === row && Math.abs(q.x - hx) < R)
    const clear = up ? (beside.some((q) => !LOW.test(q.ch)) ? 0.24 : 0) : beside.some((q) => !FLAT.test(q.ch)) ? 0.2 : 0
    const rise = clear * fs + R * (up ? 0.95 + r() * 1.3 : 0.95 + r() * 0.5)
    const hy = up ? top.y - fs * 0.5 - Math.min(over - R * 1.05, rise) : foot.y + Math.min(under - R * 1.05, rise)
    const rootY = rows[row].y - fs * (up ? 0.06 : 0.36)
    const bend = (r() < 0.5 ? -1 : 1) * u * (0.22 + r() * 0.28)
    const xy = curve(s.x, rootY, s.x + bend, rootY + (hy - rootY) * 0.35, hx - bend * 0.7, rootY + (hy - rootY) * 0.62, hx, hy, 30)
    const p = add({ kind: 'rose', R, lean: (r() - 0.5) * 0.7 }, xy, s.t + 60, 9)
    p.leaves = leaves(up ? 2 : 1, 0.35, 0.85, 30)
    p.thorns = [8 + Math.floor(r() * 5), 18 + Math.floor(r() * 6)]
  }

  // ---- tendrils: out of both ends, and up from a letter between the roses
  const curl = (xy: number[], dir: 1 | -1, size: number) => {
    const n = xy.length, a = Math.atan2(xy[n - 1] - xy[n - 3], xy[n - 2] - xy[n - 4])
    let x = xy[n - 2], y = xy[n - 1]
    for (let i = 1; i <= 16; i++) {
      const th = a + dir * i * 0.36, step = size * 0.36 * (1 - i * 0.035)
      x += Math.cos(th) * step
      y += Math.sin(th) * step
      xy.push(x, y)
    }
    return xy
  }
  for (const side of [-1, 1] as const) {
    const row = rows[side < 0 ? rows.length - 1 : 0]
    const at = side < 0 ? row.x : row.x + row.w
    const gap = side < 0 ? at - box.x : box.x + box.w - at
    const len = Math.min(u * 1.1, gap - u * 0.24)
    if (len < u * 0.14) continue
    const y0 = row.y - fs * 0.22, drop = (r() - 0.6) * u * 0.4
    const root = at - side * fs * 0.24
    const xy = curl(curve(root, y0, at + side * len * 0.4, y0 + u * 0.14, at + side * len * 0.6, y0 + drop - u * 0.1, at + side * len, y0 + drop, 22), side < 0 ? -1 : r() < 0.5 ? 1 : -1, u * 0.1)
    const t = (side < 0 ? spots.find((s) => s.row === rows.length - 1) : [...spots].reverse().find((s) => s.row === 0))?.t
    if (t === undefined) continue // a row of emoji or signs has no letter to grow from
    add({ kind: 'tendril' }, xy, t + 120, 14).leaves = leaves(len > u * 0.5 ? 3 : 1, 0.35, 0.95, 21)
  }
  const nUp = lean ? 1 : Math.min(3, Math.max(2, Math.round(spots.length / 9)))
  for (let k = 0; k < nUp; k++) {
    const lane = spots.filter((s) => s.row === 0 && above.every((x) => Math.abs(x - s.x) > u * 0.4))
    const s = lane[Math.floor(((k + r()) / nUp) * lane.length)]
    if (!s) continue
    above.push(s.x)
    const h = Math.min(over - u * 0.18, u * (0.45 + r() * 0.5))
    if (h < u * 0.08) continue
    const way = r() < 0.5 ? -1 : 1
    const y0 = top.y - fs * 0.08, y1 = top.y - fs * 0.5 - h
    const xy = curl(curve(s.x, y0, s.x + way * u * 0.34, y0 - fs * 0.35, s.x - way * u * 0.26, y1 + u * 0.3, s.x + way * u * 0.12, y1, 24), way as 1 | -1, u * 0.085)
    add({ kind: 'tendril' }, xy, s.t + 90, 10).leaves = leaves(2, 0.45, 0.9, 23)
  }

  // ---- weavers: along a row, over and under the letters, ending in leaves below the feet
  rows.forEach((row, ri) => {
    const mine = spots.filter((s) => s.row === ri)
    const n = lean ? Number(ri === 0) : Math.min(2, Math.max(rows.length === 1 ? 2 : 1, Math.round(mine.length / 8)))
    for (let k = 0; k < n && mine.length > 2; k++) {
      const i = Math.floor(((k + r() * 0.5) / n) * (mine.length - 2)), a = mine[i], z = mine[Math.min(mine.length - 1, i + 2 + Math.floor(r() * 3))]
      const y = row.y - fs * 0.24, dip = fs * (0.3 + r() * 0.16) * (r() < 0.5 ? -1 : 1), x1 = z.x - a.x, pts: number[] = []
      for (let q = 0; q <= 30; q++) {
        const v = q / 30
        pts.push(a.x + x1 * v, y + Math.sin(v * Math.PI * 1.8) * dip * (0.6 + v * 0.4) + v * fs * 0.1)
      }
      add({ kind: 'weaver' }, pts, z.t + 60, 6).leaves = [...leaves(1, 0.3, 0.7, 30), { at: 30, side: 1, size: fs * 0.27, turn: 0.35 }, { at: 29, side: -1, size: fs * 0.22, turn: 0.5 }]
    }
  })
  return g
}

/** when a letter is written: across the word as it is sung, but never slower than a quick hand */
export function typedAt(w: { start: number; end: number; letters: string[] }, k: number) {
  const n = w.letters.length
  return w.start - 40 + (Math.min(Math.max(60, w.end - w.start) * 0.8, n * 85) * k) / Math.max(1, n)
}
export function typed(w: { start: number; end: number; letters: string[] }, t: number) {
  let n = 0
  while (n < w.letters.length && t >= typedAt(w, n)) n++
  return n
}

function curve(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, n: number) {
  const out: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = 1 - t
    out.push(s * s * s * x0 + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t * t * t * x3, s * s * s * y0 + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t * t * t * y3)
  }
  return out
}
