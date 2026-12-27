import { beforeEach, describe, expect, it } from 'vitest'
import { clash, keySteps, pairFit } from './djfit'
import { badPair, heardPhase, learnBeat, likedMoves, rememberChange } from './djMemory'
import { rng } from './syncSim'

const C = { pc: 0, minor: false }
const Am = { pc: 9, minor: true }

describe('which song suits which', () => {
  it('measures keys around the circle of fifths', () => {
    expect(keySteps(C, Am)).toBe(0)
    expect(keySteps(C, { pc: 7, minor: false })).toBe(1)
    expect(keySteps(C, { pc: 6, minor: false })).toBe(6)
    expect(clash(C, { pc: 6, minor: false })).toBe(true)
    expect(clash(C, null)).toBe(false)
  })
  it('prefers a close tempo without ruling a far one out', () => {
    const now = { bpm: 100, genre: 'Pop', energy: 0.6, key: C }
    const near = pairFit(now, { bpm: 101, genre: 'Pop', energy: 0.6, key: Am })
    const far = pairFit(now, { bpm: 138, genre: 'Pop', energy: 0.6, key: Am })
    expect(near.score).toBeGreaterThan(far.score)
    expect(far.score).toBeGreaterThan(near.score * 0.3)
    expect(near.why).toEqual(['same style', '101 BPM fits', 'same energy', 'keys agree'])
  })
  it('puts a song of the same energy above one with the same tempo and another mood', () => {
    const now = { bpm: 100, energy: 0.8 }
    expect(pairFit(now, { bpm: 118, energy: 0.8 }).score).toBeGreaterThan(pairFit(now, { bpm: 100, energy: 0.1 }).score)
  })
})

describe('what it remembers', () => {
  beforeEach(() => localStorage.clear())
  const a = { title: 'One', artist: 'A' }
  const b = { title: 'Two', artist: 'B' }
  it('a pair that was skipped, until it goes well again', () => {
    expect(badPair(a, b)).toBe(false)
    rememberChange(a, b, 'rewind', false)
    expect(badPair(a, b)).toBe(true)
    expect(badPair(b, a)).toBe(false)
    rememberChange(a, b, 'beatBlend', true)
    expect(badPair(a, b)).toBe(false)
  })
  it('which moves were skipped away from', () => {
    for (let i = 0; i < 8; i++) rememberChange(a, b, 'rewind', false)
    const l = likedMoves()
    expect(l('rewind')).toBeLessThan(0.75)
    expect(l('beatBlend')).toBeCloseTo(1)
  })
  it('where the beat falls once it was heard clearly, and nothing from noise', () => {
    const rnd = rng(4)
    for (let i = 0; i < 30; i++) learnBeat('song', 60_130 + i * 500 + rnd() * 20, 500)
    expect(Math.abs(heardPhase('song', 70_000, 500)! - 140)).toBeLessThan(15)
    expect(heardPhase('song', 120_000, 500)).toBeNull()
    let wrong = 0
    for (let k = 0; k < 40; k++) {
      for (let i = 0; i < 40; i++) learnBeat(`noise${k}`, 60_000 + rnd() * 25_000, 500)
      if (heardPhase(`noise${k}`, 70_000, 500) !== null) wrong++
    }
    expect(wrong).toBeLessThanOrEqual(1)
  })
})
