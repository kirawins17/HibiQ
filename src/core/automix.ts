/**
 * Automix: an endless, seamless chain of popular songs in popular remixes.
 *
 *  1. Discovery (free, no key): Deezer's public API finds remixes, sped-up, slowed and reworked
 *     versions of the current song and ranks them by real popularity (Deezer `rank`). The next pick
 *     is weighted-random among the top few: popular, but not predictable. No repeats in 20 tracks.
 *     When a song has no good remixes, the chain hops to a popular song nearby (same or related
 *     artist, or the charts) and remixes that instead.
 *  2. Resolve: the chosen version is found on YouTube with the user's own YouTube Data API key
 *     (a free key; HibiQ never creates accounts or keys).
 *  3. Cue: the transition starts at the end of a chorus past the song's midpoint (from the synced
 *     lyrics), so it lands on a musical seam; the remix enters at the matching lyric line when its
 *     own synced lyrics exist, otherwise just after its intro.
 *  4. Play: two in-app YouTube players crossfade over ~7 s. Audio is never downloaded or re-mixed;
 *     the player stays visible, as YouTube's player rules require.
 */
import { analyze } from './lyrics/analysis'
import { within } from './util'
import type { Lyrics } from './lyrics/types'

export interface MixTrack {
  key: string // stable id (deezer id)
  title: string
  artist: string
  durationMs: number
  rank: number
  kind: string // 'remix' | 'sped up' | 'slowed' | 'original' ...
  base: string // the original song's title
  baseArtist: string // the original song's artist (not the remixer)
}

const KINDS: [RegExp, string][] = [
  [/sped\s*up|speed\s*up|nightcore/i, 'sped up'],
  [/slowed|reverb/i, 'slowed'],
  [/mash\s*-?up/i, 'mashup'],
  [/\bvip\b|\bflip\b|bootleg|rework|re-?edit|\bedit\b/i, 'edit'],
  [/remix|\bmix\b|rmx/i, 'remix'],
]
// uploads that game the charts with the title but aren't real versions
const JUNK = /workout|karaoke|instrumental|tribute|in the style of|originally performed|lullaby|8d audio|ringtone|cover version by|made famous|funny|parody|meme|christmas classics|kids|for babies/i

export const normTitle = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]|\s-\s.*$/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

export function kindOf(title: string) {
  for (const [re, k] of KINDS) if (re.test(title)) return k
  return 'original'
}

/* ---------------- Deezer (JSONP: the API has no CORS headers) ---------------- */

