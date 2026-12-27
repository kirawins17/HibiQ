import { describe, expect, it } from 'vitest'
import { paletteFromPixels, parseHex, RED_GLOW, rgbToHsl, WARM_GLOW, type RGB } from './palette'

const cover = (...parts: [RGB, number][]) => parts.flatMap(([c, n]) => Array.from({ length: n }, () => c))
const hue = (h: string) => Math.round(rgbToHsl(parseHex(h))[0] * 360)
const apart = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d) }

describe('the light around the cover', () => {
  it('a black cover glows red, with or without white writing or a trace of tint', () => {
    expect(paletteFromPixels(cover([[4, 4, 5], 1600])).glow).toEqual(RED_GLOW)
    expect(paletteFromPixels(cover([[6, 6, 6], 1400], [[240, 240, 240], 200])).glow).toEqual(RED_GLOW)
    expect(paletteFromPixels(cover([[10, 8, 8], 1585], [[90, 50, 40], 15])).glow).toEqual(RED_GLOW)
  })
  it('a white or pale grey cover glows warm white', () => {
    expect(paletteFromPixels(cover([[245, 245, 245], 1500], [[20, 20, 20], 100])).glow).toEqual(WARM_GLOW)
  })
  it('a black cover with a real colour on it glows in that colour', () => {
    const g = paletteFromPixels(cover([[5, 5, 5], 1400], [[235, 180, 40], 200])).glow!
    expect(hue(g[0])).toBeGreaterThan(30)
    expect(hue(g[0])).toBeLessThan(55)
  })
  it('the two colours never clash: at most 70 degrees apart, even on a red and green cover', () => {
    for (const px of [cover([[200, 30, 30], 800], [[30, 170, 60], 800]), cover([[230, 30, 120], 900], [[80, 190, 230], 300]), cover([[60, 60, 220], 1600]), cover([[240, 140, 30], 800], [[230, 60, 60], 800])]) {
      const g = paletteFromPixels(px).glow!
      expect(apart(g[0], g[1])).toBeLessThanOrEqual(71)
    }
  })
  it('a brown cover is lifted into light, not left as mud', () => {
    const [h, s, l] = rgbToHsl(parseHex(paletteFromPixels(cover([[92, 70, 44], 1600])).glow![0]))
    expect(h).toBeGreaterThan(0)
    expect(s).toBeGreaterThan(0.7)
    expect(l).toBeGreaterThan(0.55)
  })
})
