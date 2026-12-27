import { describe, expect, it } from 'vitest'
import { cornerOf, fitWidth, heightOf, placeAt, wayAround } from './tile'

const [vw, vh] = [1280, 800]
const place = (p: Partial<Parameters<typeof cornerOf>[0]> = {}) => ({ w: 356, ax: 'r' as const, ay: 'b' as const, dx: 12, dy: 136, tucked: false, ...p })
const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })

describe('mini player window', () => {
  it('stays inside the window at any size', () => {
    for (const w of [240, 800, 4000])
      for (const [W, H] of [[1280, 800], [640, 720], [420, 560]]) {
        const c = cornerOf(place({ w, dx: 9000 }), W, H)
        expect(c.x).toBeGreaterThanOrEqual(0)
        expect(c.x + c.w).toBeLessThanOrEqual(W)
        expect(c.y).toBeGreaterThanOrEqual(0)
        expect(c.y + c.h).toBeLessThanOrEqual(H)
      }
    expect(fitWidth(50, vw, vh)).toBe(200)
  })
  it('settles onto an edge it is dropped near, and keeps to it when the app is resized', () => {
    const p = placeAt(vw - 356 - 30, 300, 356, vw, vh)
    expect(p).toMatchObject({ ax: 'r', dx: 12 })
    expect(cornerOf({ ...p, tucked: false }, 1600, 900).x).toBe(1600 - 356 - 12)
  })
  it('leaves a panel alone when it is not in the way, and clears one that is', () => {
    const at = cornerOf(place(), vw, vh)
    expect(wayAround(at, box(0, 0, 200, 200), [], vw, vh)).toEqual({ x: 0, y: 0 })
    const queue = box(790, 140, 1200, 658)
    const bar = box(84, 680, 1196, 780)
    const d = wayAround(at, queue, [bar], vw, vh)!
    expect(at.x + d.x + at.w).toBeLessThanOrEqual(queue.left - 11)
    expect(at.y + d.y + at.h).toBeLessThanOrEqual(bar.top - 4)
  })
  it('never lands on the controls, and says so when nothing is free', () => {
    const at = cornerOf(place(), vw, vh)
    const deck = box(114, 700, 1160, 790)
    const d = wayAround(at, box(860, 72, 1264, 532), [deck], vw, vh)!
    expect(at.y + d.y + heightOf(356)).toBeLessThanOrEqual(deck.top - 4)
    expect(wayAround(cornerOf(place(), 640, 720), box(214, 130, 624, 576), [box(12, 620, 628, 708)], 640, 720)).toBeNull()
  })
})
