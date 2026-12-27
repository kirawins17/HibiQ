import { describe, expect, it } from 'vitest'
import { SNAKE, SNAKE_LENGTH, headAt, lightSize, links } from './edgeSnake'

describe('the edge snake (3.12)', () => {
  it('lights under a third of the edge and fades to nothing behind the head', () => {
    expect(SNAKE_LENGTH).toBeLessThan(1 / 3)
    expect(links[0].back).toBe(0)
    for (let i = 1; i < links.length; i++) expect(links[i].alpha).toBeLessThan(links[i - 1].alpha)
    expect(links[links.length - 1].alpha).toBeCloseTo(0)
  })
  it('has no gaps between its lights, from a small window to 4K', () => {
    for (const [w, h] of [[600, 900], [1280, 800], [3840, 2160]]) {
      const apart = 2 * (w + h) * SNAKE_LENGTH / (SNAKE - 1)
      // the last link is 0.7 of the size; neighbours still overlap by more than half
      expect(lightSize(w, h) * 0.7).toBeGreaterThan(apart * 2)
    }
  })
  it('always moves forwards', () => {
    for (let t = 0; t < 30; t += 0.05) {
      const d = (headAt(t + 0.05, 1) - headAt(t, 1) + 1) % 1
      expect(d).toBeGreaterThan(0)
      expect(d).toBeLessThan(0.02)
    }
  })
})
