import { describe, expect, it } from 'vitest'
import { Fairness, SessionHistory, relatedNext, type Candidate, type Seed, type Sources } from './automix'
import { rng } from './syncSim'

// A fake catalogue: 40 artists in a ring, 12 songs each, related artists are the ring neighbours.
const ARTISTS = Array.from({ length: 40 }, (_, i) => `Artist ${i}`)
const bpmOf = (a: number, s: number) => 80 + ((a * 7 + s * 13) % 70)
const song = (a: number, s: number): Candidate => ({ key: `a${a}s${s}`, id: a * 100 + s + 1, title: `Song ${s} of ${a}`, artist: ARTISTS[a], durationMs: 150_000 + ((a + s) % 9) * 15_000, rank: 900_000 - s * 40_000 - a * 1000 })
const idx = (artist: string) => ARTISTS.indexOf(artist)
const fake: Sources = {
  related: async (artist) => {
    const i = idx(artist)
    return [-2, -1, 1, 2].flatMap((d) => Array.from({ length: 12 }, (_, s) => song((i + d + 40) % 40, s)))
  },
  similarArtists: async (artist) => [ARTISTS[(idx(artist) + 3) % 40], ARTISTS[(idx(artist) + 37) % 40]],
  topOf: async (artist) => Array.from({ length: 12 }, (_, s) => song(idx(artist), s)),
  bpm: async (c) => bpmOf(Math.floor((c.id! - 1) / 100), (c.id! - 1) % 100),
}

describe('endless mix', () => {
  it('plays over an hour of related songs with no repeats, fair turns and close energy', async () => {
    const history = new SessionHistory()
    const fair = new Fairness()
    const rnd = rng(7)
    const taste: Record<string, Seed[]> = {
      ana: [{ title: 'Song 0 of 3', artist: 'Artist 3' }],
      bo: [{ title: 'Song 1 of 20', artist: 'Artist 20' }],
      cy: [{ title: 'Song 2 of 33', artist: 'Artist 33' }],
    }
    const recent: Seed[] = [{ title: 'Song 0 of 10', artist: 'Artist 10' }]
    history.add(recent[0])
    let lastBpm = bpmOf(10, 0)
    let played = 0
    const keys = new Set<string>()
    const gaps: number[] = []
    for (let turn = 0; played < 75 * 60_000; turn++) {
      const pick = await relatedNext({ recent, taste, history, fair, lastBpm, turn, sources: fake, rnd })
      expect(pick, `turn ${turn}`).not.toBeNull()
      expect(keys.has(pick!.key)).toBe(false)
      keys.add(pick!.key)
      history.add(pick!)
      recent.unshift(pick!)
      recent.length = Math.min(recent.length, 5)
      gaps.push(Math.abs(pick!.bpm - lastBpm))
      lastBpm = pick!.bpm
      played += pick!.durationMs
    }
    expect(played).toBeGreaterThan(3_600_000)
    // each member's taste got its turn, within one of each other
    const c = ['ana', 'bo', 'cy'].map((m) => fair.count(m))
    expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1)
    // energy stays close: the median BPM step is small for a catalogue spanning 80 to 150
    gaps.sort((a, b) => a - b)
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(25)
  })

  it('returns nothing rather than repeating once the related songs run out', async () => {
    const history = new SessionHistory()
    const tiny: Sources = { related: async () => [song(1, 0), song(1, 1)] }
    const o = { recent: [{ title: 'x', artist: 'Artist 0' }], taste: {}, history, fair: new Fairness(), lastBpm: 0, turn: 0, sources: tiny, rnd: rng(1) }
    const a = await relatedNext(o)
    history.add(a!)
    const b = await relatedNext(o)
    history.add(b!)
    expect(a!.key).not.toBe(b!.key)
    expect(await relatedNext(o)).toBeNull()
  })
})
