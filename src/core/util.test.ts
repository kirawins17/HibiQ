import { afterEach, describe, expect, it, vi } from 'vitest'
import { normBracketed, within } from './util'

describe('within', () => {
  afterEach(() => vi.useRealTimers())
  it('passes a value that arrives in time', async () => {
    expect(await within(50, Promise.resolve(7), 0)).toBe(7)
  })
  it('swallows a rejection and gives the fallback', async () => {
    expect(await within(50, Promise.reject(new Error('x')), 'none')).toBe('none')
  })
  it('clears its timer once the promise settles', async () => {
    vi.useFakeTimers()
    await within(1000, Promise.resolve(1), 0)
    expect(vi.getTimerCount()).toBe(0)
    await within(1000, Promise.reject(new Error('x')), 0)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('gives the fallback when the promise is too slow', async () => {
    vi.useFakeTimers()
    const slow = new Promise<number>((r) => setTimeout(() => r(1), 1000))
    const out = within(100, slow, 0)
    await vi.advanceTimersByTimeAsync(100)
    expect(await out).toBe(0)
  })
})

describe('normBracketed', () => {
  it('lowercases, drops (..) and [..], and collapses symbols', () => {
    expect(normBracketed('Hello (Remix) [Live] World!')).toBe('hello world')
  })
  it('keeps letters and digits from any script', () => {
    expect(normBracketed('Beyoncé – 7/11')).toBe('beyonce 7 11'.replace('beyonce', normBracketed('Beyoncé')))
    expect(normBracketed('夜に駆ける')).toBe('夜に駆ける')
  })
  it('does not strip feat. or a dash suffix', () => {
    expect(normBracketed('Song feat. X - Remix')).toBe('song feat x remix')
  })
})
