import { describe, expect, it } from 'vitest'
import { keyOf } from './tempo'

const RATE = 22050
/** chords (MIDI notes) of one second each, with two overtones */
const play = (chords: number[][]) => {
  const x = new Float32Array(RATE * chords.length)
  chords.forEach((c, k) => {
    for (const n of c) for (const [h, g] of [[1, 1], [2, 0.4], [3, 0.2]]) {
      const w = (2 * Math.PI * 440 * Math.pow(2, (n - 69) / 12) * h) / RATE
      for (let i = 0; i < RATE; i++) x[k * RATE + i] += 0.1 * g * Math.sin(w * i)
    }
  })
  return x
}
const maj = (r: number) => [r, r + 4, r + 7]
const min = (r: number) => [r, r + 3, r + 7]

describe('key counting', () => {
  it('hears the key of simple progressions', () => {
    expect(keyOf(play([min(57), min(62), maj(64), min(57), min(57)]), RATE)).toEqual({ pc: 9, minor: true }) // Am Dm E Am
    expect(keyOf(play([maj(60), maj(65), maj(55), maj(60), maj(60)]), RATE)).toEqual({ pc: 0, minor: false }) // C F G C
    expect(keyOf(play([maj(62), maj(67), maj(57), maj(62), maj(62)]), RATE)).toEqual({ pc: 2, minor: false }) // D G A D
  })
  it('says nothing for silence', () => {
    expect(keyOf(new Float32Array(RATE * 5), RATE)).toBeNull()
  })
})
