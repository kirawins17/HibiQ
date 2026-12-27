import { describe, expect, it } from 'vitest'
import { BARS, makeEq, stepEq, strokes } from './retro'

const flat = (v: number) => new Float32Array(BARS).fill(v)

describe('the level display', () => {
  it('rests dark when there is nothing to show', () => {
    expect(stepEq(makeEq(), flat(0), 50)).toBe(false)
  })
  it('jumps up with the sound and comes down by itself, the caps last', () => {
    const eq = makeEq()
    stepEq(eq, flat(0.8), 50)
    expect(eq.bar[0]).toBeCloseTo(0.8)
    stepEq(eq, flat(0), 100)
    expect(eq.bar[0]).toBeLessThan(0.8)
    expect(eq.cap[0]).toBeCloseTo(0.8)
    let steps = 0
    while (stepEq(eq, flat(0), 50) && steps < 100) steps++
    expect(steps).toBeLessThan(60)
    expect(eq.cap[0]).toBe(0)
  })
  it('never passes full scale', () => {
    const eq = makeEq()
    stepEq(eq, flat(4), 50)
    expect(eq.bar[3]).toBe(1)
  })
})
it('digits light the strokes of a seven-segment clock', () => {
  expect(strokes('8')).toHaveLength(7)
  expect(strokes('1')).toBe('12')
  expect(strokes('x')).toBe('')
})
