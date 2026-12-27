import { describe, expect, it } from 'vitest'
import { spotColor } from './Kinetic'

const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

describe('Press Run spot colour', () => {
  it('always lets black ink read on it, and still shows on the paper', () => {
    for (const c of ['#ff00aa', '#1200ff', '#00ff44', '#ffff00', '#220011', '#a0c8ff', '#777777', '#000000', '#ffffff', 'rgb(1,2,3)']) {
      const s = spotColor(c)
      expect(s).toMatch(/^#[0-9a-f]{6}$/)
      expect(contrast(s, '#12100e'), c).toBeGreaterThanOrEqual(4.5)
      expect(contrast(s, '#e9e4d8'), c).toBeGreaterThan(1.4)
    }
  })
})