let seq = 0
export function jsonp<T>(url: string, timeout = 5000): Promise<T> {
  // the app asks through its shell, so Deezer never runs as a script there; the script tag is for a plain browser
  const ask = window.hibiq?.deezer
  if (ask) return ask(url.replace('https://api.deezer.com/', '')).then((r) => (r as T | null) ?? Promise.reject(new Error('deezer failed')))
  return new Promise((resolve, reject) => {
    const cb = `__hibiqDz${++seq}`
    const s = document.createElement('script')
    const w = window as unknown as Record<string, unknown>
    const done = () => {
      delete w[cb]
      s.remove()
    }
    const t = window.setTimeout(() => {
      done()
      reject(new Error('deezer timeout'))
    }, timeout)
    w[cb] = (data: T) => {
      clearTimeout(t)
      done()
      resolve(data)
    }
    s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`
    s.onerror = () => {
      clearTimeout(t)
      done()
      reject(new Error('deezer failed'))
    }
    document.head.appendChild(s)
  })
}

interface DzTrack {
  id: number
  title: string
  duration: number
  rank: number
  artist: { id: number; name: string }
  album?: { cover_medium?: string }
}
// remember answers: the chain asks about the same artists and songs again and again
const dzCache = new Map<string, Promise<DzTrack[]>>()
const dz = (path: string) => {
  const hit = dzCache.get(path)
  if (hit) return hit
  const job = jsonp<{ data?: DzTrack[] }>(`https://api.deezer.com/${path}`).then((r) => r.data ?? [])
  job.catch(() => dzCache.delete(path))
  dzCache.set(path, job)
  return job
}

const toMix = (t: DzTrack, base: string, baseArtist: string): MixTrack => ({ key: `dz${t.id}`, title: t.title, artist: t.artist.name, durationMs: t.duration * 1000, rank: t.rank, kind: kindOf(t.title), base, baseArtist })

// popularity floors (Deezer rank): versions people actually play, songs people actually know
const MIN_VERSION_RANK = 80_000
const MIN_SONG_RANK = 250_000

/** popular versions of one song, most popular first */
export async function findVersions(title: string, artist: string): Promise<MixTrack[]> {
  const base = normTitle(title)
  const qs = [`${title} remix`, `${title} sped up`, `${title} slowed`, `${artist} ${title} remix`]
  const seen = new Set<number>()
  const out: MixTrack[] = []
  const results = await Promise.all(qs.map((q) => dz(`search?q=${encodeURIComponent(q)}&limit=25`).catch(() => [] as DzTrack[])))
  for (const list of results) {
    for (const t of list) {
      if (seen.has(t.id)) continue
      seen.add(t.id)
      if (JUNK.test(t.title) || JUNK.test(t.artist.name)) continue
      if (!normTitle(t.title).includes(base) && !base.includes(normTitle(t.title))) continue
      const k = kindOf(t.title)
      if (k === 'original') continue
      out.push(toMix(t, title, artist))
    }
  }
  out.sort((a, b) => b.rank - a.rank)
  const floor = Math.max(MIN_VERSION_RANK, (out[0]?.rank ?? 0) * 0.12)
  // a rank of exactly 100000 is Deezer's placeholder for a track with no listening data yet
  return out.filter((t) => t.rank >= floor && t.rank !== 100_000)
}

/** popular songs near the current one: the artist's top tracks, related artists' top tracks, the charts */
async function popularNear(artist: string): Promise<MixTrack[]> {
  const found = await jsonp<{ data?: { id: number; name: string }[] }>(`https://api.deezer.com/search/artist?q=${encodeURIComponent(artist)}&limit=1`).catch(() => ({ data: [] }))
  const a = found.data?.[0]
  const pools: DzTrack[][] = []
  if (a) {
    const [top, rel] = await Promise.all([dz(`artist/${a.id}/top?limit=10`).catch(() => []), jsonp<{ data?: { id: number }[] }>(`https://api.deezer.com/artist/${a.id}/related?limit=6`).catch(() => ({ data: [] }))])
    pools.push(top)
    pools.push(...(await Promise.all((rel.data ?? []).slice(0, 4).map((r) => dz(`artist/${r.id}/top?limit=5`).catch(() => [])))))
  }
  const keep = (list: DzTrack[]) => list.filter((t) => t.rank >= MIN_SONG_RANK && kindOf(t.title) === 'original' && !JUNK.test(t.title))
  let near = keep(pools.flat())
  // the charts only when the artist's own neighbourhood has run dry
  if (near.length < 5) near = near.concat(keep(await dz('chart/0/tracks?limit=30').catch(() => [])))
  return near.map((t) => toMix(t, t.title, t.artist.name)).sort((x, y) => y.rank - x.rank)
}

/** weighted random among the top `n`: popular, but not the same pick every time */
export function pickWeighted<T extends { rank: number }>(list: T[], n = 6, rnd = Math.random): T | null {
  const top = list.slice(0, n)
  if (!top.length) return null
  const w = top.map((t) => Math.pow(Math.max(1, t.rank), 0.6))
  let r = rnd() * w.reduce((a, b) => a + b, 0)
  for (let i = 0; i < top.length; i++) if ((r -= w[i]) <= 0) return top[i]
  return top.at(-1)!
}

export class History {
  private keys: string[] = []
  private bases: string[] = []
  private size: number
  constructor(size = 20) {
    this.size = size
  }
  add(t: MixTrack) {
    this.keys = [t.key, ...this.keys].slice(0, this.size)
    this.bases = [normTitle(t.base), ...this.bases].slice(0, this.size)
  }
  has(t: MixTrack) {
    return this.keys.includes(t.key) || this.bases.includes(normTitle(t.base))
  }
}

/** choose what plays next after `current` */
/** nextUp with a hard deadline, so a slow network can never stall the mix */
export function nextUpWithin(ms: number, ...args: Parameters<typeof nextUp>): Promise<MixTrack | null> {
  return Promise.race([nextUp(...args), new Promise<null>((r) => setTimeout(() => r(null), ms))])
}

export async function nextUp(current: { title: string; artist: string; isVersion: boolean; baseArtist?: string }, history: History, rnd = Math.random): Promise<MixTrack | null> {
  // first, a popular version of the song that's playing (if it isn't one already)
  if (!current.isVersion) {
    const v = (await findVersions(current.title, current.artist)).filter((t) => !history.has(t) || normTitle(t.base) === normTitle(current.title))
    const pick = pickWeighted(v, 6, rnd)
    if (pick) return pick
  }
  // otherwise hop to a popular song nearby and take one of its versions
  const near = (await popularNear(current.baseArtist ?? current.artist)).filter((t) => !history.has(t) && normTitle(t.title) !== normTitle(current.title))
  for (let tries = 0; tries < 4 && near.length; tries++) {
    const song = pickWeighted(near, 10, rnd)!
    near.splice(near.indexOf(song), 1)
    const pick = pickWeighted((await findVersions(song.title, song.baseArtist)).filter((t) => !history.has(t)), 6, rnd)
    if (pick) return pick
  }
  return null
}

/* ---------------- cue points ---------------- */

/** when to start the transition (ms into the playing song) and how long to fade */
export function cuePoint(lyrics: Lyrics | null, durationMs: number): { at: number; fade: number } {
  const fade = 7000
  if (lyrics && lyrics.lines.length > 4) {
    const cues = analyze(lyrics)
    const half = durationMs * 0.45
    // the last line of a chorus run that ends after the midpoint
    for (let i = 0; i < lyrics.lines.length - 1; i++) {
      const l = lyrics.lines[i]
      if (l.start < half || !cues[i]?.chorus || cues[i + 1]?.chorus) continue
      return { at: Math.min(durationMs - fade - 1000, l.end - 1500), fade }
    }
  }
  return { at: Math.max(30_000, durationMs * 0.7), fade }
}

/* ---------------- resolving to YouTube ---------------- */

export type Resolver = (t: MixTrack) => Promise<string | null>

/** YouTube Data API v3 search with the user's own key. Picks the best-matching music video. */
export function youtubeResolver(key: string): Resolver {
  const cache = new Map<string, string | null>()
  return async (t) => {
    if (cache.has(t.key)) return cache.get(t.key)!
    const q = `${t.artist} ${t.title}`
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&videoCategoryId=10&maxResults=5&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`
    const r = await fetch(url)
    if (!r.ok) throw new Error(r.status === 403 ? 'YouTube key rejected or out of daily quota' : `YouTube search ${r.status}`)
    const j = (await r.json()) as { items?: { id: { videoId: string }; snippet: { title: string } }[] }
    const want = normTitle(t.base)
    const best = (j.items ?? []).find((i) => normTitle(i.snippet.title).includes(want) && kindOf(i.snippet.title) === t.kind) ?? (j.items ?? []).find((i) => normTitle(i.snippet.title).includes(want))
    const id = best?.id.videoId ?? null
    cache.set(t.key, id)
    return id
  }
}

/* ---------------- endless mix: related songs after the queue ends ---------------- */

/** a song that steers the mix: one just played, or one a room member played or liked */
export interface Seed {
  title: string
  artist: string
}
export interface Candidate {
  key: string
  title: string
  artist: string
  durationMs: number
  rank: number
  id?: number // Deezer id, for the BPM lookup
  cover?: string
}

/**
 * Where related songs come from. The default reads Deezer (related artists, artist radio, top
 * tracks) and MusicBrainz + ListenBrainz (similar artists), all keyless. Last.fm similar tracks are
 * used only when the user typed their own Last.fm key into HibiQ (stored on this PC, off by default).
 * Every source is optional and time-boxed.
 */
export interface Sources {
  related: (artist: string) => Promise<Candidate[]>
  similarArtists?: (artist: string) => Promise<string[]>
  topOf?: (artist: string) => Promise<Candidate[]>
  similarTracks?: (s: Seed) => Promise<Candidate[]>
  bpm?: (c: Candidate) => Promise<number>
}

const songId = (title: string, artist: string) => `${normTitle(title)}|${normTitle(artist.split(/,|&| x | feat/i)[0] ?? artist)}`

/** every song played or queued this session, so the mix never repeats one */
export class SessionHistory {
  private seen = new Set<string>()
  add(s: Seed) {
    this.seen.add(songId(s.title, s.artist))
  }
  has(s: Seed) {
    return this.seen.has(songId(s.title, s.artist))
  }
  get size() {
    return this.seen.size
  }
}

/** who the mix has served: each member's taste gets its turn */
export class Fairness {
  private served = new Map<string, number>()
  /** the member whose taste has been used least (ties: the order given) */
  next(ids: string[]): string | null {
    if (!ids.length) return null
    return ids.reduce((a, b) => ((this.served.get(b) ?? 0) < (this.served.get(a) ?? 0) ? b : a))
  }
  served1(id: string) {
    this.served.set(id, (this.served.get(id) ?? 0) + 1)
  }
  count(id: string) {
    return this.served.get(id) ?? 0
  }
}

const toCand = (t: DzTrack): Candidate => ({ key: `dz${t.id}`, title: t.title, artist: t.artist.name, durationMs: t.duration * 1000, rank: t.rank, id: t.id, ...(t.album?.cover_medium ? { cover: t.album.cover_medium } : {}) })
const usable = (c: Candidate) => kindOf(c.title) === 'original' && !JUNK.test(c.title) && !JUNK.test(c.artist) && c.durationMs > 90_000 && c.durationMs < 9 * 60_000

async function dzArtistId(name: string): Promise<number | null> {
  const r = await jsonp<{ data?: { id: number }[] }>(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`).catch(() => ({ data: [] }))
  return r.data?.[0]?.id ?? null
}
const bpmCache = new Map<number, Promise<number>>()
/** Deezer's BPM for a track id (0 when unlisted or the request fails); one request per id, remembered for the session */
export function deezerBpm(id: number): Promise<number> {
  if (!bpmCache.has(id)) bpmCache.set(id, jsonp<{ bpm?: number }>(`https://api.deezer.com/track/${id}`).then((t) => t.bpm ?? 0, () => 0))
  return bpmCache.get(id)!
}

const LASTFM_KEY_STORAGE = 'hibiq.lastfm-key' // the user's own key, local only, optional
/** the free, keyless sources (plus Last.fm when the user added their own key) */
export function defaultSources(lastfmKey = localStorage.getItem(LASTFM_KEY_STORAGE) ?? ''): Sources {
  return {
    async related(artist) {
      const id = await dzArtistId(artist)
      if (!id) return []
      const [radio, rel] = await Promise.all([dz(`artist/${id}/radio?limit=25`).catch(() => []), jsonp<{ data?: { id: number }[] }>(`https://api.deezer.com/artist/${id}/related?limit=8`).catch(() => ({ data: [] }))])
      const tops = await Promise.all((rel.data ?? []).slice(0, 5).map((r) => dz(`artist/${r.id}/top?limit=5`).catch(() => [] as DzTrack[])))
      return [...radio, ...tops.flat()].map(toCand)
    },
    async topOf(artist) {
      const id = await dzArtistId(artist)
      return id ? (await dz(`artist/${id}/top?limit=10`).catch(() => [] as DzTrack[])).map(toCand) : []
    },
    // MusicBrainz finds the artist, ListenBrainz's radio lists artists its listeners play alongside
    async similarArtists(artist) {
      const mb = await fetch(`https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`artist:"${artist}"`)}&fmt=json&limit=1`).then((r) => (r.ok ? r.json() : null)) as { artists?: { id: string; score: number }[] } | null
      const a = mb?.artists?.[0]
      if (!a || a.score < 90) return []
      const lb = await fetch(`https://api.listenbrainz.org/1/lb-radio/artist/${a.id}?mode=easy&max_similar_artists=8&max_recordings_per_artist=1&pop_begin=0&pop_end=100`).then((r) => (r.ok ? r.json() : null)) as Record<string, { similar_artist_name: string }[]> | null
      return Object.values(lb ?? {}).map((x) => x[0]?.similar_artist_name).filter((n): n is string => !!n && n.toLowerCase() !== artist.toLowerCase())
    },
    similarTracks: lastfmKey
      ? async (s) => {
          const r = await fetch(`https://ws.audioscrobbler.com/2.0/?method=track.getsimilar&artist=${encodeURIComponent(s.artist)}&track=${encodeURIComponent(s.title)}&limit=20&autocorrect=1&api_key=${encodeURIComponent(lastfmKey)}&format=json`).then((x) => (x.ok ? x.json() : null)) as { similartracks?: { track?: { name: string; artist: { name: string }; duration?: number; playcount?: number }[] } } | null
          return (r?.similartracks?.track ?? []).map((t) => ({ key: `lf:${t.artist.name}|${t.name}`, title: t.name, artist: t.artist.name, durationMs: (t.duration || 200) * 1000, rank: Math.min(900_000, (t.playcount ?? 300_000)) }))
        }
      : undefined,
    bpm(c) {
      if (!c.id) return Promise.resolve(0)
      return deezerBpm(c.id)
    },
  }
}

export interface RelatedPick extends Candidate {
  bpm: number
  /** the member whose taste chose it ('' = the last songs played) */
  by: string
}

/**
 * The next mix song. Every second pick follows the room's combined taste: the member served least
 * so far lends one of their songs as the seed. The others follow the last song. Candidates come
 * from every source, minus anything heard this session; the energy (BPM) stays close to the last
 * song; popular songs are likelier, but the pick is weighted-random so the mix does not loop.
 */
export async function relatedNext(o: { recent: Seed[]; taste: Record<string, Seed[]>; history: SessionHistory; fair: Fairness; lastBpm: number; turn: number; sources: Sources; rnd?: () => number; timeoutMs?: number; artistWeight?: (artist: string) => number; avoid?: (c: Candidate) => boolean }): Promise<RelatedPick | null> {
  const rnd = o.rnd ?? Math.random
  const ms = o.timeoutMs ?? 6000
  const members = Object.keys(o.taste).filter((id) => o.taste[id].length)
  let by = ''
  let seed = o.recent[0]
  if (members.length && o.turn % 2 === 1) {
    by = o.fair.next(members)!
    const own = o.taste[by]
    seed = own[Math.floor(rnd() * own.length)]
  } else if (o.recent.length > 1 && rnd() < 0.3) seed = o.recent[1 + Math.floor(rnd() * (o.recent.length - 1))]
  if (!seed) return null

  const src = o.sources
  const [rel, sim, tracks] = await Promise.all([
    within(ms, src.related(seed.artist), [] as Candidate[]),
    src.similarArtists && src.topOf ? within(ms, src.similarArtists(seed.artist), [] as string[]) : Promise.resolve([] as string[]),
    src.similarTracks ? within(ms, src.similarTracks(seed), [] as Candidate[]) : Promise.resolve([] as Candidate[]),
  ])
  const fromSim = src.topOf ? (await Promise.all(sim.slice(0, 3).map((a) => within(ms, src.topOf!(a), [] as Candidate[])))).flat() : []
  const seen = new Set<string>()
  const pool = [...tracks, ...rel, ...fromSim].filter((c) => {
    const id = songId(c.title, c.artist)
    if (seen.has(id) || o.history.has(c) || !usable(c) || o.avoid?.(c)) return false
    seen.add(id)
    return true
  })
  if (!pool.length) return null
  pool.sort((a, b) => b.rank - a.rank)
  const top = pool.slice(0, 10)
  const bpms = src.bpm ? await Promise.all(top.map((c) => within(3000, src.bpm!(c), 0))) : top.map(() => 0)
  const scored = top.map((c, i) => {
    const b = bpms[i]
    // half or double time counts as close
    const gap = o.lastBpm && b ? Math.min(Math.abs(b - o.lastBpm), Math.abs(b * 2 - o.lastBpm), Math.abs(b / 2 - o.lastBpm)) : 25
    // the owner's taste: artists they play and like rise, artists they skip sink
    return { c, b, rank: Math.max(1, c.rank) * Math.exp(-gap / 18) * (o.artistWeight?.(c.artist) ?? 1) }
  })
  scored.sort((a, b) => b.rank - a.rank)
  const pick = pickWeighted(scored, 5, rnd)
  if (!pick) return null
  if (by) o.fair.served1(by)
  return { ...pick.c, bpm: pick.b, by }
}
