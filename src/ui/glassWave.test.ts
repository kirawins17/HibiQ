import { describe, expect, it } from 'vitest'
import { newWave } from './glassWave'
import { GLASS_MS, SWEEP_MS } from './GlassSwap'

describe('the album switch wave (3.12)', () => {
  it('comes from every side and never from the same one twice running', () => {
    const seen = new Set<number>()
    let last = -1
    for (let i = 0; i < 400; i++) {
      const w = newWave(last)
      expect(w.dir).not.toBe(last)
      expect(Math.hypot(w.ux, w.uy)).toBeCloseTo(1)
      seen.add((last = w.dir))
    }
    expect(seen.size).toBe(8)
  })
  it('has its own shape each time', () => {
    const a = newWave(), b = newWave()
    expect(a.mask).not.toBe(b.mask)
  })
  it('takes between 1.2 and 1.6 s', () => {
    for (const ms of [GLASS_MS, SWEEP_MS]) { expect(ms).toBeGreaterThanOrEqual(1200); expect(ms).toBeLessThanOrEqual(1600) }
  })
})
