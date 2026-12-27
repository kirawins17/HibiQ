import { beforeEach, expect, test } from 'vitest'
import { cleanWalk, clearWalkers, setWalker, takeWalkers, walkerList, walkersToSend, type Walk } from './walkers'

const at = (x: number): Walk => [1, x, 0, 0, 0, 0]
beforeEach(clearWalkers)

test('only six sane numbers are a place', () => {
  expect(cleanWalk(at(3))).toEqual(at(3))
  for (const bad of [null, {}, [1, 2], [1, NaN, 0, 0, 0, 0], [1, 5000, 0, 0, 0, 0], [1, '3', 0, 0, 0, 0], [1, 0, 0, 0, 0, 9]]) expect(cleanWalk(bad)).toBeNull()
})
test('the host passes on only news, and drops people who leave or go quiet', () => {
  setWalker('a', at(1), 0)
  setWalker('b', at(2), 0)
  expect(walkersToSend(10)).toHaveLength(2)
  expect(walkersToSend(20)).toBeNull()
  setWalker('b', null, 30)
  expect(walkersToSend(40)).toEqual([['a', at(1)]])
  expect(walkersToSend(6000)).toEqual([])
})
test("a member takes the host's list, leaving out what is not a place", () => {
  setWalker('old', at(1))
  takeWalkers([['a', at(4)], ['b', 'nonsense'], 7])
  expect(walkerList()).toEqual([['a', at(4)]])
  takeWalkers('nonsense')
  expect(walkerList()).toEqual([])
})

test('lets a friend sit on the ground and turn round and round', () => {
  expect(cleanWalk([1, 0, 0, 0, 0, 5])).toEqual([1, 0, 0, 0, 0, 5])
  expect(cleanWalk([1, 0, 0, 0, Math.PI * 9, 0])![4]).toBeCloseTo(Math.PI)
  expect(cleanWalk([1, 0, 0, 0, 0, 8])).toBeNull()
})
