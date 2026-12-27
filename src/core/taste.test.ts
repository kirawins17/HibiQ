import { beforeEach, describe, expect, it } from 'vitest'
import { artistWeights, isLiked, likedKeys, recentKeys, record, seeds, toggleLike, useTaste, watchTaste } from './taste'
import { Fairness, SessionHistory, relatedNext, type Candidate } from './automix'

const H = 3600_000
beforeEach(() => {
  localStorage.clear()
  useTaste.setState({ events: [] })
})

describe('taste', () => {
  it('likes toggle and survive in storage', () => {
    toggleLike({ title: 'Bad Romance', artist: 'Lady Gaga' })
    expect(isLiked('Bad Romance (Official Video)', 'Lady Gaga')).toBe(true)
    toggleLike({ title: 'Bad Romance', artist: 'Lady Gaga' })
    expect(likedKeys().size).toBe(0)
    expect(JSON.parse(localStorage.getItem('hibiq.taste')!).length).toBe(2)
  })
  it('skips lower an artist, likes and searches raise it, plays teach nothing, and old events fade', () => {
    const now = Date.now()
    record('play', { title: 'A', artist: 'Dua Lipa' }, now)
    record('like', { title: 'A', artist: 'Dua Lipa' }, now)
    record('skip', { title: 'B', artist: 'Nickelback' }, now)
    record('skip', { title: 'C', artist: 'Nickelback' }, now)
    record('like', { title: 'D', artist: 'Old Band' }, now - 180 * 24 * H)
    for (let i = 0; i < 40; i++) record('play', { title: 'On a loop', artist: 'Loop' }, now)
    const w = artistWeights(undefined, now)
    expect(w.get('dua lipa')).toBeCloseTo(3)
    expect(w.has('loop')).toBe(false)
    expect(w.get('nickelback')).toBeCloseTo(-3)
    expect(w.get('old band')!).toBeLessThan(0.1)
  })
  it('remembers songs played in the last 3 hours only', () => {
    const now = Date.now()
    record('play', { title: 'Fresh', artist: 'X' }, now - 2 * H)
    record('play', { title: 'Stale', artist: 'X' }, now - 4 * H)
    const r = recentKeys(3 * H, undefined, now)
    expect([...r]).toEqual(['x|fresh'])
  })
  it('seeds are liked and searched songs, never played or skipped ones', () => {
    record('play', { title: 'Played', artist: 'A' })
    record('search', { title: 'Searched', artist: 'B' })
    record('like', { title: 'Liked', artist: 'C' })
    record('skip', { title: 'Skipped', artist: 'D' })
    expect(seeds(5).map((s) => s.title)).toEqual(['Liked', 'Searched'])
  })
  it('logs a play past 30 s and a skip before it', () => {
    let emit: (t: { id: string; title: string; artist: string; durationMs?: number } | null, mode: string) => void = () => {}
    let pos = 0
    const stop = watchTaste((cb) => ((emit = cb), () => {}), () => pos)
    emit({ id: 'yt:1', title: 'Heard', artist: 'A feat. B', durationMs: 200_000 }, 'mix')
    pos = 45_000
    return new Promise<void>((done) =>
      setTimeout(() => {
        emit({ id: 'yt:2', title: 'Skipped', artist: 'C', durationMs: 200_000 }, 'mix')
        pos = 5_000
        setTimeout(() => {
          emit(null, 'mix')
          stop()
          const ev = useTaste.getState().events.map((e) => `${e.kind}:${e.title}:${e.artist}`)
          expect(ev).toEqual(['play:Heard:A', 'skip:Skipped:C'])
          done()
        }, 1100)
      }, 1100),
    )
  })
})

describe('mix rules from taste', () => {
  const cand = (title: string, artist: string, rank: number): Candidate => ({ key: `${artist}|${title}`, title, artist, durationMs: 200_000, rank })
  const sources = { related: async () => [cand('Skip Me', 'Skipped Artist', 900_000), cand('Fave', 'Loved Artist', 300_000), cand('Again', 'Loved Artist', 950_000)] }
  it('never returns a song played in the last 3 hours, and skipped artists sink', async () => {
    const counts: Record<string, number> = {}
    for (let i = 0; i < 200; i++) {
      const p = await relatedNext({
        recent: [{ title: 'Seed', artist: 'Loved Artist' }], taste: {}, history: new SessionHistory(), fair: new Fairness(), lastBpm: 0, turn: 0, sources,
        artistWeight: (a) => (a === 'Skipped Artist' ? 0.2 : a === 'Loved Artist' ? 3 : 1),
        avoid: (c) => c.title === 'Again',
      })
      counts[p!.title] = (counts[p!.title] ?? 0) + 1
    }
    expect(counts.Again).toBeUndefined()
    expect(counts.Fave).toBeGreaterThan(counts['Skip Me'] ?? 0)
  })
})
