import { describe, expect, it } from 'vitest'
import { lyricsFromLrc } from '@/core/lyrics/lrc'
import { analyze } from '@/core/lyrics/analysis'
import { buildLimbs, buildTrunk } from './branches-geo'
import { bezier, layoutWords, prog, type Look } from './branches-draw'

const lyrics = lyricsFromLrc('[00:01.00]I count the windows every one a moon\n[00:05.00]Streetlights hum a little out of tune\n[00:09.00]You said the night was only borrowed time', 'lrclib', 14000)

describe('branches geometry', () => {
  const limbs = buildLimbs(lyrics.lines, analyze(lyrics))
  it('builds a limb per line with bounds that contain the twig', () => {
    expect(limbs).toHaveLength(lyrics.lines.length)
    for (const tw of limbs.flatMap((l) => l.twigs)) {
      const [x0, y0, x1, y1] = tw.box
      expect(x1).toBeGreaterThan(x0)
      expect(y1).toBeGreaterThan(y0)
      for (const [x, y] of [...tw.guide, ...tw.curl]) expect(x >= x0 && x <= x1 && y >= y0 && y <= y1).toBe(true)
      // text always reads left to right along the guide
      expect(tw.guide.at(-1)![0]).toBeGreaterThan(tw.guide[0][0])
    }
  })
  it('keeps the words clear of the bark from the collar to the tip', () => {
    for (const tw of limbs.flatMap((l) => l.twigs)) {
      expect(tw.lift).toHaveLength(tw.guide.length)
      const edge = tw.shape.match(/-?[\d.]+ -?[\d.]+/g)!.map((v) => v.split(' ').map(Number))
      tw.guide.forEach(([x, y], i) => {
        // the highest bark within a letter's width of this point
        const bark = Math.min(...edge.filter((e) => Math.abs(e[0] - x) < 12).map((e) => e[1]), y)
        expect(y - tw.lift[i]).toBeLessThan(bark + 3)
      })
      // thick at the base, thin at the tip
      const [base, tip] = tw.grow === 1 ? [tw.lift[4], tw.lift.at(-3)!] : [tw.lift.at(-5)!, tw.lift[2]]
      expect(base).toBeGreaterThan(tip + 5)
    }
  })
  it('lays a line out whole in any script: no letter dropped, no syllable split', () => {
    const g = { font: '', measureText: (t: string) => ({ width: t.length * 0.9 * parseFloat(g.font.split(' ')[1]) }) } as unknown as CanvasRenderingContext2D
    for (const text of ['夜の街に光が揺れているからあなたを待っている', 'तेरी गलियों में रात ठहर जाती है']) {
      const l = lyricsFromLrc(`[00:01.00]${text}\n[00:05.00]${text}`, 'lrclib', 9000)
      for (const [i, limb] of buildLimbs(l.lines, analyze(l)).entries()) for (const tw of limb.twigs) {
        const words = tw.words.map((w) => l.lines[i].words[w].text)
        const out = layoutWords(g, tw, words, { stack: 'x' } as Look, 600)
        expect(out.map((w) => w.glyphs.map((q) => q.ch).join(''))).toEqual(words)
        expect(out.flatMap((w) => w.glyphs).some((q) => /^\p{M}/u.test(q.ch))).toBe(false)
      }
    }
  })
  it('builds a trunk', () => expect(buildTrunk(limbs).body.startsWith('M')).toBe(true))
})

describe('branches easing', () => {
  it('matches css cubic-bezier endpoints and overshoots for springs', () => {
    const spring = bezier(0.34, 1.56, 0.64, 1)
    expect(spring(0)).toBe(0)
    expect(spring(1)).toBe(1)
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => spring(i / 49)))).toBeGreaterThan(1)
    expect(bezier(0, 0, 0.58, 1)(0.5)).toBeGreaterThan(0.5)
  })
  it('prog clamps', () => expect([prog(-5, 0, 10), prog(5, 0, 10), prog(50, 0, 10)]).toEqual([0, 0.5, 1]))
})
