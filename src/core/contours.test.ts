import { describe, expect, it } from 'vitest'
import { contours, seeded, terrain, type Seg } from './contours'

const trace = (f: (x: number, y: number) => number, step = 0.5) => {
  const out: { s: Seg; index: boolean }[] = []
  contours(f, 200, 200, 10, step, 100, (s, index) => out.push({ s, index }))
  return out
}

describe('contour lines', () => {
  it('lies on the height it traces', () => {
    const cone = (x: number, y: number) => Math.hypot(x - 1, y - 1)
    const lines = trace(cone)
    expect(lines.length).toBeGreaterThan(20)
    for (const { s } of lines) {
      const z = cone(s[0] / 100, s[1] / 100)
      expect(Math.abs(z / 0.5 - Math.round(z / 0.5))).toBeLessThan(0.06)
    }
  })
  it('draws nothing on flat ground and marks every fifth line', () => {
    expect(trace(() => 0.3)).toHaveLength(0)
    const ramp = trace((x) => x * 3 + 0.01, 0.5)
    expect(ramp.some((l) => l.index)).toBe(true)
    expect(ramp.filter((l) => l.index).length).toBeLessThan(ramp.length / 2)
  })
  it('gives a song the same map every time, and another song another', () => {
    const at = (id: string) => terrain(seeded(id))(1.3, 0.7)
    expect(at('a')).toBe(at('a'))
    expect(at('a')).not.toBe(at('b'))
  })
})
