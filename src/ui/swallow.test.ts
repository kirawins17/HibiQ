import { describe, expect, it } from 'vitest'
import { HOLD } from '@/state/noticeTime'
import { readTime } from '@/state/toast'
import { strand } from './swallow'

const points = (d: string) => d.slice(1, -1).split('L').map((p) => p.split(' ').map(Number))
describe('the strands', () => {
  it('reach from the bubble to the notice as they grow', () => {
    const far = (t: number) => Math.max(...points(strand([100, 50], [60, 90], 6, t)).map(([, y]) => y))
    expect(far(0.2)).toBeLessThan(far(0.6))
    expect(far(1)).toBeGreaterThan(88)
  })
  it('draw something even with no distance left', () => {
    expect(strand([5, 5], [5, 5], 3, 1)).not.toMatch(/NaN/)
  })
})
it('a longer message stays longer, within reason', () => {
  expect(HOLD).toBeGreaterThanOrEqual(3000)
  expect(readTime('Saved')).toBe(HOLD)
  expect(readTime('x'.repeat(70))).toBe(5700)
  expect(readTime('x'.repeat(400))).toBe(9000)
})
