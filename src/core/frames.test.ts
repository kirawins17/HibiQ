import { afterEach, describe, expect, it, vi } from 'vitest'

describe('frame limiter', () => {
  afterEach(() => vi.resetModules())
  it('passes through uncapped, halves 60 Hz at 30 fps, and cancels', async () => {
    let q: FrameRequestCallback[] = []
    const real = window.requestAnimationFrame
    window.requestAnimationFrame = (cb) => q.push(cb)
    const tick = (t: number) => {
      const r = q
      q = []
      r.forEach((f) => f(t))
    }
    const { installFrameLimiter, limitFrames } = await import('./frames')
    installFrameLimiter()
    let n = 0
    const loop = () => {
      n++
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
    for (let i = 1; i <= 60; i++) tick((i * 1000) / 60)
    expect(n).toBe(60)
    limitFrames(30)
    n = 0
    for (let i = 61; i <= 120; i++) tick((i * 1000) / 60)
    expect(n).toBeGreaterThanOrEqual(29)
    expect(n).toBeLessThanOrEqual(31)
    const no = vi.fn()
    cancelAnimationFrame(requestAnimationFrame(no))
    // one callback cancelling another in the same batch
    const id = { v: 0 }
    const late = vi.fn()
    requestAnimationFrame(() => cancelAnimationFrame(id.v))
    id.v = requestAnimationFrame(late)
    for (let i = 121; i <= 130; i++) tick((i * 1000) / 60)
    expect(no).not.toHaveBeenCalled()
    expect(late).not.toHaveBeenCalled()
    window.requestAnimationFrame = real
  })
})
