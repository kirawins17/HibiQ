import { describe, expect, it } from 'vitest'
import type { Line } from '@/core/lyrics/types'
import { sectionStarts, timingLevel } from './Pass'

const L = (i: number, start: number, end: number): Line => ({ index: i, start, end, text: 'x', words: [{ text: 'x', start, end }], kind: 'main' })

describe('pass sections', () => {
  it('splits on gaps and caps gapless runs', () => {
    expect(sectionStarts([L(0, 0, 1000), L(1, 1200, 2000), L(2, 6000, 7000)])).toEqual([0, 2])
    const run = Array.from({ length: 20 }, (_, i) => L(i, i * 1000, i * 1000 + 900))
    expect(sectionStarts(run)).toEqual([0, 8, 16])
    expect(sectionStarts([])).toEqual([])
  })
  it('timing level spikes at a word onset and idles between lines', () => {
    const l = L(0, 1000, 3000)
    expect(timingLevel(l, 1010)).toBeGreaterThan(timingLevel(l, 2800))
    expect(timingLevel(l, 9000)).toBeLessThan(0.1)
    expect(timingLevel(undefined, 0)).toBeLessThan(0.1)
  })
})
