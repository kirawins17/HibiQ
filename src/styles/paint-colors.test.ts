import { describe, expect, it } from 'vitest'
import { DEFAULT_PALETTE, contrast, parseHex, rgbToHsl, type Palette } from '@/core/palette'
import { FAMILIES, PAPER, makePicker, paintSequence } from './paint-colors'
import { blob, glazes, placeBox, type Box } from './paint-wash'

const PALETTES: Record<string, Palette> = {
  magenta: DEFAULT_PALETTE,
  ocean: { ...DEFAULT_PALETTE, vivid: '#18a4d6', vivid2: '#2a5bd7', colors: ['#0f2a44', '#12384d', '#0b1d33', '#1c3d5a'] },
  grey: { ...DEFAULT_PALETTE, vivid: '#9a9a9a', vivid2: '#777777', colors: ['#222222', '#333333', '#2a2a2a', '#3a3a3a'] },
  gold: { ...DEFAULT_PALETTE, vivid: '#e8a317', vivid2: '#c2410c', colors: ['#3a2606', '#40210f', '#2c1a08', '#4a3510'] },
}

describe('paint pigments', () => {
  for (const [name, pal] of Object.entries(PALETTES)) {
    it(`never repeats a wash family within three plates (${name})`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const next = makePicker(pal, seed)
        const fams = Array.from({ length: 200 }, () => next().family)
        fams.forEach((f, i) => {
          for (let d = 1; d <= 3; d++) if (i >= d) expect(fams[i - d]).not.toBe(f)
        })
      }
    })
    it(`varies sources and colours (${name})`, () => {
      const next = makePicker(pal, 7)
      const picks = Array.from({ length: 120 }, () => next())
      picks.forEach((p, i) => i >= 2 && expect(p.source === picks[i - 1].source && p.source === picks[i - 2].source).toBe(false))
      expect(new Set(picks.map((p) => p.family)).size).toBeGreaterThanOrEqual(8)
      expect(new Set(picks.map((p) => p.wash)).size).toBeGreaterThan(100)
      expect(picks.filter((p) => p.source === 'accent').length).toBeLessThan(20)
    })
    it(`keeps ink readable on its wash and on the paper, washes in a pigment band (${name})`, () => {
      const next = makePicker(pal, 3)
      for (let i = 0; i < 200; i++) {
        const p = next()
        expect(contrast(parseHex(p.ink), parseHex(p.wash))).toBeGreaterThanOrEqual(4.5)
        expect(contrast(parseHex(p.ink), parseHex(PAPER))).toBeGreaterThanOrEqual(7)
        for (const c of [p.wash, p.bleed]) {
          const [, s, l] = rgbToHsl(parseHex(c))
          expect(s).toBeLessThanOrEqual(0.8)
          expect(l).toBeGreaterThan(0.45)
          expect(l).toBeLessThan(0.75)
        }
      }
    })
  }
  it('is repeatable per seed and repeats one pigment for every chorus line', () => {
    const chorus = [false, true, false, true, false]
    const a = paintSequence(DEFAULT_PALETTE, chorus, 5)
    expect(a).toEqual(paintSequence(DEFAULT_PALETTE, chorus, 5))
    expect(a[1]).toEqual(a[3])
    expect(a).toHaveLength(5)
    expect(FAMILIES).toBe(12)
  })
})

describe('paint wash geometry', () => {
  it('builds a closed, detailed blob around its centre', () => {
    const b = blob(0, 0, 100, 50, 9)
    expect(b.length).toBe(11 * 8)
    const xs = b.map((p) => p[0]), ys = b.map((p) => p[1])
    expect(Math.max(...xs)).toBeGreaterThan(60)
    expect(Math.min(...xs)).toBeLessThan(-60)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(Math.max(...xs) - Math.min(...xs))
    expect(b.every((p) => p.every(Number.isFinite))).toBe(true)
  })
  it('glazes spread outwards', () => {
    const g = glazes(blob(0, 0, 100, 60, 4), 0, 0, 30, 2)
    const extent = (p: typeof g[number]) => Math.max(...p.map(([x]) => Math.abs(x)))
    expect(g).toHaveLength(30)
    expect(extent(g[0])).toBeLessThan(extent(g[29]))
  })
  it('places lines in free space, reading downwards, until the sheet is full', () => {
    const W = 1600, H = 900, bw = 600, bh = 160, gap = 40
    const prev: Box[] = []
    for (let i = 0; i < 20; i++) {
      const at = placeBox(prev, bw, bh, W, H, gap, i + 1)
      if (!at) break
      const box = { x0: at[0] - bw / 2, y0: at[1] - bh / 2, x1: at[0] + bw / 2, y1: at[1] + bh / 2 }
      for (const p of prev) expect(box.x0 < p.x1 + gap && box.x1 > p.x0 - gap && box.y0 < p.y1 + gap && box.y1 > p.y0 - gap).toBe(false)
      expect(box.x0).toBeGreaterThanOrEqual(W * 0.05 - 1e-6)
      expect(box.x1).toBeLessThanOrEqual(W * 0.95 + 1e-6)
      expect(box.y1).toBeLessThanOrEqual(H * 0.9 + 1e-6)
      if (prev.length === 1) expect(at[1]).toBeGreaterThan(prev[0].y1)
      prev.push(box)
    }
    expect(prev.length).toBeGreaterThanOrEqual(3)
    expect(placeBox(prev, bw, bh, W, H, gap, 99)).toBeNull()
  })
})
