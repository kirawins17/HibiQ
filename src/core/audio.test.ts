import { describe, expect, it } from 'vitest'
import { beatPeriod } from './audio'

const near = (a: number, b: number) => Math.abs(a - b) < 0.02

describe('beatPeriod', () => {
  it('reads a steady beat', () => {
    expect(near(beatPeriod(Array(10).fill(0.5)), 0.5)).toBe(true)
  })
  it('is not dragged down by missed beats (174 BPM, every other gap doubled)', () => {
    const p = 60 / 174
    const gaps = [p, 2 * p, p, 2 * p, p, 2 * p, p, p, 2 * p, p]
    expect(near(beatPeriod(gaps), p)).toBe(true)
  })
  it('is not dragged up by kick tails at a slow tempo (72 BPM)', () => {
    const p = 60 / 72
    const gaps = [p, p, 0.35, p - 0.35, p, p, p, 0.36, p - 0.36, p, p]
    expect(near(beatPeriod(gaps), p)).toBe(true)
  })
  it('tolerates timing jitter', () => {
    const p = 60 / 140
    const gaps = [p + 0.02, p - 0.015, p, p + 0.01, 2 * p - 0.01, p - 0.02, p + 0.015]
    expect(near(beatPeriod(gaps), p)).toBe(true)
  })
})
