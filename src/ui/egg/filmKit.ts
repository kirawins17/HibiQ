import type { Line } from '@/core/lyrics/types'

/** What the two drawn films share (Dooron.ts and WannaFilm.ts). They draw in a space 1000 high and `w` wide, from the song clock alone, so a second of the song always gives the same picture. */
export type G = CanvasRenderingContext2D
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (x: number) => { const c = clamp(x); return c * c * (3 - 2 * c) }
export const out = (x: number) => 1 - (1 - clamp(x)) ** 3
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** a fixed "random" number for a seed */
export const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }

export interface Sung { text: string; start: number }
export function sungWords(l: Line): Sung[] {
  if (l.words.length) return l.words.map((w) => ({ text: w.text.trim(), start: w.start })).filter((w) => w.text)
  const ws = l.text.split(/\s+/).filter(Boolean)
  // only the line's own time is known: its words follow each other through the first part of it
  const step = Math.min(420, ((l.end - l.start) * 0.7) / Math.max(1, ws.length))
  return ws.map((text, i) => ({ text, start: l.start + i * step }))
}
/** when a line has been sung: many lyrics only say when the next one starts, which can be half a minute of music later */
export function sungEnd(l: Line): number {
  if (l.words.length) return l.words[l.words.length - 1].end
  return Math.min(l.end, l.start + 1800 + 450 * l.text.split(/\s+/).length)
}
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
/** letters as they are read, so joined scripts keep their marks */
export const letters = (s: string) => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s])

export interface Item { text: string; start: number; x: number; y: number; size: number; w: number; row: 'small' | 'key' | 'rest' }
export interface Face { small: (px: number) => string; key: (px: number) => string; rest: (px: number) => string; track: number; upperSmall: boolean; upper: boolean; /** the small words, as a share of the key word (.17) */ lead?: number }
const setFont = (g: G, font: string, track: number) => { g.font = font; (g as G & { letterSpacing: string }).letterSpacing = `${track}px` }
export const setFace = (g: G, f: Face, row: Item['row'], px: number) => setFont(g, f[row](px), row === 'small' ? f.track * px : 0)

/**
 * A line as a block: the words before the key word small, the key word as large as its box allows, the rest
 * in the middle size. `x` is the left, middle or right edge of the box, by `align`; `y` its middle.
 */
export function block(g: G, words: Sung[], key: number, f: Face, box: { x: number; y: number; w: number; h: number }, align: 'left' | 'center' | 'right', keyMax = 0.5): Item[] {
  const up = (s: string, r: Item['row']) => (f.upper || (r === 'small' && f.upperSmall) ? s.toUpperCase() : s)
  const parts: { row: Item['row']; ws: Sung[] }[] = [
    { row: 'small', ws: words.slice(0, key) }, { row: 'key', ws: words.slice(key, key + 1) }, { row: 'rest', ws: words.slice(key + 1) },
  ]
  let keyPx = box.h * keyMax
  setFace(g, f, 'key', 100)
  const kw = g.measureText(up(words[key].text, 'key')).width || 1
  keyPx = Math.min(keyPx, (box.w / kw) * 100)
  const rows: { row: Item['row']; px: number; ws: { s: Sung; t: string; w: number }[]; w: number }[] = []
  for (const p of parts) {
    if (!p.ws.length) continue
    const px = p.row === 'key' ? keyPx : p.row === 'small' ? clamp(keyPx * (f.lead ?? 0.17), f.lead ? 56 : 26, f.lead ? 82 : 44) : clamp(keyPx * 0.36, f.lead ? 60 : 40, 92)
    setFace(g, f, p.row, px)
    const space = p.row === 'small' ? px * 0.75 : px * 0.26
    let cur: (typeof rows)[number] = { row: p.row, px, ws: [], w: 0 }
    for (const s of p.ws) {
      const t = up(s.text, p.row)
      const w = g.measureText(t).width
      if (cur.ws.length && cur.w + space + w > box.w) { rows.push(cur); cur = { row: p.row, px, ws: [], w: 0 } }
      cur.w += (cur.ws.length ? space : 0) + w
      cur.ws.push({ s, t, w })
    }
    rows.push(cur)
  }
  const high = (r: (typeof rows)[number]) => r.px * (r.row === 'key' ? 0.98 : 1.3)
  let y = box.y - rows.reduce((a, r) => a + high(r), 0) / 2
  const items: Item[] = []
  for (const r of rows) {
    const space = r.row === 'small' ? r.px * 0.75 : r.px * 0.26
    let x = align === 'left' ? box.x : align === 'right' ? box.x - r.w : box.x - r.w / 2
    const base = y + high(r) * 0.78
    for (const { s, t, w } of r.ws) { items.push({ text: t, start: s.start, x, y: base, size: r.px, w, row: r.row }); x += w + space }
    y += high(r)
  }
  return items
}
