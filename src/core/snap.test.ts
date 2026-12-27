import { describe, expect, it } from 'vitest'
import { MINI_SIZES, areaFor, resizeAnchored, snapToCorner } from '../../electron/snap.mjs'

const left = { x: 0, y: 0, width: 1920, height: 1040 } // taskbar takes the bottom 40 px
const right = { x: 1920, y: -200, width: 1280, height: 1024 }
const w = 420, h = 96

describe('mini corner snap', () => {
  it('snaps into the nearest corner when dropped near it', () => {
    expect(snapToCorner({ x: 1920 - w - 30, y: 1040 - h - 20, width: w, height: h }, [left])).toEqual({ x: 1920 - w - 12, y: 1040 - h - 12, width: w, height: h })
    expect(snapToCorner({ x: 5, y: 40, width: w, height: h }, [left])).toEqual({ x: 12, y: 12, width: w, height: h })
  })

  it('leaves it alone away from corners or near only one edge', () => {
    expect(snapToCorner({ x: 700, y: 400, width: w, height: h }, [left])).toBeNull()
    expect(snapToCorner({ x: 10, y: 500, width: w, height: h }, [left])).toBeNull()
  })

  it('uses the display the window is on', () => {
    const b = { x: 1920 + 1280 - w - 20, y: -200 + 30, width: w, height: h }
    expect(areaFor(b, [left, right])).toBe(right)
    expect(snapToCorner(b, [left, right])).toEqual({ x: 1920 + 1280 - w - 12, y: -200 + 12, width: w, height: h })
    // straddling two displays: the one holding most of it wins
    expect(areaFor({ x: 1900, y: 100, width: w, height: h }, [left, right])).toBe(right)
  })

  it('resizes from the hugged corner and stays on screen', () => {
    const small = MINI_SIZES.small
    const br = { x: 1920 - w - 12, y: 1040 - h - 12, width: w, height: h }
    expect(resizeAnchored(br, small, [left])).toEqual({ x: 1920 - 12 - small.width, y: 1040 - 12 - small.height, ...small })
    const tl = { x: 12, y: 12, width: w, height: h }
    expect(resizeAnchored(tl, MINI_SIZES.large, [left])).toEqual({ x: 12, y: 12, ...MINI_SIZES.large })
  })
})
