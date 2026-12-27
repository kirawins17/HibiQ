import { describe, expect, it } from 'vitest'
import { align, delayFrom, liveDelayMs, mimeOf } from './cast'

describe('staying in step with the speaker', () => {
  const el = (at: number, paused = false) => ({ at, paused })
  it('leaves a player that is already in step alone', () => {
    expect(align({ state: 'playing', at: 10.1 }, el(10), 9999)).toEqual({})
  })
  it('follows the speaker when it is somewhere else', () => {
    expect(align({ state: 'playing', at: 12 }, el(10), 9999)).toEqual({ seek: 12 })
    expect(align({ state: 'paused', at: 10 }, el(10), 9999)).toEqual({ pause: true })
    expect(align({ state: 'playing', at: 10 }, el(10, true), 9999)).toEqual({ play: true })
  })
  it('waits while the speaker loads, without jumping', () => {
    expect(align({ state: 'buffering', at: 0 }, el(10), 9999)).toEqual({ pause: true })
  })
  it('does not undo what the listener just did', () => {
    expect(align({ state: 'playing', at: 10 }, el(90, true), 200)).toEqual({})
  })
})

it('knows a file by its name, whatever Windows calls it', () => {
  expect(mimeOf({ name: 'a.MP3', type: '' })).toBe('audio/mpeg')
  expect(mimeOf({ name: 'a.flac', type: 'audio/x-flac' })).toBe('audio/flac')
  expect(mimeOf({ name: 'a', type: 'audio/webm' })).toBe('audio/webm')
  expect(mimeOf({ name: 'a', type: 'text/html; x' })).toBe('audio/mpeg')
})

describe('the lyrics wait for a live cast', () => {
  it('takes the middle of the speaker\'s last readings, and needs two', () => {
    expect(delayFrom([])).toBe(0)
    expect(delayFrom([1.5])).toBe(0)
    expect(delayFrom([1.4, 1.6, 9.9, 1.5])).toBe(1.6)
    expect(delayFrom([1.5, -3, NaN, 40, 1.5])).toBe(1.5)
  })
  it('applies only while casting live, with the listener\'s nudge on top', () => {
    const device = { id: 'a', name: 'Speaker', model: '' }
    expect(liveDelayMs({ live: true, device, delay: 1.5, nudge: 200 })).toBe(1700)
    expect(liveDelayMs({ live: false, device, delay: 1.5, nudge: 200 })).toBe(0)
    expect(liveDelayMs({ live: true, device: null, delay: 1.5, nudge: 0 })).toBe(0)
    expect(liveDelayMs({ live: true, device, delay: 0.1, nudge: -500 })).toBe(0)
  })
})

describe('the live cast capture mode', () => {
  it('starts unknown', async () => {
    const { useCast } = await import('./cast')
    expect(useCast.getState().capture).toBe('')
  })
})
