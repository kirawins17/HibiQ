import { describe, expect, it } from 'vitest'
import { DEFAULT_INSETS, fieldSky, layoutSky, skyPoint, starShade, wordScale } from './constellationSky'
import { emWidth } from './textWidth'

const lines = Array.from({ length: 60 }, (_, i) => Array.from({ length: 4 + (i % 7) }, (_, j) => ({ text: 'word' + ((i * 7 + j) % 11) })))
const vp = { w: 1600, h: 900 }
const sky = () => layoutSky(lines, lines.map((_, i) => i % 5), 'a song', vp, 27)

describe('constellation sky', () => {
  it('is stable for a song and differs between songs', () => {
    expect(sky()).toEqual(sky())
    expect(layoutSky(lines, [], 'another song', vp, 27)[3][0].x).not.toBe(sky()[3][0].x)
  })
  it('writes every label clear of the two bars and of its neighbours, long lines and small windows included', () => {
    const long = [Array.from('I keep the engine running underneath a thousand windows while the whole wide city sleeps and never wonders where we are'.split(' '), (text) => ({ text })), [{ text: '夜の街に光が揺れているからあなたを待っている' }]]
    for (const [w, h, px] of [[1280, 800, 21.8], [900, 600, 16], [600, 900, 16]]) {
      const all = layoutSky([...lines.slice(0, 20), ...long], [], 'a song', { w, h }, px)
      all.forEach((fig, i) => {
        const text = [...lines.slice(0, 20), ...long][i]
        const boxes = fig.map((s, j) => {
          const size = px * s.s, width = 10 + 3 * s.s + emWidth(text[j].text) * size
          return { x0: s.x * w - (s.left ? width : 0), x1: s.x * w + (s.left ? 0 : width), y0: s.y * h - size / 2, y1: s.y * h + size / 2 }
        })
        boxes.forEach((b, j) => {
          expect(b.x0).toBeGreaterThanOrEqual(0)
          expect(b.x1).toBeLessThanOrEqual(w)
          expect(b.y0).toBeGreaterThanOrEqual(DEFAULT_INSETS.top - 1)
          expect(b.y1).toBeLessThanOrEqual(h - DEFAULT_INSETS.bottom + 1)
          for (const o of boxes.slice(j + 1)) expect(b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0).toBe(false)
        })
      })
    }
  })
  it('fills the whole window with one even density: no frame around the middle', () => {
    for (const v of [{ w: 1280, h: 800 }, { w: 900, h: 600 }, { w: 600, h: 900 }]) {
      const sung = layoutSky(lines, [], 'a song', v, 20).flat().map((s) => skyPoint(s, v))
      for (const pts of [sung, fieldSky('a song', v)]) {
        // the outer tenth on every side against the middle, stars per area
        const inside = (p: { x: number; y: number }, m: number) => p.x >= m && p.x <= 1 - m && p.y >= m && p.y <= 1 - m
        const mid = pts.filter((p) => inside(p, 0.1)).length / 0.64
        const rim = pts.filter((p) => inside(p, 0) && !inside(p, 0.1)).length / 0.36
        expect(rim / mid).toBeGreaterThan(0.7)
        expect(rim / mid).toBeLessThan(1.5)
        for (const edge of [(p: { x: number; y: number }) => p.x < 0.05, (p: { x: number; y: number }) => p.x > 0.95, (p: { x: number; y: number }) => p.y < 0.05, (p: { x: number; y: number }) => p.y > 0.95]) expect(pts.some(edge)).toBe(true)
      }
    }
  })
  it('has a long tail of sizes: mostly modest words, a few much bigger', () => {
    const all = sky().flat().map((s) => s.s).sort((a, b) => a - b)
    const med = all[all.length >> 1]
    expect(med).toBeLessThan(1.6)
    expect(all.at(-1)! / med).toBeGreaterThan(2.2)
    expect(all.filter((v) => v > 2).length).toBeGreaterThan(all.length * 0.03)
    expect(wordScale(0.999)).toBeLessThanOrEqual(4.2)
  })
  it('is not a grid or a ring: no repeated rows, columns or radii', () => {
    const pts = sky().flat().map((s) => skyPoint(s, vp))
    const bin = (k: 'x' | 'y', n: number) => { const c = new Array(n).fill(0); for (const p of pts) c[Math.min(n - 1, Math.floor(p[k] * n))]++; return c }
    for (const [k, n] of [['x', 20], ['y', 10]] as const) {
      const c = bin(k, n).slice(2, n - 3), mean = c.reduce((a, b) => a + b, 0) / c.length
      expect(Math.max(...c)).toBeLessThan(mean * 2) // roughly even
      expect(Math.min(...c)).toBeGreaterThan(mean * 0.4)
    }
    // nearest-neighbour distances vary (a lattice would give almost one value)
    const nn = pts.slice(0, 200).map((p, i) => Math.min(...pts.map((q, j) => (i === j ? 9 : Math.hypot((p.x - q.x) * 1.78, p.y - q.y)))))
    const m = nn.reduce((a, b) => a + b, 0) / nn.length
    const sd = Math.sqrt(nn.reduce((a, b) => a + (b - m) ** 2, 0) / nn.length)
    expect(sd / m).toBeGreaterThan(0.25)
  })
  it('gives each star its own shade', () => {
    const shades = new Set(sky().flat().map((s) => starShade([255, 60, 160], [120, 90, 255], s).join()))
    expect(shades.size).toBeGreaterThan(200)
  })
})
