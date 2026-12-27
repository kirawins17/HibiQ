import { describe, expect, it } from 'vitest'
import { GROUNDS } from './grounds'
import { plantGarden, typed, typedAt, type Box } from './grow'

const measure = (t: string, px: number) => Array.from(t).length * px * 0.5
const BOXES: Box[] = [{ x: 20, y: 70, w: 1240, h: 570 }, { x: 14, y: 70, w: 872, h: 376 }, { x: 12, y: 70, w: 576, h: 620 }]
const LINES = ['bloom', 'I know the feeling haunts you', 'And every single streetlight on the avenue remembers all the promises we made before the summer ended', 'あなたのこえがきこえたよるのまちで', 'बात होंठों तक आकर रुक जाती है', 'I', '...']
const line = (text: string) => ({ start: 1000, end: 4000, words: text.split(' ').map((w, i, a) => ({ text: w, start: 1000 + (i * 3000) / a.length, end: 1000 + ((i + 1) * 3000) / a.length })) })
const grow = (text: string, box: Box, seed = 7, lean = false) => plantGarden({ line: line(text), box, size: 1, seed, lean, measure })

describe('type garden', () => {
  it('sets every line inside its box, large, with all its words in order', () => {
    for (const box of BOXES) for (const text of LINES) {
      const g = grow(text, box)
      expect(g.rows.flatMap((r) => r.words.map((w) => w.text)).join('')).toBe(text.replace(/ /g, ''))
      for (const r of g.rows) {
        expect(r.x).toBeGreaterThanOrEqual(box.x)
        expect(r.x + r.w).toBeLessThanOrEqual(box.x + box.w + 0.5)
        expect(r.y - g.fs * 0.8).toBeGreaterThanOrEqual(box.y)
        expect(r.y + g.fs * 0.25).toBeLessThanOrEqual(box.y + box.h)
      }
      expect(g.fs).toBeGreaterThan(24)
    }
  })

  it('keeps roses in the box and off the rows of text they do not touch', () => {
    for (const box of BOXES) for (const text of LINES) for (let seed = 1; seed < 40; seed++) {
      const g = grow(text, box, seed)
      for (const p of g.plants.filter((x) => x.R)) {
        const x = p.pts[p.pts.length - 2], y = p.pts[p.pts.length - 1]
        expect(y - p.R).toBeGreaterThanOrEqual(box.y - 1)
        expect(y + p.R * 0.9).toBeLessThanOrEqual(box.y + box.h + 1)
        expect(x - p.R).toBeGreaterThanOrEqual(box.x - 1)
        expect(x + p.R).toBeLessThanOrEqual(box.x + box.w + 1)
        // the middle of a rose never sits on the body of a letter
        for (const r of g.rows) expect(y > r.y - g.fs * 0.42 && y < r.y - g.fs * 0.04).toBe(false)
      }
    }
  })

  it('grows from letters already written, weaving behind and in front', () => {
    const g = grow('I know the feeling haunts you', BOXES[0])
    expect(g.plants.some((p) => p.kind === 'rose')).toBe(true)
    expect(g.plants.some((p) => p.kind === 'tendril')).toBe(true)
    for (const p of g.plants) {
      expect(p.t0).toBeGreaterThan(g.start - 41)
      expect(p.t0).toBeLessThan(g.end + 200)
      expect([...p.pts].every(Number.isFinite)).toBe(true)
      expect(new Set(p.front).size).toBe(2)
      expect(p.pts.length).toBeLessThanOrEqual(256) // paint.ts moves them in a buffer this long
    }
  })

  it('keeps letters together where the line has no space', () => {
    const words = [...'あなたの'].map((text, i) => ({ text, start: i * 300, end: i * 300 + 300 }))
    const [row] = plantGarden({ line: { start: 0, end: 1200, words, text: 'あなたの' }, box: BOXES[0], size: 1, seed: 1, lean: false, measure }).rows
    expect(row.words[1].x).toBeCloseTo(row.words[0].x + row.words[0].w, 3)
  })

  it('is the same garden every time, and a lighter one on a slow PC', () => {
    expect(grow(LINES[1], BOXES[0])).toEqual(grow(LINES[1], BOXES[0]))
    expect(grow(LINES[2], BOXES[0], 7, true).plants.length).toBeLessThan(grow(LINES[2], BOXES[0]).plants.length)
  })

  it('writes a word while it is sung', () => {
    const w = { start: 1000, end: 1600, letters: [...'feeling'] }
    expect(typed(w, 900)).toBe(0)
    expect(typed(w, 1000)).toBeGreaterThan(0)
    expect(typed(w, 1600)).toBe(7)
    expect(typedAt(w, 6)).toBeLessThan(1600)
  })
})

describe('the ten grounds', () => {
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  it.each(GROUNDS)('$name: words read, flowers show', (g) => {
    expect(ratio(g.ink, g.ground)).toBeGreaterThan(4.5)
    expect(ratio(g.vine, g.ground)).toBeGreaterThan(2.4)
    expect(ratio(g.rose, g.ground)).toBeGreaterThan(2.4)
    expect(ratio(g.petal, g.rose)).toBeGreaterThan(1.7)
  })
  it('has ten, each once', () => expect(new Set(GROUNDS.map((g) => g.id)).size).toBe(10))
})
