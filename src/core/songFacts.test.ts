import { describe, expect, it } from 'vitest'
import { LEAD, factsOf, laterStart, mixFiles, type Facts } from './songFacts'

const RATE = 22050
/** a made-up song: a quiet intro and outro around a full middle, kicks on the beat, louder on the one */
function song(bpm: number, first: number, secs = 100, intro = 16, outro = 16) {
  const x = new Float32Array(RATE * secs)
  const beat = 60 / bpm
  for (let n = 0, t = first; t < secs - 0.2; t = first + ++n * beat) {
    const loud = (n % 4 ? 0.55 : 0.9) * (t < intro || t > secs - outro ? 0.25 : 1)
    const s = Math.round(t * RATE)
    for (let i = 0; i < 2600; i++) x[s + i] += loud * Math.sin((2 * Math.PI * 60 * i) / RATE) * Math.exp(-i / 700)
  }
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE
    x[i] += (t < intro || t > secs - outro ? 0.01 : 0.08) * (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 659 * t))
  }
  return x
}
const wrap = (d: number, m: number) => Math.abs(d - Math.round(d / m) * m)

describe('listening to a file', () => {
  it('finds the tempo, the bars at both ends and where the music proper starts and stops', () => {
    for (const [bpm, first] of [[96, 0.31], [120, 0.1], [127.4, 0.22]]) {
      const f = factsOf(song(bpm, first), RATE)
      expect(Math.abs(f.bpm / bpm - 1)).toBeLessThan(0.002)
      const bar = 240_000 / bpm
      expect(wrap(f.inBar - first * 1000, bar)).toBeLessThan(2)
      expect(wrap(f.outBar - first * 1000, bar)).toBeLessThan(2)
      expect(Math.abs(f.inAt - 16_000)).toBeLessThanOrEqual(2000)
      expect(Math.abs(f.outAt - 84_000)).toBeLessThanOrEqual(2000)
    }
  })
  it('says there is no beat in silence', () => {
    expect(factsOf(new Float32Array(RATE * 40), RATE).bpm).toBe(0)
  })
})

describe('joining two files', () => {
  const f = (bpm: number, more: Partial<Facts> = {}): Facts => ({ ms: 200_000, bpm, key: null, energy: 0.5, inAt: 20_000, outAt: 180_000, inBar: 130, outBar: 170_250, ...more })
  it('puts bar on bar, at one speed, with room to finish', () => {
    for (const [a, b] of [[120, 124], [120, 116], [75, 150], [128, 128]]) {
      const m = mixFiles(f(a), f(b))
      expect(m.matched).toBe(true)
      expect(wrap(m.at - 170_250, 240_000 / a)).toBeLessThan(0.01)
      expect(wrap(m.enter - 130, 240_000 / b)).toBeLessThan(0.01)
      expect(wrap((b * m.rate) / a - 1, 1)).toBeLessThan(0.0001)
      expect(Math.abs(m.rate - 1)).toBeLessThanOrEqual(0.07)
      expect(m.at + m.fade).toBeLessThan(200_000)
    }
  })
  it('leaves in one bar when the tempos cannot meet, and copes without any beat', () => {
    expect(mixFiles(f(120), f(90))).toMatchObject({ matched: false, fade: 2000, rate: 1 })
    const m = mixFiles(f(0), f(0))
    expect([m.matched, m.enter]).toEqual([false, 20_000])
  })
  it('moves a missed blend on by whole bars, with its run-up, or gives it up when the song is over', () => {
    const m = mixFiles(f(120), f(124))
    expect(laterStart(m, m.at - LEAD, 200_000)).toBe(m.at)
    const at = laterStart(m, m.at + 1000, 210_000)!
    expect((at - m.at) % 2000).toBe(0)
    expect(at - (m.at + 1000)).toBeGreaterThanOrEqual(LEAD)
    expect(laterStart(m, 190_000, 200_000)).toBeNull()
  })
  it('only soft fades: no speed change', () => {
    expect(mixFiles(f(120), f(124), 8, true)).toMatchObject({ matched: false, soft: true, rate: 1, fade: 12_000 })
  })
})
