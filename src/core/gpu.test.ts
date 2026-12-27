import { describe, expect, it, vi } from 'vitest'

/** a stand-in WebGL context that counts its own loss */
function fakeGl() {
  let lost = false
  const lose = vi.fn(() => { lost = true })
  return { isContextLost: () => lost, getExtension: () => ({ loseContext: lose }), lose }
}

describe('gpu guard', () => {
  it('frees the contexts of removed canvases before it makes a new one', async () => {
    const made: ReturnType<typeof fakeGl>[] = []
    HTMLCanvasElement.prototype.getContext = function () {
      const g = fakeGl()
      made.push(g)
      return g as never
    } as never
    const { installGpuGuard, liveContexts } = await import('./gpu')
    installGpuGuard()
    // a style mounts, shows its canvas and leaves, thirty times in a row with no sweep timer running
    for (let i = 0; i < 30; i++) {
      const c = document.createElement('canvas')
      document.body.appendChild(c)
      c.getContext('webgl')
      c.remove()
    }
    const open = made.filter((g) => !g.isContextLost()).length
    expect(made.length).toBe(30)
    expect(open).toBeLessThanOrEqual(9)
    expect(liveContexts()).toBeLessThanOrEqual(9)
  })
})
