import { describe, expect, it } from 'vitest'
import { cornerOfBox, keepOut, publishKeepOut } from '@/ui/ytRect'
import { clearOf } from '@/ui/Notices'
import { cornerOf, heightOf } from '@/ui/search/tile'

const at = (corner: string, vw: number, vh: number) => {
  const w = 356
  const h = heightOf(w)
  const x = corner.endsWith('l') ? 12 : vw - w - 12
  const y = corner.startsWith('t') ? 64 : vh - h - 136
  return { x, y: Math.max(12, y), w, h }
}

describe('the tile keep-out', () => {
  it('is empty without a tile', () => {
    expect(keepOut(null, 900, 600)).toEqual({ corner: '', axis: '', l: 0, r: 0, t: 0, b: 0 })
  })
  it('names the corner by the centre of the tile', () => {
    for (const c of ['tl', 'tr', 'bl', 'br'] as const) expect(cornerOfBox(at(c, 900, 600), 900, 600)).toBe(c)
  })
  it('keeps to the free side in a wide window, on the side the tile sits at', () => {
    expect(keepOut(at('br', 1280, 800), 1280, 800)).toMatchObject({ corner: 'br', axis: 'x', r: 380, l: 0, t: 0, b: 0 })
    expect(keepOut(at('tl', 1280, 800), 1280, 800)).toMatchObject({ corner: 'tl', axis: 'x', l: 380, r: 0 })
  })
  it('keeps above or below it in a tall narrow window', () => {
    const k = keepOut(at('br', 600, 900), 600, 900)
    expect(k).toMatchObject({ axis: 'y', l: 0, r: 0, t: 0 })
    expect(k.b).toBeGreaterThan(300)
    expect(keepOut(at('tr', 600, 900), 600, 900)).toMatchObject({ axis: 'y', t: expect.any(Number), b: 0 })
  })
  it('leaves a usable strip at 600x420 in every corner', () => {
    for (const c of ['tl', 'tr', 'bl', 'br'] as const) {
      const k = keepOut(at(c, 600, 420), 600, 420)
      expect(k.axis).toBe('x')
      expect(600 - k.l - k.r).toBeGreaterThanOrEqual(200)
    }
  })
  it('never reserves more than the window', () => {
    const k = keepOut({ x: 0, y: 0, w: 900, h: 600 }, 900, 600)
    expect(Math.max(k.l, k.r, k.t, k.b)).toBeLessThanOrEqual(900)
  })
  it('matches the place tile.ts gives the window', () => {
    const p = { w: 356, ax: 'r' as const, ay: 'b' as const, dx: 12, dy: 136, tucked: false }
    const c = cornerOf(p, 900, 600)
    expect(keepOut({ x: c.x, y: c.y, w: c.w, h: c.h }, 900, 600).corner).toBe('br')
  })
  it('publishes the values and clears them again', () => {
    const style = new Map<string, string>()
    const attrs = new Map<string, string>()
    const root = { style: { setProperty: (k: string, v: string) => void style.set(k, v) }, setAttribute: (k: string, v: string) => void attrs.set(k, v), removeAttribute: (k: string) => void attrs.delete(k) }
    publishKeepOut(root, { x: 532, y: 227, w: 356, h: 237 }, 900, 600)
    expect(style.get('--yt-x')).toBe('532px')
    expect(style.get('--yt-pad-r')).toBe('380px')
    expect(style.get('--yt-pad-b')).toBe('0px')
    expect(attrs.get('data-yt-corner')).toBe('br')
    publishKeepOut(root, null, 900, 600)
    expect(style.get('--yt-w')).toBe('0px')
    expect(style.get('--yt-pad-r')).toBe('0px')
    expect(attrs.has('data-yt-corner')).toBe(false)
  })
})

describe('notices at small sizes', () => {
  const tile = (x: number, y: number, w = 356, h = 237) => ({ left: x, right: x + w, top: y, bottom: y + h })
  // 3.12: the column rests under the top bar, so a tile in a top corner is the one it meets
  const band = { top: 76, bottom: 166 }
  it('use the strip beside the tile at 600x420 in both top corners', () => {
    expect(clearOf(tile(232, 47), band, 600, 300)).toEqual({ left: 0, right: 368, drop: 0 })
    expect(clearOf(tile(12, 47), band, 600, 300)).toEqual({ left: 368, right: 0, drop: 0 })
    expect(clearOf(tile(232, 64), band, 600, 300)).toEqual({ left: 0, right: 368, drop: 0 })
    expect(clearOf(tile(12, 64), band, 600, 300)).toEqual({ left: 368, right: 0, drop: 0 })
  })
  it('leave a tile in a bottom corner alone', () => {
    expect(clearOf(tile(232, 300), band, 600, 300)).toEqual({ left: 0, right: 0, drop: 0 })
  })
})

describe('the notices drop below a wide tile (3.12, was R2-S3 for the egg card)', () => {
  const band = { top: 76, bottom: 166 }
  it('drops just below a tile that covers the whole top', () => {
    expect(clearOf({ left: 132, right: 488, top: 40, bottom: 277 }, band, 500, 300)).toEqual({ left: 0, right: 0, drop: 277 - 76 + 10 })
  })
  it('never drops into the player bar', () => {
    expect(clearOf({ left: 132, right: 488, top: 40, bottom: 700 }, band, 500, 300, 200, 320).drop).toBe(320)
  })
  it('never drops when the cap is used up', () => {
    expect(clearOf({ left: 132, right: 488, top: 40, bottom: 700 }, band, 500, 300, 200, -5).drop).toBe(0)
  })
})
