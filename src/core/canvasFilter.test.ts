import { describe, expect, it } from 'vitest'
import { blurPixels, colourPixels, parseFilter } from './canvasFilter'

describe('canvas filter for WebKit', () => {
  it('reads the filters HibiQ uses', () => {
    expect(parseFilter('blur(5px) saturate(1.7) contrast(1.08) brightness(.78)')).toEqual({ blur: 5, colour: [['saturate', 1.7], ['contrast', 1.08], ['brightness', 0.78]] })
    expect(parseFilter('none')).toEqual({ blur: 0, colour: [] })
  })
  it('blurs softly and keeps the light it was given', () => {
    const w = 41, d = new Uint8ClampedArray(w * w * 4)
    for (let y = 17; y < 24; y++) for (let x = 17; x < 24; x++) d.set([200, 100, 50, 255], (y * w + x) * 4)
    const alpha = () => { let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s }, before = alpha()
    blurPixels(d, w, w, 3)
    const at = (x: number) => d[(20 * w + x) * 4 + 3]
    expect(Math.abs(alpha() / before - 1)).toBeLessThan(0.05)
    for (let x = 20; x < 32; x++) expect(at(x)).toBeGreaterThanOrEqual(at(x + 1)) // fades outward, no step back
    expect(at(26)).toBeGreaterThan(5) // past the old hard edge
    expect(Math.abs(d[(20 * w + 25) * 4] - 200)).toBeLessThan(6) // the colour does not darken at the edge
  })
  it('colours as CSS does', () => {
    const d = new Uint8ClampedArray([200, 100, 50, 255])
    colourPixels(d, [['grayscale', 1]])
    expect(d[0]).toBe(d[1])
    colourPixels(d, [['brightness', 0.5]])
    expect(d[0]).toBeLessThan(65)
  })
})
