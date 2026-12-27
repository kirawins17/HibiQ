import { expect, it } from 'vitest'
import { nearest } from './StyleWheel'
it('the wheel always turns the short way round', () => {
  expect(nearest(0, 23, 24)).toBe(-1)
  expect(nearest(23, 0, 24)).toBe(24)
  expect(nearest(5, 9, 24)).toBe(9)
  expect(nearest(-1, 22, 24)).toBe(-2)
})
