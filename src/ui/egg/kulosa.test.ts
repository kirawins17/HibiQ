import { describe, expect, it } from 'vitest'
import { BEAT, CLEAN_FROM, EDIT_IN, EDIT_OUT, OWN_WORDS, SHOTS, SRCS, clipAt, cutBoxes, gust, inOwnWords, lineWindow, markIn, panelBox, pendulum, phaseAt, rowsOf, shotAt, skyLayout, v2At, windTravel, wordsBox } from './kulosaPlan'

const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const SIZES: [number, number][] = [[600, 500], [600, 700], [800, 600], [1153, 673], [1920, 1080], [2560, 1080]]

describe('Ku Lo Sa timing', () => {
  it('v2 sits on the song: its title word on 1:37.9, the cut in at its 1.1 s, a little before the line at 1:30.35', () => {
    expect(v2At(97.9)).toBeCloseTo(9.9, 1)
    expect(v2At(EDIT_IN)).toBeCloseTo(1.1, 2)
    expect(90.13 - EDIT_IN).toBeGreaterThan(0.1)
    expect(shotAt(90.13)?.words).toBeTruthy()
    expect(BEAT).toBeCloseTo(0.645, 3)
    expect(clipAt(EDIT_IN)).toBeGreaterThan(0.5)
    expect(v2At(CLEAN_FROM)).toBeGreaterThan(1.5)
    expect(OWN_WORDS[0]).toBeCloseTo(97.76, 2)
    expect([95_460, 97_810, 100_420].map(inOwnWords)).toEqual([false, true, false])
  })
  it('phases', () => {
    expect(phaseAt(89.8)).toBe('sky')
    expect(phaseAt(89.9)).toBe('edit')
    expect(phaseAt(102.49)).toBe('edit')
    expect(phaseAt(102.9)).toBe('out')
    expect(phaseAt(103.5)).toBe('sky')
  })
})

describe('the edit', () => {
  it('one shot after another from the cut in to the way out, changing on v2\'s own cuts', () => {
    expect(SHOTS[0].from).toBe(EDIT_IN)
    for (let i = 1; i < SHOTS.length; i++) expect(SHOTS[i].from).toBeCloseTo(SHOTS[i - 1].to, 6)
    expect(SHOTS.at(-1)!.to).toBeGreaterThan(EDIT_OUT)
    for (const cut of [92.78, 94.56, 95.26, 95.93, 97.11, 101.08]) expect(SHOTS.some((s) => Math.abs(s.from - cut) < 0.1)).toBe(true)
    // the clip never shows while v2 still has the woman in it
    expect(shotAt(EDIT_IN)!.layers.some((l) => l.src === 'v')).toBe(false)
    expect(SHOTS.filter((s) => s.layers.some((l) => l.src === 'v')).every((s) => s.from >= CLEAN_FROM - 1e-6)).toBe(true)
  })
  it('four ways in at most, every picture known, nothing sits dead', () => {
    const moves = new Set(SHOTS.flatMap((s) => s.layers.map((l) => l.move)).filter(Boolean))
    expect(moves.size).toBeLessThanOrEqual(4)
    for (const l of SHOTS.flatMap((s) => s.layers)) {
      expect(l.src in SRCS || l.src === 'ink' || l.src === 'paper').toBe(true)
      if (l.src !== 'ink' && l.src !== 'paper') expect(l.push ?? 0).toBeGreaterThan(0)
    }
    // different kinds of composition: full, two panels, three panels, cut-outs, strips
    expect(new Set(SHOTS.map((s) => s.layers.filter((l) => l.box && l.box[1] === 0 && l.box[3] === 1).length))).toEqual(new Set([1, 2, 3]))
  })
  it('the line, the cut-outs and the ARXEZ mark never sit on each other, at every size', () => {
    const sliced: string[] = []
    for (const [W, H] of SIZES) for (const s of SHOTS) {
      const words = s.words ? wordsBox(s.words, W, H) : null
      if (words) expect(words.x >= 0 && words.y >= 0 && words.x + words.w <= W && words.y + words.h <= H).toBe(true)
      const marks = s.layers.map((l) => markIn(l, W, H)).filter((m) => m !== null)
      for (const l of s.layers) {
        if (l.box) {
          const b = panelBox(l, W, H); expect(b.w > 0 && b.h > 0).toBe(true)
          // the ARXEZ mark is shown whole or not at all: never sliced by a panel's edge
          const m = markIn(l, W, H)
          if (m && !(m.x >= b.x - 1 && m.y >= b.y - 1 && m.x + m.w <= b.x + b.w + 1 && m.y + m.h <= b.y + b.h + 1)) sliced.push(`${W}x${H} ${s.from.toFixed(2)} [${l.box}]`)
          continue
        }
        for (const b of cutBoxes(l, W, H, words)) {
          // every cut-out ends in a flat edge where v1's frame cut him: it stays below the window
          expect(b.y + b.h, `${W}x${H} ${s.from} ${l.src} shows its cut-off bottom`).toBeGreaterThanOrEqual(H)
          if (words) expect(hit(b, words), `${W}x${H} ${s.from} ${l.src} on the line`).toBe(false)
          for (const m of marks) expect(hit(b, m), `${W}x${H} ${s.from} ${l.src} on the mark`).toBe(false)
        }
      }
      if (words) for (const m of marks) expect(hit(words, m), `${W}x${H} ${s.from}`).toBe(false)
    }
    expect(sliced, 'the ARXEZ mark cut by a panel edge').toEqual([])
  })
})

