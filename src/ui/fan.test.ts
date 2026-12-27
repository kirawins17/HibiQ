import { expect, it } from 'vitest'
import { stepFor } from './Fan'
it('the items spread out when there is room and close up in a short window, never overlapping', () => {
  expect(stepFor(6, 600)).toBe(46)
  expect(stepFor(6, 210)).toBe(42)
  expect(stepFor(9, 100)).toBeGreaterThanOrEqual(38)
})
