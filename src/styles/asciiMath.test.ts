import { describe, expect, it } from 'vitest'
import { RAMP, brightness, charForBrightness, hash01, stretch } from './asciiMath'

describe('ascii brightness to char', () => {
  it('maps the ends of the range to blank and the densest mark', () => {
    expect(charForBrightness(0)).toBe(' ')
    expect(charForBrightness(1)).toBe(RAMP[RAMP.length - 1])
  })
  it('only gets denser as brightness rises', () => {
    let last = -1
    for (let i = 0; i <= 100; i++) {
      const at = RAMP.indexOf(charForBrightness(i / 100))
      expect(at).toBeGreaterThanOrEqual(last)
      last = at
    }
  })
  it('clamps out of range and bad input', () => {
    expect(charForBrightness(-3)).toBe(' ')
    expect(charForBrightness(9)).toBe(RAMP[RAMP.length - 1])
    expect(charForBrightness(NaN)).toBe(' ')
  })
  it('gamma below 1 lifts shadows', () => {
    expect(RAMP.indexOf(charForBrightness(0.2, RAMP, 0.6))).toBeGreaterThan(RAMP.indexOf(charForBrightness(0.2)))
  })
  it('weights green over blue in brightness', () => {
    expect(brightness(255, 255, 255)).toBeCloseTo(1)
    expect(brightness(0, 255, 0)).toBeGreaterThan(brightness(0, 0, 255))
  })
  it('stretches a narrow range but leaves a flat cover alone', () => {
    const s = stretch([0.4, 0.5, 0.6])
    expect(s[0]).toBeCloseTo(0)
    expect(s[2]).toBeCloseTo(1)
    expect(Array.from(stretch([0.5, 0.5]))).toEqual([0.5, 0.5])
  })
  it('ignores outliers when stretching and adds contrast', () => {
    const v = Array.from({ length: 200 }, (_, i) => 0.1 + (i / 199) * 0.2)
    v[0] = 0; v[199] = 1 // one stray black and white cell
    const s = stretch(v)
    expect(Math.max(...s)).toBeLessThanOrEqual(1)
    expect(s[100]).toBeGreaterThan(0.4) // mid stays mid-range, not squashed by the outliers
    const sorted = Array.from(s)
    expect(sorted.filter((x) => x > 0.95 || x < 0.05).length).toBeGreaterThan(4) // ends are used
    const a = stretch([0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((x) => x * 0.8), 0)
    expect(a[1]).toBeLessThan(1 / 6) // shadows deeper than linear
    expect(a[5]).toBeGreaterThan(5 / 6) // lights lifted
  })
  it('hash stays in 0..1 and is stable', () => {
    expect(hash01(3, 4, 5)).toBe(hash01(3, 4, 5))
    for (let i = 0; i < 50; i++) { const h = hash01(i, 7); expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(1) }
  })
})
