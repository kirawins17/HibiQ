import { expect, test } from 'vitest'
import { groovePath } from './groove'

const words = (...at: number[]) => [{ start: at[0], end: at[at.length - 1], words: at.map((start) => ({ text: 'la', start, end: start + 200 })) }]
/** the widest swing between two points along the groove; a curve reaches half way to its control point */
const swing = (d: string, from: number, to: number) => Math.max(...[...d.matchAll(/Q([\d.]+) (-?[\d.]+)/g)].filter((m) => +m[1] >= from && +m[1] <= to).map((m) => Math.abs(+m[2] - 5) / 2))

test('the groove swings where there are words and lies still where there are none', () => {
  const d = groovePath(words(...Array.from({ length: 40 }, (_, i) => 40_000 + i * 500)), 100_000)
  expect(swing(d, 42, 58)).toBeGreaterThan(3)
  expect(swing(d, 0, 36)).toBeLessThan(0.4)
  expect(swing(d, 64, 100)).toBeLessThan(0.4)
})
test('no length, no words and words past the end stay inside the box', () => {
  for (const d of [groovePath([], 0), groovePath([], 9000), groovePath(words(-5, 4000, 99_000), 9000)]) {
    expect(d).not.toMatch(/NaN|Infinity/)
    expect(swing(d, 0, 100)).toBeLessThanOrEqual(5)
  }
})
