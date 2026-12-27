/**
 * The listener's taste as the mix uses it: the artists they play and like, the genre families of
 * their own songs, and their own songs themselves. Built from the local taste log only (plays,
 * searches, likes and skips on this PC; liked videos and playlist songs land there too when YouTube
 * is linked, see ytAccount). Nothing here leaves the machine.
 */
import { within } from './util'
import { pairFit } from './djfit'
import { badPair } from './djMemory'
import { familyCloseness, genreFamily, type Closeness } from './genre'
import { artistKey, artistWeights, chosenEvents, ownSongs, type OwnSong, type TasteEvent } from './taste'
import { traitsOf, type RadioDeps, type TasteGate } from './songRadio'

export interface TasteProfile {
  /** artist keys with a clear positive weight */
  artists: Set<string>
  /** genre families of the listener's own songs, with their share (0 to 1) */
  families: Map<string, number>
  /** their own songs, best first */
  songs: OwnSong[]
  /** nothing to go on yet: a new listener */
  empty: boolean
}

type Lookup<T> = (title: string, artist: string) => Promise<T>

/**
 * The profile from a taste log; genres come from `genre` (iTunes, remembered per song). `chosen` are
 * songs the listener put on themselves this session: they count as taste too, which is what carries
 * a listener whose log is still small.
 */
export async function tasteProfile(log: TasteEvent[], genre: Lookup<string>, look = 24, now = Date.now(), chosen: { title: string; artist: string }[] = []): Promise<TasteProfile> {
  const events = chosenEvents(log)
  const songs = ownSongs(80, events)
  const weight = artistWeights(events, now)
  // theirs: liked or searched for and not skipped away since
  const asked = new Set(events.filter((e) => e.kind === 'like' || e.kind === 'search').map((e) => artistKey(e.artist)))
  const artists = new Set([...weight].filter(([a, w]) => w >= 1.5 || (asked.has(a) && w > 0)).map(([a]) => a))
  const top = songs.slice(0, look)
  const gs = await Promise.all(top.map((s) => within(4000, genre(s.title, s.artist), '')))
  const count = new Map<string, number>()
  let known = 0
  gs.forEach((g, i) => {
    const f = genreFamily(g)
    if (!f) return
    // a liked song says more than a song played once
    const w = top[i].liked ? 2 : 1
    count.set(f, (count.get(f) ?? 0) + w)
    known += w
  })
  // a family has to be more than a one-off to count as theirs
  const families = new Map([...count].filter(([, c]) => c >= 2 || c / known >= 0.2).map(([f, c]) => [f, c / known] as [string, number]))
  const empty = !songs.length && !artists.size
  if (!empty) {
    const cg = await Promise.all(chosen.map((s) => within(4000, genre(s.title, s.artist), '')))
    chosen.forEach((s, i) => {
      artists.add(artistKey(s.artist))
      const f = genreFamily(cg[i])
      if (f && !families.has(f)) families.set(f, 0)
    })
  }
  return { artists, families, songs, empty }
}

export const gateOf = (p: TasteProfile): TasteGate => ({ artist: (a) => p.artists.has(artistKey(a)), families: new Set(p.families.keys()) })

/** does a song fit the listener's taste, and how: by artist, by genre family, by a neighbouring family */
export function fitOf(p: TasteProfile, artist: string, genre: string): 'artist' | 'genre' | 'near' | null {
  if (p.artists.has(artistKey(artist))) return 'artist'
  const f = genreFamily(genre)
  if (!f) return null
  if (p.families.has(f)) return 'genre'
  return [...p.families.keys()].some((x) => familyCloseness(x, f) === 'near') ? 'near' : null
}

export interface OwnPick { song: OwnSong; bpm: number; genre: string; matched: boolean; close: Closeness; why: string[] }

/**
 * One of the listener's own songs to play next: not heard this session or in the last 3 hours, a
 * genre close to the song on now ranking above a far one, and then how well it follows that song
 * (energy, tempo, key: core/djfit). Weighted random among the best four so the mix does not loop.
 */
export async function ownPick(o: {
  profile: TasteProfile
  heard: (s: { title: string; artist: string }) => boolean
  nowBpm: number
  nowGenre: string
  bpm: Lookup<number>
  genre: Lookup<string>
  key?: RadioDeps['key']
  energy?: RadioDeps['energy']
  /** the song on now */
  now?: { title: string; artist: string }
  rnd?: () => number
  look?: number
  /** the last few artists, newest first: one of them rarely comes straight back */
  recentArtists?: string[]
}): Promise<OwnPick | null> {
  const rnd = o.rnd ?? Math.random
  const cands = o.profile.songs.filter((s) => !o.heard(s)).slice(0, o.look ?? 12)
  if (!cands.length) return null
  const [bpms, gs] = await Promise.all([
    Promise.all(cands.map((s) => within(5000, o.bpm(s.title, s.artist), 0))),
    Promise.all(cands.map((s) => within(4000, o.genre(s.title, s.artist), ''))),
  ])
  const nowFam = genreFamily(o.nowGenre)
  const from = await traitsOf(o.now ?? { title: '', artist: '' }, o.nowBpm, o.nowGenre, o.now ? o : {})
  const to = await Promise.all(cands.map((s, i) => traitsOf(s, bpms[i], gs[i], o)))
  const recent = new Set((o.recentArtists ?? []).slice(0, 2).map(artistKey))
  const scored = cands.map((song, i) => {
    const b = bpms[i]
    const fit = pairFit(from, to[i])
    const close = familyCloseness(nowFam, genreFamily(gs[i]))
    const genre = close === 'same' ? 1 : close === 'near' ? 0.6 : close === 'unknown' ? 0.5 : 0.15
    const again = recent.has(artistKey(song.artist)) ? 0.15 : 1
    const bad = o.now && badPair(o.now, song) ? 0.2 : 1
    return { song, b, genre: gs[i], matched: fit.matched, why: [song.liked ? 'you liked it' : 'you looked it up', ...fit.why], close, rank: Math.log2(1 + song.score) * fit.score ** 2 * genre * again * bad }
  })
  scored.sort((a, b) => b.rank - a.rank)
  const best = scored.slice(0, 4)
  let x = rnd() * best.reduce((a, s) => a + s.rank, 0)
  const p = best.find((s) => (x -= s.rank) <= 0) ?? best[best.length - 1]
  return { song: p.song, bpm: p.b, genre: p.genre, matched: p.matched, close: p.close, why: p.why }
}
