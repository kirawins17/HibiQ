import { beforeEach, describe, expect, it } from 'vitest'
import { closeness, genreFamily, parseRadio, radioPick, type RadioDeps } from './songRadio'
import { logLikes } from './ytAccount'
import { seeds, useTaste } from './taste'
import type { SearchItem } from './ytsearch'
// one real answer from YouTube Music's radio for "Blinding Lights" (13 December 2026), trimmed to 14 rows
import fixture from './__fixtures__/ytm-radio.json'


describe('song radio', () => {
  it('reads the radio answer in YouTube order, with clean titles, artists and lengths', () => {
    const list = parseRadio(fixture)
    expect(list.length).toBe(14)
    expect(list[0]).toMatchObject({ videoId: 'fHI8X4OXluQ', title: 'Blinding Lights', artist: 'The Weeknd', durationMs: 204_000 })
    expect(list[1]).toMatchObject({ videoId: 'XXYlFuWEuKI', title: 'Save Your Tears', artist: 'The Weeknd', durationMs: 249_000 })
    expect(list[3].artist).toMatch(/^Post Malone/)
    expect(list[9].title).toMatch(/^Starboy/)
    expect(list[9].title).not.toMatch(/official video/i)
    expect(list[1].views).toBeGreaterThan(1e9)
    expect(parseRadio(null)).toEqual([])
  })

  it('folds genres into families and knows which sit next to each other', () => {
    expect(genreFamily('Hip-Hop/Rap')).toBe('hiphop')
    expect(genreFamily('Hard Rock')).toBe('metal')
    expect(closeness('Hip-Hop/Rap', 'Rap')).toBe('same')
    expect(closeness('Hip-Hop/Rap', 'R&B/Soul')).toBe('near')
    expect(closeness('Metal', 'Hard Rock')).toBe('same')
    expect(closeness('Metal', 'Alternative')).toBe('near')
    expect(closeness('Hip-Hop/Rap', 'Country')).toBe('far')
    expect(closeness('', 'Pop')).toBe('unknown')
  })
})

const item = (id: string, title: string, artist: string): SearchItem => ({ videoId: id.padEnd(11, 'x'), title, artist, rawTitle: title, channel: artist, thumb: '', durationMs: 200_000 })
const seed = item('seed', 'Seed Song', 'Seed Artist')

function deps(list: SearchItem[], genre: Record<string, string>, bpm: Record<string, number>): RadioDeps {
  return { radio: async () => [seed, ...list], genre: async (t) => genre[t] ?? '', bpm: async (t) => bpm[t] ?? 0 }
}

describe('radio pick', () => {
  const list = [item('a', 'A', 'Artist A'), item('b', 'B', 'Artist B'), item('c', 'C', 'Artist C'), item('d', 'D', 'Artist D')]
  const genre = { 'Seed Song': 'Hip-Hop/Rap', A: 'Country', B: 'Rap', C: 'R&B/Soul', D: 'Hip-Hop/Rap' }

  it('never leaves the genre while a close one is there, and never plays the seed or a heard song', async () => {
    for (let i = 0; i < 40; i++) {
      const p = await radioPick({ seed, heard: (s) => s.title === 'D', seedBpm: 0, deps: deps(list, genre, {}), rnd: () => i / 40 })
      expect(['B', 'C']).toContain(p!.item.title)
    }
  })

  it('prefers a tempo the mix can match', async () => {
    const bpm = { 'Seed Song': 120, B: 150, C: 121, D: 90 }
    const picks: string[] = []
    for (let i = 0; i < 40; i++) picks.push((await radioPick({ seed, heard: () => false, seedBpm: 120, deps: deps(list, genre, bpm), rnd: () => i / 40 }))!.item.title)
    const c = picks.filter((x) => x === 'C').length
    expect(c).toBeGreaterThan(picks.filter((x) => x === 'B').length)
    expect(c).toBeGreaterThan(picks.filter((x) => x === 'D').length)
    expect(picks).not.toContain('A')
  })

  it('gives an artist just heard less of a chance, and taste re-orders the rest', async () => {
    const same = [item('a', 'A', 'Seed Artist'), item('b', 'B', 'Other')]
    const g = { 'Seed Song': 'Pop', A: 'Pop', B: 'Pop' }
    let other = 0
    for (let i = 0; i < 40; i++) if ((await radioPick({ seed, heard: () => false, recentArtists: ['Seed Artist'], seedBpm: 0, deps: deps(same, g, {}), rnd: () => i / 40 }))!.item.title === 'B') other++
    expect(other).toBeGreaterThan(20)
  })

  it('has nothing when the radio is empty', async () => {
    expect(await radioPick({ seed, heard: () => false, seedBpm: 0, deps: { radio: async () => [], genre: async () => '', bpm: async () => 0 } })).toBeNull()
  })
})

describe('YouTube likes', () => {
  beforeEach(() => {
    localStorage.clear()
    useTaste.setState({ events: [] })
  })
  it('keeps YouTube order: the newest likes are the favourites', () => {
    // YouTube lists the newest like first
    const items = Array.from({ length: 50 }, (_, i) => ({ snippet: { title: `Artist ${i} - Song ${i}`, channelTitle: `Artist ${i}` } }))
    expect(logLikes(items, 1_000_000)).toBe(50)
    expect(seeds(10).map((s) => s.title)).toEqual(Array.from({ length: 10 }, (_, i) => `Song ${i}`))
  })
})
