import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFeed, edgePace, feedWanted, frameDue, type EdgePace } from './loops'
import type { AudioSourceKind } from './audio'

const idle = { hidden: false, reduced: false, animation: 'chase', camBeat: false, audioLive: false, fxActive: false }

describe('edgePace', () => {
  it('stops while hidden, even with sound', () => {
    expect(edgePace({ ...idle, hidden: true, audioLive: true })).toBe('stop')
  })
  it('drifts at the idle rate with no sound', () => {
    expect(edgePace(idle)).toBe('idle')
  })
  it('runs every frame with sound or an effect flash', () => {
    expect(edgePace({ ...idle, audioLive: true })).toBe('full')
    expect(edgePace({ ...idle, fxActive: true })).toBe('full')
  })
  it('keeps to the idle rate with sound when the tube only breathes', () => {
    expect(edgePace({ ...idle, animation: 'breathe', audioLive: true })).toBe('idle')
    expect(edgePace({ ...idle, animation: 'breathe', audioLive: true, fxActive: true })).toBe('full')
  })
  it('holds a still frame when nothing it draws changes', () => {
    const still: EdgePace = 'static'
    expect(edgePace({ ...idle, animation: 'none' })).toBe(still)
    expect(edgePace({ ...idle, reduced: true, camBeat: true })).toBe(still)
  })
  it('keeps moving when the camera glow follows the beat', () => {
    expect(edgePace({ ...idle, animation: 'none', camBeat: true })).toBe('idle')
  })
})

describe('frameDue', () => {
  it('lets 30 fps through on every other 60 Hz frame', () => {
    expect(frameDue(16.7, 0, 30)).toBe(false)
    expect(frameDue(33.4, 0, 30)).toBe(true)
  })
  it('has no cap at 0', () => expect(frameDue(1, 0, 0)).toBe(true))
})

describe('feedWanted', () => {
  it('needs something playing and a visible window', () => {
    expect(feedWanted({ mode: 'desktop', playing: true, hidden: false })).toBe(true)
    expect(feedWanted({ mode: 'none', playing: false, hidden: false })).toBe(false)
    expect(feedWanted({ mode: 'none', playing: true, hidden: false })).toBe(false)
    expect(feedWanted({ mode: 'desktop', playing: false, hidden: false })).toBe(false)
    expect(feedWanted({ mode: 'desktop', playing: true, hidden: true })).toBe(false)
  })
})

describe('createFeed', () => {
  let kind: AudioSourceKind
  const start = vi.fn(async () => { kind = 'tab' })
  const stop = vi.fn(() => { kind = 'off' })
  const make = () => createFeed({ kind: () => kind, start, stop, graceMs: 4000 })
  beforeEach(() => { vi.useFakeTimers(); kind = 'off'; start.mockClear(); stop.mockClear() })
  afterEach(() => vi.useRealTimers())

  it('does nothing on the start page', () => {
    const f = make()
    f.set(false)
    vi.advanceTimersByTime(10_000)
    expect(start).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
  })
  it('starts at once when playing begins, and only once', async () => {
    const f = make()
    f.set(true)
    f.set(true)
    await Promise.resolve()
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('stops only after the grace, and a quick resume keeps the capture', async () => {
    const f = make()
    f.set(true)
    await Promise.resolve()
    f.set(false)
    vi.advanceTimersByTime(3000)
    f.set(true)
    vi.advanceTimersByTime(10_000)
    expect(stop).not.toHaveBeenCalled()
    f.set(false)
    vi.advanceTimersByTime(4001)
    expect(stop).toHaveBeenCalledTimes(1)
  })
  it('leaves a source the user picked alone', () => {
    kind = 'mic'
    const f = make()
    f.set(true)
    f.set(false)
    vi.advanceTimersByTime(10_000)
    expect(start).not.toHaveBeenCalled()
    expect(stop).not.toHaveBeenCalled()
  })
  it('releases the capture on page hide, and not one it did not start', async () => {
    const f = make()
    f.set(true)
    await Promise.resolve()
    f.dispose()
    expect(stop).toHaveBeenCalledTimes(1)
    kind = 'tab'
    f.dispose()
    expect(stop).toHaveBeenCalledTimes(1)
  })
  it('can start again after a failed start', async () => {
    start.mockRejectedValueOnce(new Error('no'))
    const f = make()
    f.set(true)
    await Promise.resolve()
    await Promise.resolve()
    f.set(true)
    expect(start).toHaveBeenCalledTimes(2)
  })
})
