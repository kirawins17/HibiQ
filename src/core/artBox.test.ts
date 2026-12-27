import { describe, expect, it } from 'vitest'
import { artBox } from './artBox'

const N = 100
type C = [number, number, number, number]
/** a picture of `bg` with boxes of noise-like art or plain colour on it */
const pic = (bg: C, boxes: { x: number; y: number; w: number; h: number; c?: C }[]) => {
  const d = new Uint8ClampedArray(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let c = bg
    for (const b of boxes) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) c = b.c ?? [90 + ((x * 7) % 120), 60 + ((y * 5) % 90), 140, 255]
    d.set(c, (y * N + x) * 4)
  }
  return d
}
const BLACK: C = [0, 0, 0, 255], CLEAR: C = [0, 0, 0, 0], BLUE: C = [40, 100, 240, 255], WHITE: C = [255, 255, 255, 255]

describe('the cover inside a player picture', () => {
  it('leaves a full cover alone', () => {
    expect(artBox(pic(BLACK, [{ x: 0, y: 0, w: 100, h: 100 }]), N, 1)).toBeNull()
  })
  it('cuts the bars of a 16:9 video in a 4:3 frame', () => {
    const b = artBox(pic(BLACK, [{ x: 0, y: 12, w: 100, h: 76 }]), N, 4 / 3)!
    expect(b.l + b.r).toBe(0)
    expect(b.t).toBeCloseTo(0.13)
    expect(b.b).toBeCloseTo(0.13)
  })
  it('cuts black, coloured and see-through padding', () => {
    for (const bg of [BLACK, BLUE, CLEAR]) expect(artBox(pic(bg, [{ x: 14, y: 14, w: 72, h: 72 }]), N, 1)).toEqual({ t: 0.15, r: 0.15, b: 0.15, l: 0.15 })
  })
  it('drops a logo strip under the cover', () => {
    const b = artBox(pic(CLEAR, [{ x: 11, y: 0, w: 78, h: 78 }, { x: 30, y: 84, w: 40, h: 10, c: [30, 215, 96, 255] }]), N, 1)!
    expect(b.t).toBe(0)
    expect(b.b).toBeCloseTo(0.23)
  })
  it('keeps a plain sleeve with a drawing on it, and an empty one', () => {
    expect(artBox(pic(WHITE, [{ x: 42, y: 20, w: 16, h: 60, c: BLACK }]), N, 1)).toBeNull()
    expect(artBox(pic(WHITE, []), N, 1)).toBeNull()
  })
})
