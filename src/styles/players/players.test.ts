import { describe, expect, it } from 'vitest'
import type { Line } from '@/core/lyrics/types'
import { fmtRemain, fmtTime, rowOf, wordAt, wordFill, wordPulse, wrapRows } from './timing'

const line: Line = {
  index: 0, start: 1000, end: 3000, text: 'one two three', kind: 'main',
  words: [{ text: 'one', start: 1000, end: 1500 }, { text: 'two', start: 1500, end: 2200 }, { text: 'three', start: 2200, end: 3000 }],
}

describe('player timing', () => {
  it('formats elapsed and remaining like a player screen', () => {
    expect(fmtTime(0)).toBe('0:00')
    expect(fmtTime(61_900)).toBe('1:01')
    expect(fmtTime(-5)).toBe('0:00')
    expect(fmtRemain(30_000, 96_000)).toBe('-1:06')
    expect(fmtRemain(96_000, 96_000)).toBe('-0:00')
  })
  it('finds the sung word and how far into it the singer is', () => {
    expect(wordAt(line, 900)).toBe(-1)
    expect(wordAt(line, 1600)).toBe(1)
    expect(wordAt(line, 9000)).toBe(2)
    expect(wordFill(line, 1, 1850)).toBeCloseTo(0.5)
    expect(wordFill(line, 2, 1000)).toBe(0)
  })
  it('wraps words greedily and keeps over-wide words on their own row', () => {
    expect(wrapRows([40, 40, 40], 5, 90)).toEqual([[0, 1], [2]])
    expect(wrapRows([200, 10], 5, 90)).toEqual([[0], [1]])
    expect(wrapRows([], 5, 90)).toEqual([])
    expect(rowOf([[0, 1], [2]], 2)).toBe(1)
    expect(rowOf([[0, 1], [2]], -1)).toBe(0)
  })
  it('pulses on word onsets and is silent outside the line', () => {
    expect(wordPulse(line, 1000)).toBeCloseTo(1)
    expect(wordPulse(line, 1400)).toBeLessThan(0.2)
    expect(wordPulse(line, 5000)).toBe(0)
  })
})
