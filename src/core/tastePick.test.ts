import { beforeEach, describe, expect, it } from 'vitest'
import type { Candidate, Seed } from './automix'
import { endlessPick, lastPick, resetEndless, type EndlessDeps } from './endless'
import { matchTempo } from './djmix'
import { fitOf, tasteProfile } from './tastePick'
import { artistWeights, ownSongs, type TasteEvent } from './taste'
import { radioPick } from './songRadio'
import { rng } from './syncSim'
import type { SearchItem } from './ytsearch'

/**
 * A made-up world: 60 artists, 10 songs each. Artists 0-19 are hip-hop and R&B, 20-39 country, metal
 * and classical, 40-59 pop and dance. Every song's "related" list and radio is half from the
 * listener's genres and half from anywhere else, so a picker that ignores taste is caught.
 */
const NOW = 1_800_000_000_000
const G = ['Hip-Hop/Rap', 'R&B/Soul', 'Country', 'Metal', 'Classical', 'Pop', 'Dance']
const genreNo = (a: number) => (a < 20 ? G[a % 2] : a < 40 ? G[2 + (a % 3)] : G[5 + (a % 2)])
const artistNo = (artist: string) => Number(/\d+/.exec(artist)?.[0] ?? 0)
const bpmNo = (title: string) => 84 + ((Number(/\d+/.exec(title)![0]) * 7) % 40)
const title = (a: number, s: number) => `Tune ${a * 10 + s}`
const item = (a: number, s: number): SearchItem => ({ videoId: `v${String(a * 10 + s).padStart(10, '0')}`, title: title(a, s), artist: `Act ${a}`, rawTitle: title(a, s), channel: `Act ${a}`, thumb: '', durationMs: 200_000 })
const cand = (a: number, s: number): Candidate => ({ key: `${a}-${s}`, title: title(a, s), artist: `Act ${a}`, durationMs: 200_000, rank: 800_000 })
const byTitle = (t: string) => {
  const n = Number(/\d+/.exec(t)![0])
  return item(Math.floor(n / 10), n % 10)
}
const ev = (kind: TasteEvent['kind'], a: number, s: number, daysAgo = 3): TasteEvent => ({ t: NOW - daysAgo * 86_400_000, kind, title: title(a, s), artist: `Act ${a}` })

function world(events: TasteEvent[], seed = 1, over: Partial<EndlessDeps> = {}): EndlessDeps {
  const rnd = rng(seed)
  const mixed = <T,>(make: (a: number, s: number) => T) => Array.from({ length: 12 }, (_, i) => make(i % 2 ? Math.floor(rnd() * 20) : 20 + Math.floor(rnd() * 40), Math.floor(rnd() * 10)))
  return {
    genre: async (_t, a) => genreNo(artistNo(a)),
    bpm: async (t) => bpmNo(t),
    radio: async () => mixed(item),
    resolve: async (s: Seed) => byTitle(s.title),
    sources: { related: async () => mixed(cand) },
    events,
    rnd,
    now: NOW,
    ...over,
  }
}
/** hip-hop and R&B listener: 6 artists, 30 songs */
const LOG: TasteEvent[] = [0, 1, 2, 3, 4, 5].flatMap((a) => [ev('like', a, 0), ev('like', a, 1), ev('search', a, 2), ev('play', a, 3), ev('play', a, 4)])

async function session(deps: EndlessDeps, n: number, first = { ...item(0, 9) }) {
  const queue: SearchItem[] = [first]
  const how: string[] = []
  for (let i = 0; i < n; i++) {
    const p = await endlessPick(queue.slice(-5).reverse(), queue, deps)
    if (!p) break
    how.push(lastPick!.from)
    queue.push({ ...p, mix: true })
  }
  return { picks: queue.slice(1), how }
}
const pct = (n: number, of: number) => Math.round((100 * n) / of)

beforeEach(() => resetEndless())

