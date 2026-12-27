import { describe, expect, it } from 'vitest'
import { placeSticker, type Box } from './stickerPlace'

const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
describe('sticker placement', () => {
  const words: Box[] = [{ x: 60, y: 330, w: 260, h: 80 }, { x: 340, y: 330, w: 240, h: 80 }, { x: 70, y: 440, w: 1300, h: 280 }]
  it('never covers a word and stays on screen', () => {
    for (const at of words) {
      const b = placeSticker(words, at, 1600, 900, 234)
      for (const w of words) expect(hit(b, w)).toBe(false)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y + b.h).toBeLessThanOrEqual(900)
      expect(b.x + b.w).toBeLessThanOrEqual(1600)
    }
  })
  it('lands near the matched word and shrinks when space is tight', () => {
    const b = placeSticker(words, words[0], 1600, 900, 234)
    expect(Math.hypot(b.x - 60, b.y - 330)).toBeLessThan(450)
    const tight = placeSticker([{ x: 0, y: 120, w: 800, h: 560 }], { x: 300, y: 300, w: 100, h: 50 }, 800, 800, 300)
    expect(tight.w).toBeLessThan(300)
  })
})
