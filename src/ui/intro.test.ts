import { describe, expect, it } from 'vitest'
import { bitsFrom, camera, redness, T } from './intro/scene'

const every = Array.from({ length: T.end / 10 }, (_, i) => i * 10)
describe('the startup film', () => {
  it('the light turns red once and back once: never a flash that repeats', () => {
    const v = every.map(redness)
    let turns = 0
    for (let i = 2; i < v.length; i++) if (Math.sign(v[i] - v[i - 1]) * Math.sign(v[i - 1] - v[i - 2]) < 0) turns++
    expect(Math.max(...v)).toBeGreaterThan(0.6)
    expect(turns).toBeLessThanOrEqual(1)
    expect(redness(T.dive)).toBe(0)
    expect(redness(T.ready)).toBe(0)
  })
  it('the camera only ever moves forward, through the logo and out before the words', () => {
    const c = every.map(camera)
    expect(c.every((x, i) => !i || x >= c[i - 1])).toBe(true)
    expect(camera(T.dive)).toBe(0)
    expect(camera(T.out)).toBeGreaterThan(5)
  })
  it('takes one bit per lit cell and knows red from white', () => {
    const w = 8, h = 4
    const d = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(x < 4 ? [255, 255, 255, 255] : [230, 20, 20, 255], (y * w + x) * 4)
    const bits = bitsFrom(d, w, h)
    expect(bits.map((b) => b.red)).toEqual([false, true])
    expect(bitsFrom(new Uint8ClampedArray(w * h * 4), w, h)).toHaveLength(0)
  })
})
