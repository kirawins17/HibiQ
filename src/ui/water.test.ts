import { describe, expect, it } from 'vitest'
import { BLEED, Drop, type Target } from './water'

const at = (i: number): Target => ({ x: BLEED + 4 + 26 + i * 52, cy: BLEED + 26, q: 4, r: 22 })
function run(d: Drop, seconds: number, still = false) {
  let droplets = 0
  for (let t = 0; t < seconds * 60; t++) { d.step(1 / 60, 1000 + t * 16.7, still); droplets = Math.max(droplets, d.droplets.length) }
  return droplets
}
const fresh = () => { const d = new Drop(); d.w = 320; d.aim(at(0), 0, false); run(d, 1); return d }

describe('the drop under the open section', () => {
  it('appears in place, full size, without travelling there', () => {
    const d = fresh()
    expect(d.a.x).toBeCloseTo(at(0).x, 0)
    expect(d.size).toBeGreaterThan(0.99)
  })
  it('breaks into droplets on a long jump, runs back together and comes to rest', () => {
    const d = fresh()
    d.aim(at(4), 1000, false)
    expect(run(d, 4)).toBeGreaterThan(0)
    expect(d.droplets).toHaveLength(0)
    expect(d.a.x).toBeCloseTo(at(4).x, 0)
    expect(d.b.x).toBeCloseTo(at(4).x, 0)
    expect(d.busy).toBe(false)
  })
  it('sinks away when nothing is open', () => {
    const d = fresh()
    d.aim(null, 1000, false)
    run(d, 1)
    expect(d.size).toBeLessThan(0.01)
  })
  it('just changes place with motion off', () => {
    const d = fresh()
    d.aim(at(4), 1000, true)
    expect(run(d, 0.05, true)).toBe(0)
    expect(d.a.x).toBe(at(4).x)
    expect(d.ripples).toHaveLength(0)
  })
})
