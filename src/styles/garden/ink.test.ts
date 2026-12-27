import { describe, expect, it } from 'vitest'
import { farthest, flow, rim } from './ink'

describe('the ink', () => {
  it('starts as nothing and ends covering every corner', () => {
    for (const [x, y] of [[0, 0], [60, 90], [640, 400], [1280, 800]]) {
      const R = farthest(x, y, 1280, 800)
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2
        expect(rim(a, 0, R)).toBe(0)
        expect(rim(a, 1, R)).toBeGreaterThanOrEqual(R)
      }
    }
  })
  it('covers more with every step: the waves drift, the ink as a whole never draws back', () => {
    const mean = (k: number) => Array.from({ length: 144 }, (_, i) => rim((i / 144) * Math.PI * 2, flow(k), 900)).reduce((a, b) => a + b) / 144
    for (let k = 0; k < 0.99; k += 0.02) expect(mean(k + 0.02)).toBeGreaterThan(mean(k))
  })
  it('never lets the old colour back in by more than a hair, anywhere on the rim', () => {
    for (let i = 0; i < 144; i++) {
      let far = 0
      for (let k = 0; k <= 1; k += 0.01) { const r = rim((i / 144) * Math.PI * 2, flow(k), 900); expect(far - r).toBeLessThan(900 * 0.02); far = Math.max(far, r) }
    }
  })
})