describe('the sky', () => {
  it('the man on the left, the words to his right or above him, at every size', () => {
    for (const [W, H] of SIZES) {
      const l = skyLayout(W, H)
      const right = l.ox + 915 * l.s
      const top = l.oy + 40 * l.s
      expect(l.words.w).toBeGreaterThan(W * 0.3)
      expect(l.words.x + l.words.w).toBeLessThanOrEqual(W)
      if (l.tall) expect(l.words.y + l.words.h).toBeLessThanOrEqual(top)
      else expect(l.words.x).toBeGreaterThanOrEqual(right)
      expect(l.oy + 941 * l.s).toBeGreaterThanOrEqual(H - 1)
      expect(l.ox + 300 * l.s).toBeGreaterThanOrEqual(0)
    }
  })
  it('the wind gusts: uneven, always moving forward, the same at the same second', () => {
    const g = Array.from({ length: 600 }, (_, i) => gust(i * 0.25))
    expect(Math.max(...g)).toBeGreaterThan(0.8)
    expect(Math.min(...g)).toBeLessThan(0.1)
    const peaks = g.map((v, i) => (i && v > 0.7 && g[i - 1] <= 0.7 ? i : -1)).filter((i) => i >= 0)
    const gaps = peaks.slice(1).map((p, i) => p - peaks[i])
    expect(new Set(gaps).size).toBeGreaterThan(2)
    expect(windTravel(50)).toBeGreaterThan(windTravel(49))
    expect(windTravel(37.3)).toBe(windTravel(37.3))
    expect(Math.abs(pendulum(12))).toBeLessThan(0.25)
  })
})

describe('the words', () => {
  it('a long line breaks into two rows of about the same length', () => {
    expect(rowsOf(['a', 'b', 'c'])).toEqual([['a', 'b', 'c']])
    const r = rowsOf('one two three four five six seven eight nine'.split(' '))
    expect(r).toHaveLength(2)
    expect(Math.abs(r[0].join(' ').length - r[1].join(' ').length)).toBeLessThan(10)
  })
  it('a line is wiped before the next one comes', () => {
    const ls = [{ start: 1000, end: 3000 }, { start: 3200, end: 5000 }, { start: 20000, end: 22000 }]
    expect(lineWindow(ls, 0).outAt).toBeLessThanOrEqual(lineWindow(ls, 1).inAt)
    expect(lineWindow(ls, 1).outAt).toBeLessThan(6000)
  })
})
