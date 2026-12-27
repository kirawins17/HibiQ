import { describe, expect, it } from 'vitest'
import { contrast, DEFAULT_PALETTE, hex, hslToRgb, parseHex, rgbToHsl, type Palette } from '@/core/palette'
import type { Line, Word } from '@/core/lyrics/types'
import { WHIPLASH_SETS, apart, climb, FAR, inks, layoutRows, mixedCase, partition, riseIn, riseOut, tokens } from './whiplash-layout'

const line = (words: (string | Partial<Word>)[], index = 0): Line => {
  let t = 1000
  const ws = words.map((w) => {
    const o = typeof w === 'string' ? { text: w } : w
    const word = { text: '', start: t, end: t + 300, ...o } as Word
    t += 300
    return word
  })
  return { index, start: ws[0].start, end: ws[ws.length - 1].end, text: ws.map((w) => w.text).join(' '), words: ws, kind: 'main' }
}

describe('Whiplash tokens', () => {
  it('gives the line one red key in caps, small connectors and title-case body words', () => {
    const t = tokens(line(['i', 'know', 'the', 'feeling']), 1)
    expect(t.map((x) => x.role)).toEqual(['tiny', 'mid', 'tiny', 'key'])
    expect(t[3]).toMatchObject({ text: 'FEELING', ink: 'red' })
    expect(t[0].text).toBe('i')
    expect(['Know', 'KnOw']).toContain(t[1].text)
  })
  it('makes a one-word line its key, and keeps a line of fillers from having none', () => {
    expect(tokens(line(['confrontation']), 3)[0]).toMatchObject({ role: 'key', text: 'CONFRONTATION' })
    expect(tokens(line(['oh', 'oh', 'oh']), 3).filter((x) => x.role === 'key')).toHaveLength(1)
  })
  it('is stable for a seed and alternates case for the playful word', () => {
    const l = line(['all', 'my', 'dreams', 'might', 'let', 'me', 'know'])
    expect(tokens(l, 42)).toEqual(tokens(l, 42))
    expect(mixedCase('might')).toBe('MiGhT')
    expect(mixedCase("stars,")).toBe('StArS,')
  })
  it('spreads an untagged stretch into timed words', () => {
    const t = tokens(line(['only', { text: 'words are tagged and the tail is not', start: 2000, end: 4000 }]), 0)
    expect(t).toHaveLength(9)
    expect(t[1].start).toBe(2000)
    expect(t[8].start).toBeGreaterThan(t[1].start)
    expect(t.every((x) => !x.text.includes(' '))).toBe(true)
  })
  it('keeps Japanese phrases together, never starts a chunk on small kana, and sets them upright', () => {
    const t = tokens(line([...'きっとしょうゆだ'].map((c, i, a) => ({ text: c, sp: i === a.length - 1 })), 2), 0)
    expect(t.map((x) => x.text).join('')).toBe('きっとしょうゆだ')
    expect(t.every((x) => !/^[ょっ]/u.test(x.text))).toBe(true)
    expect(t.every((x) => x.plain)).toBe(true)
  })
  it('leaves Hindi words uncased and upright', () => {
    const t = tokens(line(['तेरी', 'मेरी', 'कहानी']), 0)
    expect(t.map((x) => x.text)).toEqual(['तेरी', 'मेरी', 'कहानी'])
    expect(t.some((x) => x.role === 'key')).toBe(true)
  })
})

describe('Whiplash rows', () => {
  it('balances rows so the widest is as narrow as possible', () => {
    expect(partition([1, 1, 1, 1, 4], 2)).toEqual([[0, 1, 2, 3], [4]])
    expect(partition([2, 2, 2], 5)).toEqual([[0], [1], [2]])
  })
  it('sets short rows of one to three words, and more of them on a phone', () => {
    const t = tokens(line('i will love you till the stars burn out and every river runs dry'.split(' ')), 0)
    const wide = layoutRows(t, 16 / 9)
    const tall = layoutRows(t, 0.5)
    expect(wide.length).toBeGreaterThanOrEqual(4)
    expect(Math.max(...wide.map((r) => r.length))).toBeLessThanOrEqual(4)
    expect(tall.length).toBeGreaterThan(wide.length)
    expect(wide.flat()).toEqual(t.map((_, i) => i))
  })
})

describe('Whiplash climb', () => {
  const H = [100, 100, 100, 100, 100]
  it('rests the sung row, and every earlier row is higher and smaller', () => {
    const p = climb(H, 3, 1000, 10)
    expect(p[3]).toEqual({ y: 0, scale: 1, on: true })
    expect(p[2].y).toBeLessThan(p[3].y)
    expect(p[1].y).toBeLessThan(p[2].y)
    expect(p[1].scale).toBeLessThan(p[2].scale)
    expect(p[0].on).toBe(false) // long gone over the top
    expect(p[4]).toMatchObject({ on: false })
    expect(p[4].y).toBeGreaterThan(0) // still to come, from below
  })
  it('only ever moves a row up as the line goes on', () => {
    for (let i = 0; i < H.length; i++) {
      let last = Infinity
      for (let at = 0; at < H.length; at++) { const y = climb(H, at, 1000, 10)[i].y; expect(y).toBeLessThanOrEqual(last); last = y }
    }
  })
  it('never overlaps rows, and drops one that would reach the nav', () => {
    const p = climb(H, 2, 1000, 10)
    const box = (i: number) => [p[i].y - (H[i] * p[i].scale) / 2, p[i].y + (H[i] * p[i].scale) / 2]
    expect(box(1)[1]).toBeLessThan(box(2)[0])
    expect(box(0)[1]).toBeLessThan(box(1)[0])
    expect(climb(H, 2, 130, 10).map((x) => x.on).slice(0, 3)).toEqual([false, true, true])
  })
})

