import { describe, expect, it } from 'vitest'
import { drift, hang, signLook } from './neonScene'

describe('neon sign per song', () => {
  it('is the same every time for a song and varies between songs', () => {
    expect(signLook('a')).toEqual(signLook('a'))
    const all = Array.from({ length: 60 }, (_, i) => signLook('song ' + i))
    for (const k of ['side', 'tube', 'frame'] as const) expect(new Set(all.map((l) => l[k])).size).toBe(k === 'side' ? 2 : 3)
    expect(all.every((l) => Math.abs(l.tilt) <= 2.4 && Math.abs(l.coverTilt) <= 5)).toBe(true)
  })
  it('never hangs over the top bar, the water or the sign itself, at any window size', () => {
    for (const [w, h] of [[1280, 800], [900, 600], [600, 900], [2560, 1440], [420, 860]]) for (let i = 0; i < 40; i++) {
      const top = 112, floor = h * 0.63
      const { cover: c, sign: s } = hang(w, h, top, floor, signLook('s' + i))
      for (const b of [c, s]) {
        expect(b.x - b.w / 2).toBeGreaterThanOrEqual(0)
        expect(b.x + b.w / 2).toBeLessThanOrEqual(w)
        expect(b.y - b.h / 2).toBeGreaterThanOrEqual(top - 1)
        expect(b.y + b.h / 2).toBeLessThanOrEqual(floor + 1)
      }
      const apart = Math.abs(c.x - s.x) >= (c.w + s.w) / 2 || Math.abs(c.y - s.y) >= (c.h + s.h) / 2
      expect(apart, `${w}x${h} #${i}`).toBe(true)
    }
  })
  it('drifts only a little', () => {
    for (let t = 0; t < 200; t += 1.7) {
      const d = drift(t, 1, 2, 800)
      expect(Math.hypot(d.x, d.y)).toBeLessThan(16)
      expect(Math.abs(d.r)).toBeLessThan(0.6)
    }
  })
})
