import { describe, expect, it } from 'vitest'
import { albumPal, clamp, hex, mix, mulberry, rgb, shift } from './kit'

describe('colour helpers', () => {
  it('parses hex, short hex and rgb() strings', () => {
    expect(rgb('#ff8000')).toEqual([255, 128, 0])
    expect(rgb('#0f0')).toEqual([0, 255, 0])
    expect(rgb('rgb(10, 20, 30)')).toEqual([10, 20, 30])
  })
  it('round trips and mixes toward white or black', () => {
    expect(hex(rgb('#123456'))).toBe('#123456')
    expect(mix('#000000', 255, 1)).toBe('#ffffff')
    expect(mix('#ffffff', 0, 0.5)).toBe('#808080')
  })
  it('hue shift keeps a valid, different colour', () => {
    const c = shift('#ff2a9d', 120)
    expect(c).toMatch(/^#[0-9a-f]{6}$/)
    expect(c).not.toBe('#ff2a9d')
  })
  it('builds a five colour palette from the album accents', () => {
    const p = albumPal('#ff2a9d', '#7a4bff')
    expect(p).toHaveLength(5)
    expect(p.slice(0, 2)).toEqual(['#ff2a9d', '#7a4bff'])
    for (const c of p) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('randomness', () => {
  it('is seeded and in range', () => {
    const a = mulberry(42), b = mulberry(42)
    for (let i = 0; i < 50; i++) {
      const x = a()
      expect(x).toBe(b())
      expect(clamp(x)).toBe(x)
    }
  })
})
