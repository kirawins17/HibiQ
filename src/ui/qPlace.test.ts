import { beforeEach, describe, expect, it } from 'vitest'
import { fanAt, GAP, home, overFan, TAIL, toPx, toSpot, useSpot } from './qPlace'

const LENS = [92, 100, 128, 124, 70]
const ends = (at: { x: number; y: number }, w: number, h: number, avoid = [] as Parameters<typeof fanAt>[3]) => {
  const f = fanAt(at, { w, h }, LENS, avoid)
  return { f, tips: f.angles.map((a, i) => ({ x: at.x + Math.cos((a * Math.PI) / 180) * (GAP + LENS[i] + TAIL), y: at.y + Math.sin((a * Math.PI) / 180) * (GAP + LENS[i] + TAIL) })) }
}
describe("the Q's place", () => {
  beforeEach(() => { localStorage.clear(); useSpot.getState().put(null) })
  it('rests in the corner beside a bar that leaves a gutter, or with no bar', () => {
    expect(home({ left: 84, top: 680 }, 800, 31)).toEqual({ x: 41, y: 746 })
    expect(home(null, 800, 31).y).toBe(746)
  })
  it('rests above a player that reaches into the corner, clear of it', () => {
    expect(home({ left: 10, top: 500 }, 600, 31).y + 31).toBeLessThanOrEqual(500 - 8)
  })
  it('comes back where it was put, and keeps its corner when the window changes size', () => {
    const s = toSpot(1241, 39, 1280, 800, 39)
    expect(toPx(s, 1280, 800, 39)).toEqual({ x: 1241, y: 39 })
    expect(toPx(s, 900, 600, 39)).toEqual({ x: 861, y: 39 })
    useSpot.getState().put(s)
    expect(JSON.parse(localStorage.getItem('hibiq.q-spot')!)).toEqual(s)
  })
  it('never leaves the window, even from a place outside it', () => {
    expect(toPx(toSpot(-500, 9999, 1280, 800, 39), 1280, 800, 39)).toEqual({ x: 39, y: 761 })
  })
})
describe('the fan', () => {
  it('has every word inside the window wherever the Q is', () => {
    for (const [w, h] of [[1280, 800], [1920, 1080], [900, 600]]) for (const fx of [0, 0.3, 0.5, 0.8, 1]) for (const fy of [0, 0.3, 0.5, 0.8, 1]) {
      const { tips } = ends(toPx({ x: fx, y: fy }, w, h, 39), w, h)
      for (const t of tips) expect(t.x >= -1 && t.x <= w + 1 && t.y >= -1 && t.y <= h + 1, `${w}x${h} at ${fx},${fy}: ${JSON.stringify(t)}`).toBe(true)
    }
  })
  it('turns the words on its left the right way up, first word on top', () => {
    const { f } = ends({ x: 1240, y: 400 }, 1280, 800)
    expect(f.flip.filter(Boolean).length).toBeGreaterThanOrEqual(4)
    const y = f.angles.map((a) => Math.sin((a * Math.PI) / 180))
    expect(y[0]).toBeLessThan(y[4])
  })
  it('keeps off the player', () => {
    const bar = { left: 84, top: 680, right: 1196, bottom: 780 }
    const { f } = ends({ x: 41, y: 746 }, 1280, 800, [bar])
    f.angles.forEach((a, i) => expect(746 + Math.sin((a * Math.PI) / 180) * (GAP + LENS[i] / 2)).toBeLessThan(746))
  })
  it('stays open over its words and the Q, not beside them', () => {
    const { f } = ends({ x: 41, y: 746 }, 1280, 800)
    const on = (a: number, d: number) => overFan(Math.cos((a * Math.PI) / 180) * d, Math.sin((a * Math.PI) / 180) * d, f.angles, 290)
    expect(on(f.angles[2], 180)).toBe(true)
    expect(on(170, 40)).toBe(true)
    expect(on(f.angles[2] + 180, 150)).toBe(false)
    expect(on(f.angles[2], 400)).toBe(false)
  })
})
