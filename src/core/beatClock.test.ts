import { describe, expect, it } from 'vitest'
import { beatAt, beatFlash, foldBpm } from './beatClock'

describe('beat clock', () => {
  it('folds half and double tempos into the felt range', () => {
    expect(foldBpm(60)).toBe(120)
    expect(foldBpm(174)).toBe(87)
    expect(foldBpm(128)).toBe(128)
    expect(foldBpm(0)).toBe(0)
  })
  it('counts beats from the latest lyric line, so a line lands on a beat', () => {
    const starts = [1000, 5230]
    expect(beatAt(5230, 120, starts).phase).toBe(0)
    expect(beatAt(5230 + 250, 120, starts).phase).toBeCloseTo(0.5)
    expect(beatAt(5230 + 2000, 120, starts)).toMatchObject({ n: 4, bar: true })
    expect(beatAt(5230 + 1500, 120, starts).bar).toBe(false)
    // before any line: counted from the song's start
    expect(beatAt(750, 120, starts)).toMatchObject({ n: 1, id: '-1:1' })
  })
  it('gives each beat its own id', () => {
    const a = beatAt(5300, 120, [5230]).id, b = beatAt(5800, 120, [5230]).id, c = beatAt(5900, 120, [5230]).id
    expect(a).not.toBe(b)
    expect(b).toBe(c)
  })
  it('flashes on the beat and is nearly out by the next', () => {
    expect(beatFlash(0, 500)).toBe(1)
    expect(beatFlash(0.9, 500)).toBeLessThan(0.05)
  })
})