describe('Whiplash colour', () => {
  const pal = (vivid: string, vivid2 = '#7a4bff'): Palette => ({ ...DEFAULT_PALETTE, vivid, vivid2 })
  it('is the reference lavender with red, navy and teal inks when there is no art colour', () => {
    for (const p of [DEFAULT_PALETTE, pal('#808080')]) {
      const k = inks(p)
      const [h] = rgbToHsl(parseHex(k.body))
      expect(h * 360).toBeGreaterThan(245)
      expect(h * 360).toBeLessThan(270)
      const [rh] = rgbToHsl(parseHex(k.red))
      expect(rh * 360 > 330 || rh * 360 < 15).toBe(true)
    }
  })
  // 36 hues at three strengths, plus greys
  const covers = [...Array.from({ length: 108 }, (_, i) => hex(hslToRgb((i % 36) / 36, [1, 0.6, 0.3][Math.floor(i / 36)], 0.5))), '#808080', '#ffffff', '#000000']
  it('keeps every ink readable wherever a word can land on the screen, whatever the cover', () => {
    for (const v of covers) {
      const k = inks(pal(v), undefined)
      for (const bg of [k.hot, k.body, k.under]) for (const c of [k.red, k.navy, k.teal]) expect(contrast(parseHex(c), parseHex(bg)), `${v} ${c} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    }
    const custom = inks(DEFAULT_PALETTE, '#2255ff')
    expect(contrast(parseHex(custom.red), parseHex(custom.under))).toBeGreaterThanOrEqual(4.5)
  })
  it.each(WHIPLASH_SETS)('$name: every word reads on its screen', ({ inks: k }) => {
    const a = parseHex(k.body), b = parseHex(k.fall)
    const under = [0, 1, 2].map((i) => (a[i] + b[i]) / 2) as [number, number, number]
    for (const bg of [parseHex(k.hot), a, under]) for (const c of [k.red, k.navy, k.teal]) expect(contrast(parseHex(c), bg), `${c} on ${bg}`).toBeGreaterThanOrEqual(4.5)
  })
  it.each(WHIPLASH_SETS.filter((s) => s.sky))('$name: every word reads all over its gradient', ({ inks: k, sky }) => {
    const [a, b, c] = sky!.map(parseHex)
    for (let i = 0; i <= 20; i++) {
      const [x, y, u] = i < 10 ? [a, b, i / 10] : [b, c, i / 10 - 1]
      const bg = [0, 1, 2].map((n) => x[n] + (y[n] - x[n]) * u) as [number, number, number]
      for (const ink of [k.red, k.navy, k.teal]) expect(contrast(parseHex(ink), bg), `${ink} at ${i / 20}`).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('tints the screen with the cover and never the words', () => {
    for (const v of covers.slice(0, 72)) {
      const k = inks(pal(v)), h = rgbToHsl(parseHex(v))[0]
      expect(apart(rgbToHsl(parseHex(k.body))[0], h), v).toBeLessThan(0.02)
      for (const c of [k.red, k.teal]) expect(apart(rgbToHsl(parseHex(c))[0], h), `${v} ${c}`).toBeGreaterThan(FAR - 0.03)
      expect(apart(rgbToHsl(parseHex(k.red))[0], rgbToHsl(parseHex(k.teal))[0]), v).toBeGreaterThan(0.1)
    }
  })
})

describe('Whiplash motion', () => {
  const scale = (t: string) => Number(/scaleY\(([-\d.]+)\)/.exec(t)![1])
  const y = (f: Keyframe) => Number(/translate\([^,]+, ([-\d.]+)px/.exec(f.transform as string)![1])
  it('keeps the type its own height while the box stretches for the blur', () => {
    for (const { outer, inner } of [riseIn(300, 7, 5, 10), riseOut(600, 4, 4, 8)]) {
      expect(outer).toHaveLength(inner.length)
      outer.forEach((f, i) => expect(scale(f.transform as string) * scale(inner[i].transform as string)).toBeCloseTo(1, 2))
    }
  })
  it('only ever travels up, coming in and going out, with no bounce back down', () => {
    for (const { outer } of [riseIn(300, 7, 5, 10), riseOut(600, 4, 4, 8)]) for (let i = 1; i < outer.length; i++) expect(y(outer[i])).toBeLessThanOrEqual(y(outer[i - 1]))
  })
  it('comes in blurred and lands sharp on its place; goes out sharp and ends blurred', () => {
    const a = riseIn(300, 7, 5, 10).outer, b = riseOut(600, 4, 4, 8).outer
    expect(a[0].filter).toBe('blur(10.00px)')
    expect(a.at(-1)).toMatchObject({ filter: 'blur(0.00px)', opacity: 1 })
    expect(y(a.at(-1)!)).toBeCloseTo(0)
    expect(b[0].filter).toBe('blur(0.00px)')
    expect(b.at(-1)!.filter).toBe('blur(8.00px)')
  })
})
