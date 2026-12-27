import { describe, expect, it } from 'vitest'
import { bars, beatError, enterAt, gains, leaveAt, matchTempo, nudge, restoreAt } from './djmix'
import { beatsPerMinute } from './tempo'
import type { Lyrics } from './lyrics/types'

/** [second, text] lines, each 3 s long */
const sheet = (rows: [number, string][]) => ({ timing: 'line', source: 'test', lines: rows.map(([s, text]) => ({ start: s * 1000, end: s * 1000 + 3000, text, words: text.split(' ').map((w) => ({ text: w, start: s * 1000, end: s * 1000 + 500 })) })) }) as unknown as Lyrics
const hook: [number, string][] = [[0, 'we run the night'], [4, 'all the way home']]
const at = (t: number, rows: [number, string][]) => rows.map(([s, x]) => [s + t, x] as [number, string])
const song = sheet([...at(12, [[0, 'first verse one'], [4, 'first verse two'], [8, 'first verse three']]), ...at(50, hook), ...at(80, [[0, 'second verse one'], [4, 'second verse two']]), ...at(110, hook), ...at(150, hook), ...at(170, [[0, 'spoken outro words']])])

describe('tempo matching', () => {
  it('leaves near-equal tempos alone and bends close ones together', () => {
    expect(matchTempo(120, 121)).toEqual({ out: 1, in: 1, matched: true })
    expect(matchTempo(120, 126).matched).toBe(true)
    expect(matchTempo(120, 126).in).toBe(0.95)
    const far = matchTempo(110, 121)
    expect(far.matched).toBe(true)
    expect((121 * far.in) / (110 * far.out)).toBeCloseTo(1, 1)
  })
  it('counts half and double time as the same beat', () => {
    expect(matchTempo(75, 150)).toEqual({ out: 1, in: 1, matched: true })
  })
  it('does not bend songs that cannot meet, or whose tempo is unknown', () => {
    expect(matchTempo(100, 135)).toEqual({ out: 1, in: 1, matched: false })
    expect(matchTempo(0, 120)).toEqual({ out: 1, in: 1, matched: false })
  })
  it('counts lengths in whole bars', () => {
    expect(bars(2000, 8, 4000, 18_000)).toBe(16_000)
    expect(bars(2600, 8, 4000, 18_000)).toBe(10_400)
    expect(bars(1000, 2, 3200, 5200)).toBe(4000)
  })
})

describe('where to leave and enter', () => {
  it('leaves as the last chorus ends, not the first one past the middle', () => {
    const t = leaveAt(song, 210_000, 10_000)
    expect(t).toBeGreaterThan(154_000)
    expect(t).toBeLessThan(158_000)
  })
  it('moves with a video whose lyrics run late', () => {
    expect(leaveAt(song, 225_000, 10_000, 8000) - leaveAt(song, 225_000, 10_000)).toBe(8000)
  })
  it('never leaves before 62% of the song, and always has room to finish the blend', () => {
    for (const d of [180_000, 210_000, 300_000, 420_000]) {
      const t = leaveAt(song, d, 10_000)
      expect(t / d).toBeGreaterThanOrEqual(0.62)
      expect(t).toBeLessThanOrEqual(d - 10_000)
    }
  })
  it('without timed lyrics it blends over the end', () => {
    expect(leaveAt(null, 200_000, 8000)).toBe(190_500)
  })
  it('trims a long intro so the singing starts after the blend, and leaves short ones whole', () => {
    expect(enterAt(sheet([[30, 'late first line']]), 10_000)).toBe(18_500)
    expect(enterAt(sheet([[8, 'early first line']]), 10_000)).toBe(0)
    expect(enterAt(null, 10_000)).toBe(0)
  })
  it('enters where nobody sings under the blend, with a line just after it', () => {
    // the first line comes too soon, the chorus at 50 s has a clear lead-in
    const e = enterAt(song, 10_000, 0, 210_000)
    expect(e).toBe(38_500)
    expect(song.lines.some((l) => l.start < e + 10_000 && l.end > e)).toBe(false)
  })
  it('counts both places in bars of the song when its tempo is known', () => {
    const bar = 2000
    const e = enterAt(sheet([[30, 'late first line']]), 7500, 0, 0, bar)
    expect((30_000 - e) % bar).toBe(0)
    const t = leaveAt(song, 210_000, 8000, 0, bar)
    expect((t - 150_000) % bar).toBe(0)
    expect(t).toBeGreaterThanOrEqual(154_000)
  })
  it('two songs at different places are laid beat on beat by the shortest speed change', () => {
    const out = { pos: 180_100, phase: 0, beat: 500, rate: 1 }
    const { ahead, wrap } = beatError(out, { pos: 20_350, phase: 0, beat: 500, rate: 1 })
    expect([ahead, wrap]).toEqual([250, 500])
    for (const rate of [0.95, 1, 1.05])
      for (const a of [-240, -90, 20, 130, 240]) {
        const n = nudge(a, 500, rate)
        const left = a + (n.ms * (n.rate - rate)) / rate
        expect(Math.abs(left - Math.round(left / 500) * 500)).toBeLessThan(0.01)
        expect(n.ms).toBeLessThan(6500)
      }
    expect(nudge(3, 500, 1).ms).toBe(0)
  })
  it('does not leave where the next line starts during the blend', () => {
    // a chorus line followed 3 s later by more singing: leaving there would put two voices together
    const t = leaveAt(song, 210_000, 10_000)
    const next = song.lines.find((l) => l.start > t)
    expect(!next || next.start - t >= 6000).toBe(true)
  })
  it('steps the speed back where the next line starts, or at the blend end', () => {
    expect(restoreAt(song, 48_000)).toBe(50_000)
    expect(restoreAt(song, 56_000)).toBe(56_000)
    expect(restoreAt(null, 9000)).toBe(9000)
  })
  it('keeps the loudness level through the blend', () => {
    for (let x = 0; x <= 1; x += 0.1) expect(gains(x).out ** 2 + gains(x).in ** 2).toBeCloseTo(1)
  })
})

describe('beat counting', () => {
  const clicks = (bpm: number) => {
    const rate = 22050
    const x = new Float32Array(rate * 24)
    for (let t = 0; t < 24; t += 60 / bpm) for (let i = 0; i < 900; i++) x[Math.round(t * rate) + i] += Math.sin((2 * Math.PI * 70 * i) / rate) * Math.exp(-i / 250)
    return x
  }
  it('finds a steady beat within 1%', () => {
    for (const b of [84, 104, 128]) {
      const got = beatsPerMinute(clicks(b), 22050)
      expect([got, got / 2, got * 2].some((g) => Math.abs(g / b - 1) < 0.01)).toBe(true)
    }
  })
  it('says 0 for silence and for a clip too short to tell', () => {
    expect(beatsPerMinute(new Float32Array(22050 * 24), 22050)).toBe(0)
    expect(beatsPerMinute(clicks(120).slice(0, 22050 * 2), 22050)).toBe(0)
  })
})