describe('next songs follow the taste log', () => {
  it('measures the taste match over 5 seeded sessions of 30 picks', async () => {
    const profile = await tasteProfile(LOG, async (_t, a) => genreNo(artistNo(a)), 24, NOW)
    let picks = 0, genre = 0, artist = 0, owned = 0, pool = 0, poolOff = 0, matched = 0, old = 0, oldFit = 0
    const mine = new Set(ownSongs(80, LOG).map((s) => s.title))
    for (let seed = 1; seed <= 5; seed++) {
      resetEndless()
      const deps = world(LOG, seed)
      const radio = deps.radio!
      deps.radio = async (id) => {
        const l = await radio(id)
        pool += l.length
        poolOff += l.filter((x) => !fitOf(profile, x.artist, genreNo(artistNo(x.artist)))).length
        return l
      }
      const { picks: got } = await session(deps, 30)
      expect(new Set(got.map((p) => p.title)).size).toBe(got.length) // no repeats
      got.forEach((p, i) => {
        picks++
        if (profile.families.has(genreNo(artistNo(p.artist)) === 'Hip-Hop/Rap' ? 'hiphop' : genreNo(artistNo(p.artist)) === 'R&B/Soul' ? 'rnb' : '-')) genre++
        if (profile.artists.has(p.artist.toLowerCase())) artist++
        if (mine.has(p.title)) owned++
        const was = i ? got[i - 1].title : title(0, 9)
        if (matchTempo(bpmNo(was), bpmNo(p.title)).matched) matched++
      })
      // the 3.9 picker on the same world, starting from one song outside the taste
      const o = world(LOG, seed)
      let now = item(45, 1)
      for (let i = 0; i < 30; i++) {
        const p = await radioPick({ seed: now, heard: () => false, seedBpm: bpmNo(now.title), deps: { radio: o.radio!, genre: o.genre, bpm: o.bpm }, rnd: o.rnd })
        if (!p) break
        old++
        if (fitOf(profile, p.item.artist, p.genre) && fitOf(profile, p.item.artist, p.genre) !== 'near') oldFit++
        now = p.item
      }
    }
    console.log(`TASTE MATCH: ${picks} picks; genre ${pct(genre, picks)}%, artist ${pct(artist, picks)}%, own songs ${pct(owned, picks)}%, tempo the mix can match ${pct(matched, picks)}%; radio pool off taste ${pct(poolOff, pool)}%; 3.9 picker from an off-taste song ${pct(oldFit, old)}%`)
    expect(picks).toBe(150)
    expect(genre).toBe(picks)
    expect(artist / picks).toBeGreaterThan(0.5)
  })

  it('takes the song itself when the radio offers its music video, and the video when there is nothing else', async () => {
    const video = (a: number, s: number): SearchItem => ({ ...item(a, s), videoId: `m${a * 10 + s}`, rawTitle: `${title(a, s)} (Official Video)` })
    const radio = async () => [0, 1, 2, 3, 4, 5].flatMap((a) => [6, 7, 8].map((s) => video(a, s)))
    const { picks, how } = await session(world(LOG, 1, { radio }), 12)
    expect(how).toContain('radio')
    for (const p of picks) expect(p.rawTitle).not.toMatch(/video/i)
    resetEndless()
    const alone = await session(world([], 1, { radio, resolve: async () => null }), 3)
    expect(alone.picks.length).toBe(3)
    for (const p of alone.picks) expect(p.videoId).toMatch(/^m/)
  })
  it('most picks are their own songs, the rest widen', async () => {
    const { how } = await session(world(LOG), 12)
    expect(how.filter((h) => h === 'own').length).toBe(8)
    expect(how.filter((h) => h === 'radio' || h === 'related').length).toBe(4)
  })
  it('days of drift logged by the 3.9 mix do not count as taste', async () => {
    // 60 unmarked in-app plays of country, metal and classical: each artist 5 times, each song 5 times
    const drift = Array.from({ length: 60 }, (_, i): TasteEvent => ({ ...ev('play', 20 + (i % 12), 1, 1), id: `yt:d${i}` }))
    const log = [...LOG, ...drift]
    const p = await tasteProfile(log, async (_t, a) => genreNo(artistNo(a)), 24, NOW)
    expect([...p.families.keys()].sort()).toEqual(['hiphop', 'rnb'])
    expect(p.songs.some((s) => artistNo(s.artist) >= 20)).toBe(false)
    const { picks } = await session(world(log), 45)
    expect(picks.length).toBe(45)
    for (const x of picks) expect(artistNo(x.artist)).toBeLessThan(20)
    // plays alone are no taste: that listener gets the radio of the song on now
    const only = await tasteProfile(drift, async (_t, a) => genreNo(artistNo(a)), 24, NOW)
    expect(only.empty).toBe(true)
  })
  it('songs the mix put on count for nothing, so it cannot teach itself a new taste', async () => {
    const auto = [30, 31, 32].flatMap((a) => [0, 1].map((s) => ({ ...ev('play', a, s), auto: true })))
    const p = await tasteProfile([...LOG, ...auto], async (_t, a) => genreNo(artistNo(a)), 80, NOW)
    expect([...p.families.keys()].sort()).toEqual(['hiphop', 'rnb'])
    expect(p.artists.has('act 30')).toBe(false)
    expect(artistWeights(auto, NOW).size).toBe(0)
  })
})

describe('a small taste log never ends in silence', () => {
  const small = [ev('like', 0, 0), ev('like', 1, 1)]

  it('widens from two liked songs and keeps going inside the taste', async () => {
    const { picks } = await session(world(small), 20)
    expect(picks.length).toBe(20)
    for (const p of picks) expect(['Hip-Hop/Rap', 'R&B/Soul']).toContain(genreNo(artistNo(p.artist)))
  })
  it('counts songs the listener put on themselves as taste', async () => {
    const { picks } = await session(world(small, 2), 6, item(40, 0)) // a pop song, chosen by hand
    expect(picks.length).toBe(6)
  })
  it('replays the own song heard longest ago when nothing related fits', async () => {
    const onlyOff = world([ev('like', 0, 0), ev('like', 1, 1), ev('like', 0, 2)], 1, { radio: async () => [item(22, 0)], sources: { related: async () => [cand(23, 0)] } })
    const { picks, how } = await session(onlyOff, 9)
    expect(picks.length).toBe(9)
    expect(how).toContain('again')
    for (const p of picks) expect(artistNo(p.artist)).toBeLessThan(2)
    picks.slice(1).forEach((p, i) => expect(p.title).not.toBe(picks[i].title)) // never the same song twice running
  })
  it('gives no song only when nothing can be found at all', async () => {
    expect(await endlessPick([item(0, 9)], [item(0, 9)], world(small, 1, { radio: async () => [], sources: { related: async () => [] }, resolve: async () => null }))).toBeNull()
  })
  it('a new listener with no log gets songs close to the one they chose', async () => {
    const { picks } = await session(world([]), 8)
    expect(picks.length).toBe(8)
    for (const p of picks) expect(['Hip-Hop/Rap', 'R&B/Soul', 'Pop', 'Dance']).toContain(genreNo(artistNo(p.artist)))
  })
})
