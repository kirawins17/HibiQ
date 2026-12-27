import { describe, expect, it } from 'vitest'
import { bareKey } from './bare'
import { clearOf } from '@/ui/Notices'

const key = (k: string, mod = {}) => bareKey({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mod })
describe('keys while everything is hidden', () => {
  it('H and Esc bring it back, other shortcuts with H do not', () => {
    expect(key('h')).toBe('back')
    expect(key('H')).toBe('back')
    expect(key('Escape')).toBe('back')
    expect(key('h', { ctrlKey: true })).toBe('pass')
  })
  it('keys that open something do nothing', () => {
    for (const k of ['/', '?', 'p', 'P', 'g', 'Tab']) expect(key(k)).toBe('swallow')
    expect(key('k', { ctrlKey: true })).toBe('swallow')
  })
  it('playback keys keep working', () => {
    for (const k of [' ', 'ArrowUp', 'ArrowRight', 'm', '3']) expect(key(k)).toBe('pass')
  })
})

describe('notices keep off the video', () => {
  // 3.12: the column rests under the top bar
  const band = { top: 76, bottom: 166 }
  it('stay centred when the video is clear of them', () => {
    expect(clearOf(null, band, 1400)).toEqual({ left: 0, right: 0, drop: 0 })
    expect(clearOf({ left: 1032, right: 1388, top: 40, bottom: 250 }, band, 1400)).toEqual({ left: 0, right: 0, drop: 0 })
    expect(clearOf({ left: 600, right: 900, top: 480, bottom: 690 }, band, 1400)).toEqual({ left: 0, right: 0, drop: 0 })
  })
  it('move beside it, or below it when neither side has room', () => {
    expect(clearOf({ left: 532, right: 888, top: 40, bottom: 250 }, band, 900)).toEqual({ left: 0, right: 368, drop: 0 })
    expect(clearOf({ left: 132, right: 488, top: 40, bottom: 250 }, band, 500)).toEqual({ left: 0, right: 0, drop: 184 })
  })
})
